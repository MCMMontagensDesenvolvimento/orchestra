export const knowledgeUploadMimeTypes = {
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  html: 'text/html',
  htm: 'text/html',
} as const;
export type KnowledgeUploadFormat = keyof typeof knowledgeUploadMimeTypes;
export function knowledgeUploadExtension(name: string): KnowledgeUploadFormat | undefined {
  const ext = name.includes('.') ? name.split('.').pop()?.toLowerCase() : undefined;
  return ext && Object.prototype.hasOwnProperty.call(knowledgeUploadMimeTypes, ext) ? ext as KnowledgeUploadFormat : undefined;
}
export const knowledgeUploadAccept = [...Object.keys(knowledgeUploadMimeTypes).map(ext => `.${ext}`), ...new Set(Object.values(knowledgeUploadMimeTypes))].join(',');
export const knowledgeUploadLabel = 'TXT, MD, CSV, PDF, DOC, DOCX, XLS, XLSX, HTML e HTM';
export function knowledgeUploadMimeType(file: Pick<File, 'name' | 'type'>) {
  const ext = knowledgeUploadExtension(file.name);
  return file.type || (ext ? knowledgeUploadMimeTypes[ext] : 'application/octet-stream');
}
