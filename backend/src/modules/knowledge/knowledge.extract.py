"""Bounded, local-only document-to-text worker. No network clients or Office execution."""
import datetime
import io
import os
from pathlib import Path
import resource
import subprocess
import sys
import warnings
import zipfile

MAX_INPUT = 10 * 1024 * 1024
MAX_CHARS = 100_000
MAX_ZIP = 64 * 1024 * 1024
MAX_ENTRIES = 2048
MAX_CELLS = 500_000
OLE = bytes.fromhex('d0cf11e0a1b11ae1')

class Invalid(Exception): pass
class Empty(Exception): pass
class Limit(Exception): pass

class Text:
    def __init__(self):
        self.parts = []
        self.size = 0
    def add(self, value):
        value = str(value).replace('\x00', '').strip()
        if not value:
            return
        self.size += len(value.encode('utf-16-le')) // 2 + bool(self.parts)
        if self.size > MAX_CHARS:
            raise Limit()
        self.parts.append(value)
    def result(self):
        value = '\n'.join(self.parts).strip()
        if not value:
            raise Empty()
        return value

def checked_zip(data, required):
    from defusedxml import ElementTree as XML
    if not data.startswith(b'PK\x03\x04'):
        raise Invalid()
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        entries = z.infolist()
        names = {x.filename for x in entries}
        if (len(entries) > MAX_ENTRIES or sum(x.file_size for x in entries) > MAX_ZIP):
            raise Limit()
        if len(names) != len(entries) or not set(required).issubset(names):
            raise Invalid()
        for x in entries:
            name = x.filename
            if x.flag_bits & 1 or name.startswith('/') or '\\' in name or '..' in name.split('/'):
                raise Invalid()
            if 'vbaproject' in name.lower():
                raise Invalid()
            # Validate XML parts before libraries open them. No DTD/entities/external resolution.
            if name.lower().endswith(('.xml', '.rels')):
                root = XML.fromstring(z.read(x), forbid_dtd=True, forbid_entities=True, forbid_external=True)
                if name == '[Content_Types].xml' and any('macroenabled' in child.attrib.get('ContentType','').lower() for child in root):
                    raise Invalid()

def docx(data, output):
    from defusedxml import ElementTree as XML
    checked_zip(data, ['[Content_Types].xml', 'word/document.xml'])
    w = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
    def paragraph(node):
        pieces = []
        for el in node.iter():
            if el.tag == w+'t': pieces.append(el.text or '')
            elif el.tag == w+'tab': pieces.append(' ')
            elif el.tag in (w+'br', w+'cr'): pieces.append('\n')
        return ''.join(pieces).strip()
    def blocks(node):
        for item in node:
            if item.tag == w+'p': output.add(paragraph(item))
            elif item.tag == w+'tr':
                cells = [' / '.join(paragraph(p) for p in c.iter(w+'p') if paragraph(p)) for c in item.findall(w+'tc')]
                if any(cells): output.add(' | '.join(cells))
            else: blocks(item)
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        root = XML.fromstring(z.read('word/document.xml'), forbid_dtd=True, forbid_entities=True, forbid_external=True)
        body = root.find(w+'body')
        if body is None: raise Invalid()
        blocks(body)

def cell_text(v):
    if v is None: return ''
    if isinstance(v, (datetime.date, datetime.time)): return v.isoformat()
    return str(v).replace('\r', ' ').replace('\n', ' ')

def add_sheet(output, name, rows, count):
    first = True
    for row_number, row in enumerate(rows, 1):
        count[0] += len(row)
        if count[0] > MAX_CELLS or row_number > 50_000: raise Limit()
        cells = [f'C{i}: {cell_text(v)}' for i,v in enumerate(row, 1) if v is not None and cell_text(v).strip()]
        if cells:
            if first:
                output.add(f'Planilha: {name}')
                first = False
            output.add(f'Linha {row_number} | ' + ' | '.join(cells))

def xlsx(data, output):
    checked_zip(data, ['[Content_Types].xml', 'xl/workbook.xml'])
    from openpyxl import load_workbook
    book = load_workbook(io.BytesIO(data), read_only=True, data_only=True, keep_links=False, keep_vba=False)
    try:
        count = [0]
        for sheet in book.worksheets:
            # Ignore untrusted declared dimensions; bound actual cells/rows.
            sheet.reset_dimensions()
            add_sheet(output, sheet.title, sheet.iter_rows(values_only=True), count)
    finally:
        book.close()

