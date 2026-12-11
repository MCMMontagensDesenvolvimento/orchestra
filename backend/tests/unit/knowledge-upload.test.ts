import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const originalEnv = { ...process.env };

async function loadUpload(overrides: Record<string, string | undefined> = {}) {
  vi.resetModules();
  process.env = {
    ...originalEnv,
    NODE_ENV: 'test',
    DATABASE_URL: originalEnv.DATABASE_URL ?? 'postgresql://orchestra:orchestra@localhost:5432/orchestra',
    JWT_SECRET: 'test-secret',
    KNOWLEDGE_MAX_UPLOAD_BYTES: undefined,
    KNOWLEDGE_ALLOWED_FILE_TYPES: undefined,
    ...overrides,
  };
  return import('../../src/modules/knowledge/knowledge.upload');
}

describe('knowledge upload parser', () => {
  afterEach(() => {
    process.env = { ...originalEnv };
    vi.resetModules();
  });

  it('parses TXT uploads deterministically without retaining binary data', async () => {
    const { parseKnowledgeUpload, formatKnowledgeUploadSize } = await loadUpload();
    const parsed = await parseKnowledgeUpload({
      body: Buffer.from('\uFEFFTitulo\r\n\r\n  Corpo   do documento.  ', 'utf8'),
      fileName: encodeURIComponent('manual-operacional.txt'),
      contentType: 'text/plain; charset=utf-8',
    });

    expect(parsed).toMatchObject({
      fileName: 'manual-operacional.txt',
      extension: 'txt',
      mimeType: 'text/plain',
      contentText: 'Titulo\n\nCorpo do documento.',
    });
    expect(formatKnowledgeUploadSize(parsed.sizeBytes)).toBe('1 KB');
  });

  it('normalizes CSV rows with quoted values into text lines', async () => {
    const { parseKnowledgeUpload } = await loadUpload();
    const parsed = await parseKnowledgeUpload({
      body: Buffer.from('nome,cargo\n"Ana, Silva","Head ""Ops"""\nBruno,Analista', 'utf8'),
      fileName: 'pessoas.csv',
      contentType: 'text/csv',
    });

    expect(parsed.contentText).toBe('nome | cargo\nAna, Silva | Head "Ops"\nBruno | Analista');
  });

  it('rejects unsupported extensions and mismatched MIME types with sanitized errors', async () => {
    const { parseKnowledgeUpload } = await loadUpload();

    await expect(parseKnowledgeUpload({
      body: Buffer.from('conteudo', 'utf8'),
      fileName: 'programa.exe',
      contentType: 'application/octet-stream',
    })).rejects.toThrowError(expect.objectContaining({ code: 'KNOWLEDGE_UPLOAD_FILE_TYPE_NOT_SUPPORTED' }));

    await expect(parseKnowledgeUpload({
      body: Buffer.from('# titulo', 'utf8'),
      fileName: 'manual.md',
      contentType: 'application/pdf',
    })).rejects.toThrowError(expect.objectContaining({ code: 'KNOWLEDGE_UPLOAD_MIME_MISMATCH' }));
  });

  it('rejects binary content, oversized files and disabled extensions', async () => {
    const { parseKnowledgeUpload } = await loadUpload({ KNOWLEDGE_MAX_UPLOAD_BYTES: '1024', KNOWLEDGE_ALLOWED_FILE_TYPES: 'txt,md' });

    await expect(parseKnowledgeUpload({
      body: Buffer.from([65, 0, 66]),
      fileName: 'binario.txt',
      contentType: 'text/plain',
    })).rejects.toThrowError(expect.objectContaining({ code: 'KNOWLEDGE_UPLOAD_BINARY_NOT_SUPPORTED' }));

    await expect(parseKnowledgeUpload({
      body: Buffer.from('x'.repeat(1025), 'utf8'),
      fileName: 'grande.txt',
      contentType: 'text/plain',
    })).rejects.toThrowError(expect.objectContaining({ code: 'KNOWLEDGE_UPLOAD_TOO_LARGE' }));

    await expect(parseKnowledgeUpload({
      body: Buffer.from('nome,cargo\nAna,Ops', 'utf8'),
      fileName: 'pessoas.csv',
      contentType: 'text/csv',
    })).rejects.toThrowError(expect.objectContaining({ code: 'KNOWLEDGE_UPLOAD_FILE_TYPE_NOT_ALLOWED' }));
  });

  it('defaults upload max size to 10 MB and rejects invalid configured bounds', async () => {
    const { parseKnowledgeUpload } = await loadUpload();

    await expect(parseKnowledgeUpload({
      body: Buffer.alloc(10_485_761, 'x'),
      fileName: 'default-too-large.txt',
      contentType: 'text/plain',
    })).rejects.toThrowError(expect.objectContaining({ code: 'KNOWLEDGE_UPLOAD_TOO_LARGE' }));

    await expect(loadUpload({ KNOWLEDGE_MAX_UPLOAD_BYTES: '1023' })).rejects.toThrow();
    await expect(loadUpload({ KNOWLEDGE_MAX_UPLOAD_BYTES: '10485761' })).rejects.toThrow();
  });

  it.each([
    ['pdf', 'application/pdf', 'ORC-4821'],
    ['doc', 'application/msword', 'ORC-4821'],
    ['docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'Codigo | ORC-4821'],
    ['xls', 'application/vnd.ms-excel', 'ORC-4821'],
    ['xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Planilha: Equipamentos'],
  ])('extracts real %s fixtures into RAG-ready text', async (extension, contentType, expected) => {
    const { parseKnowledgeUpload } = await loadUpload();
    const body = readFileSync(resolve(__dirname, '../fixtures/knowledge-formats', `sample.${extension}`));
    const parsed = await parseKnowledgeUpload({ body, fileName: `sample.${extension}`, contentType });
    expect(parsed.extension).toBe(extension);
    expect(parsed.contentText).toContain(expected);
    expect(parsed.contentText.length).toBeLessThanOrEqual(100000);
    expect(parsed.sizeBytes).toBe(body.length);
    if (extension === 'xlsx' || extension === 'xls') {
      expect(parsed.contentText).toContain('Planilha: Operacoes');
      expect(parsed.contentText).toContain('Linha 2');
    }
    if (extension === 'pdf') expect(parsed.contentText).toContain('Página 1');
  });

  it.each(['html','htm'])('extracts visible %s text without active elements', async extension => {
    const { parseKnowledgeUpload } = await loadUpload();
    const parsed = await parseKnowledgeUpload({ body: Buffer.from('<html><head><title>Ignore</title></head><body><h1>Manual</h1><script>SEGREDO_JS</script><style>SEGREDO_CSS</style><iframe src="https://example.invalid">SEGREDO_FRAME</iframe><p>Informação &amp; teste</p><table><tr><td>Item</td><td>ORC-4821</td></tr></table></body></html>'), fileName: `manual.${extension}`, contentType: 'text/html' });
    expect(parsed.contentText).toContain('Informação & teste');
    expect(parsed.contentText).toContain('Item | ORC-4821');
    expect(parsed.contentText).not.toMatch(/SEGREDO_|example\.invalid/);
  });

  it.each(['pdf','doc','docx','xls','xlsx'])('rejects a disguised %s binary', async extension => {
    const { parseKnowledgeUpload } = await loadUpload();
    await expect(parseKnowledgeUpload({ body: Buffer.from('fake'), fileName: `fake.${extension}`, contentType: 'application/octet-stream' })).rejects.toThrowError(expect.objectContaining({ code: 'KNOWLEDGE_UPLOAD_INVALID_DOCUMENT' }));
  });

  it('rejects text that exceeds the RAG limit instead of silently truncating', async () => {
    const { parseKnowledgeUpload } = await loadUpload();
    await expect(parseKnowledgeUpload({ body: Buffer.from('x'.repeat(100001)), fileName: 'long.txt', contentType: 'text/plain' })).rejects.toThrowError(expect.objectContaining({ code: 'KNOWLEDGE_UPLOAD_EXTRACTION_LIMIT' }));
  });

  it('rejects empty HTML rather than creating an unusable document', async () => {
    const { parseKnowledgeUpload } = await loadUpload();
    await expect(parseKnowledgeUpload({ body: Buffer.from('<html><body><script>only script</script></body></html>'), fileName: 'empty.html', contentType: 'text/html' })).rejects.toThrowError(expect.objectContaining({ code: 'KNOWLEDGE_UPLOAD_NO_EXTRACTABLE_TEXT' }));
  });

});
