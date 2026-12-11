import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AppError } from '../../shared/errors/app-error';
import type { KnowledgeUploadExtension } from './knowledge.config';

let activeExtractions = 0;
const maxOutputBytes = 400_000;

function extractionError(code: number | null) {
  if (code === 11) return new AppError(422, 'KNOWLEDGE_UPLOAD_NO_EXTRACTABLE_TEXT', 'Arquivo sem texto extraível. PDFs digitalizados exigem OCR prévio.');
  if (code === 12) return new AppError(413, 'KNOWLEDGE_UPLOAD_EXTRACTION_LIMIT', 'O documento excede os limites de extração ou indexação. Divida-o em partes menores.');
  if (code === 13) return new AppError(503, 'KNOWLEDGE_UPLOAD_EXTRACTOR_UNAVAILABLE', 'Extrator de documentos indisponível.');
  if (code === 14 || code === null) return new AppError(422, 'KNOWLEDGE_UPLOAD_EXTRACTION_TIMEOUT', 'A extração excedeu o limite de processamento.');
  return new AppError(422, 'KNOWLEDGE_UPLOAD_INVALID_DOCUMENT', 'Documento inválido, protegido ou incompatível com o formato informado.');
}

export async function extractKnowledgeText(body: Buffer, extension: KnowledgeUploadExtension): Promise<string> {
  if (activeExtractions >= 2) throw new AppError(503, 'KNOWLEDGE_UPLOAD_EXTRACTOR_BUSY', 'Extrator ocupado. Tente novamente em instantes.');
  activeExtractions += 1;
  let directory: string | undefined;
  try {
    directory = await mkdtemp(join(tmpdir(), 'orchestra-knowledge-'));
    const workdir = directory;
    return await new Promise<string>((resolve, reject) => {
      const child = spawn('/usr/bin/python3', ['-I', join(__dirname, 'knowledge.extract.py'), extension, workdir], {
        cwd: workdir,
        env: { PATH: '/usr/bin:/bin', LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8', HOME: workdir, TMPDIR: workdir, OPENBLAS_NUM_THREADS: '1', OMP_NUM_THREADS: '1' },
        stdio: ['pipe', 'pipe', 'ignore'],
        shell: false,
      });
      const chunks: Buffer[] = [];
      let bytes = 0;
      let forcedError: AppError | undefined;
      const timer = setTimeout(() => {
        forcedError = extractionError(14);
        child.kill('SIGKILL');
      }, 20_000);
      child.stdout.on('data', (chunk: Buffer) => {
        bytes += chunk.length;
        if (bytes > maxOutputBytes) {
          forcedError = extractionError(12);
          child.kill('SIGKILL');
          return;
        }
        if (!forcedError) chunks.push(chunk);
      });
      child.stdin.on('error', () => { /* close/error handles the worker result */ });
      child.on('error', () => {
        clearTimeout(timer);
        reject(extractionError(13));
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        if (forcedError || code !== 0) { reject(forcedError ?? extractionError(code)); return; }
        try { resolve(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))); }
        catch { reject(extractionError(10)); }
      });
      child.stdin.end(body);
    });
  } finally {
    activeExtractions -= 1;
    if (directory) await rm(directory, { recursive: true, force: true });
  }
}