def xls(data, output):
    if not data.startswith(OLE): raise Invalid()
    import xlrd
    book = xlrd.open_workbook(file_contents=data, on_demand=True)
    try:
        count = [0]
        for sheet in book.sheets():
            if sheet.nrows * sheet.ncols > MAX_CELLS: raise Limit()
            def rows():
                for idx in range(sheet.nrows):
                    values = []
                    for c in sheet.row(idx):
                        if c.ctype == xlrd.XL_CELL_DATE:
                            values.append(xlrd.xldate_as_datetime(c.value, book.datemode))
                        elif c.ctype == xlrd.XL_CELL_BOOLEAN: values.append(bool(c.value))
                        elif c.ctype in (xlrd.XL_CELL_EMPTY, xlrd.XL_CELL_BLANK): values.append(None)
                        elif c.ctype == xlrd.XL_CELL_ERROR: values.append(xlrd.error_text_from_code.get(c.value, '#ERRO'))
                        else: values.append(c.value)
                    yield values
            add_sheet(output, sheet.name, rows(), count)
    finally:
        book.release_resources()

def html(data, output):
    from bs4 import BeautifulSoup, NavigableString, Comment, Doctype, Declaration, ProcessingInstruction
    if b'\x00' in data: raise Invalid()
    soup = BeautifulSoup(data, 'html.parser')
    if soup.find() is None: raise Invalid()
    for tag in soup(['script','style','head','template','noscript','iframe','object','embed','svg','canvas']):
        tag.decompose()
    for tag in soup.find_all(attrs={'hidden': True}):
        tag.decompose()
    blocks = {'p','div','section','article','main','header','footer','aside','li','ul','ol','h1','h2','h3','h4','h5','h6','br','hr','tr','table','blockquote','pre','dt','dd'}
    pending = []
    def flush():
        if pending: output.add(''.join(pending)); pending.clear()
    for node in soup.descendants:
        if isinstance(node, (Comment, Doctype, Declaration, ProcessingInstruction)): continue
        if isinstance(node, NavigableString):
            pending.append(str(node))
        elif getattr(node,'name',None) in blocks:
            flush()
        elif getattr(node,'name',None) in ('td','th') and pending:
            pending.append(' | ')
    flush()

def native(data, extension, directory, output):
    if extension == 'pdf' and not data.startswith(b'%PDF-'): raise Invalid()
    if extension == 'doc' and not data.startswith(OLE): raise Invalid()
    source = directory / ('input.' + extension)
    target = directory / 'text.out'
    source.write_bytes(data)
    resource.setrlimit(resource.RLIMIT_FSIZE, (2*1024*1024,2*1024*1024))
    command = ['/usr/bin/pdftotext','-layout','-enc','UTF-8',str(source),str(target)] if extension == 'pdf' else ['/usr/bin/antiword','-m','UTF-8.txt',str(source)]
    with (directory/'native.stdout').open('wb') as f:
        subprocess.run(command, stdout=f, stderr=subprocess.DEVNULL, stdin=subprocess.DEVNULL, check=True, timeout=10, cwd=directory)
    text = (target if extension == 'pdf' else directory/'native.stdout').read_text(encoding='utf-8')
    if extension == 'pdf':
        for i,page in enumerate(text.split('\f'),1):
            if page.strip(): output.add(f'Página {i}\n{page.strip()}')
    else: output.add(text)

def main():
    os.umask(0o077)
    resource.setrlimit(resource.RLIMIT_AS, (512*1024*1024,512*1024*1024))
    resource.setrlimit(resource.RLIMIT_CPU, (12,12))
    resource.setrlimit(resource.RLIMIT_FSIZE, (MAX_INPUT,MAX_INPUT))
    resource.setrlimit(resource.RLIMIT_CORE, (0,0))
    warnings.simplefilter('ignore')
    extension, directory = sys.argv[1], Path(sys.argv[2])
    data = sys.stdin.buffer.read(MAX_INPUT+1)
    if len(data)>MAX_INPUT: raise Limit()
    out = Text()
    if extension in ('pdf','doc'): native(data,extension,directory,out)
    elif extension == 'docx': docx(data,out)
    elif extension == 'xlsx': xlsx(data,out)
    elif extension == 'xls': xls(data,out)
    elif extension in ('html','htm'): html(data,out)
    else: raise Invalid()
    sys.stdout.buffer.write(out.result().encode('utf-8'))

if __name__ == '__main__':
    try: main()
    except Empty: sys.exit(11)
    except (Limit, MemoryError): sys.exit(12)
    except (ImportError, FileNotFoundError): sys.exit(13)
    except subprocess.TimeoutExpired: sys.exit(14)
    except Exception: sys.exit(10)  # Never log file content, paths or library diagnostics.
