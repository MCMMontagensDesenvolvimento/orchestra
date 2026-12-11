import { describe, expect, it } from 'vitest';
import { knowledgeUploadAccept, knowledgeUploadExtension, knowledgeUploadMimeType } from './knowledge-upload-formats';
describe('knowledge document upload formats', () => {
  it.each(['pdf','doc','docx','xls','xlsx','html','htm','txt','md','csv'])('accepts %s', extension => {
    expect(knowledgeUploadExtension(`documento.${extension.toUpperCase()}`)).toBe(extension);
    expect(knowledgeUploadAccept.split(',')).toContain(`.${extension}`);
  });
  it('uses canonical MIME when the browser does not provide one', () => {
    expect(knowledgeUploadMimeType({ name: 'planilha.xlsx', type: '' })).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    expect(knowledgeUploadMimeType({ name: 'contrato.pdf', type: '' })).toBe('application/pdf');
  });
  it('keeps provided MIME for server validation and rejects unknown extensions', () => {
    expect(knowledgeUploadMimeType({ name: 'contrato.pdf', type: 'text/plain' })).toBe('text/plain');
    expect(knowledgeUploadExtension('programa.exe')).toBeUndefined();
    expect(knowledgeUploadExtension('constructor')).toBeUndefined();
  });
});
