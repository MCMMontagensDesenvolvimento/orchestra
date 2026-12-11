# Upload de documentos — Base de Conhecimento

Formatos: TXT, MD, CSV, PDF textual, DOC binário Word 97–2003, DOCX, XLS binário Excel 97–2003, XLSX, HTML e HTM. O backend valida extensão, MIME e estrutura; arquivos não suportados e protegidos que não podem ser lidos são rejeitados. Extração local por subprocesso Python com limites de tempo, memória, concorrência, saída, expansão ZIP e células. Os binários não são armazenados na base; PDF/DOC utilizam diretório temporário privado removido após processamento. O worker não recebe as variáveis de credenciais do backend. Não constitui sandbox de segurança independente do backend.

Default: 10 MiB por upload; máximo do texto indexável: 100.000 caracteres UTF-16, sem truncamento silencioso. Configurações explícitas de KNOWLEDGE_MAX_UPLOAD_BYTES e KNOWLEDGE_ALLOWED_FILE_TYPES prevalecem. Ingestão, chunking, embeddings, policy, RBAC, origem e classificação existentes continuam inalterados. O upload registra o documento em draft/pending, não inicia embeddings automaticamente.

PDF: camada textual, páginas identificadas; sem OCR. DOC: compatibilidade com versões binárias legadas depende do antiword; não executa macros. DOCX: corpo principal, parágrafos e tabelas; sem imagens, cabeçalhos ou objetos embutidos. XLS/XLSX: planilhas e linhas, valores gravados; fórmulas não são calculadas, resultados ausentes no cache não são inventados. Não é um motor de cálculo de planilhas. HTML: extração estática, sem JavaScript, CSS aplicado ou requisições externas. Nenhum desses extratores renderiza documentos com fidelidade visual.

Testes: fixtures sintéticas reais PDF/DOC/DOCX/XLS/XLSX, HTML, formatos inválidos, MIME, tamanho e limite textual. Validação funcional e de deploy permanece pendente.
