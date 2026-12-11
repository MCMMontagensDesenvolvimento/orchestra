import { knowledgeUploadAccept, knowledgeUploadLabel } from '@/lib/knowledge-upload-formats';
import { OrchestraDialog, OrchestraDialogHeader, OrchestraDialogBody, OrchestraDialogFooter, OrchestraConfirmDialog } from '@/components/shared/OrchestraDialog';
import { FileUp as KnowledgeUploadDialogIcon, Database as KnowledgeSourceDialogIcon, Archive as KnowledgeDocumentArchiveIcon } from 'lucide-react';
import './knowledge-detail.css';
import { useState, useMemo, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { AppShell } from '@/components/shared/AppShell';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { EmptyState } from '@/components/shared/EmptyState';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Dialog } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Progress } from '@/components/ui/progress';
import {
  useArchiveKnowledgeDocumentMutation,
  useCreateKnowledgeDataSourceMutation,
  useCreateKnowledgeDocumentMutation,
  useKnowledgeBaseReadiness,
  useKnowledgeBases,
  useKnowledgeChunks,
  useKnowledgeDataSources,
  useKnowledgeDocuments,
  useKnowledgeIngestionJobs,
  useKnowledgeSourceReferences,
  useRequestKnowledgeBaseEmbeddingsMutation,
  useRequestKnowledgeDocumentEmbeddingsMutation,
  useRequestKnowledgeIngestionMutation,
  useUpdateKnowledgePolicyMutation,
  useUploadKnowledgeDocumentMutation,
} from '@/hooks/queries/useKnowledge';
import { useAssistants } from '@/hooks/queries/useAssistants';
import {
  ArrowLeft, Database, FileText, Upload, Trash2, MoreHorizontal, RefreshCw,
  Settings, Users, ShieldCheck, Clock, HardDrive, Layers, Link2, Eye,
  FileUp, Search, AlertTriangle, CheckCircle2, Loader2, XCircle, Download, Plus
} from 'lucide-react';
import type { KnowledgeDocument, IngestionStatus } from '@/types';
import type { KnowledgeDataSourcePayload, KnowledgeDocumentPayload, KnowledgePolicyPayload } from '@/services/knowledge.service';
import { toast } from '@/hooks/use-toast';
import { env } from '@/lib/env';

const statusIcon: Partial<Record<IngestionStatus, React.ReactNode>> = {
  completed: <CheckCircle2 className="h-4 w-4 text-success" />,
  processing: <Loader2 className="h-4 w-4 text-warning animate-spin" />,
  pending: <Clock className="h-4 w-4 text-muted-foreground" />,
  failed: <XCircle className="h-4 w-4 text-destructive" />,
};

const fileTypeIcon: Record<string, string> = {
  CSV: '📋', TXT: '📃', MD: '📑', PLAIN: '📃', MARKDOWN: '📑',
  PDF: '📕', DOC: '📘', DOCX: '📘', XLS: '📊', XLSX: '📊', HTML: '🌐', HTM: '🌐',
};

const defaultDataSourceForm = {
  name: '',
  type: 'manual' as KnowledgeDataSourcePayload['type'],
  uri: '',
};

function mimeTypeFromName(name: string) {
  const extension = name.split('.').pop()?.toLowerCase();
  if (extension === 'csv') return 'text/csv';
  if (extension === 'md') return 'text/markdown';
  return 'text/plain';
}

function embeddingStatusLabel(status?: KnowledgeDocument['embeddingStatus']) {
  if (status === 'ready') return 'Embeddings prontos';
  if (status === 'partial') return 'Parcial';
  if (status === 'failed') return 'Falhou';
  return 'Nao solicitado';
}

function readinessStatusLabel(status?: string) {
  if (status === 'ready') return 'Pronta';
  if (status === 'degraded') return 'Degradada';
  return 'Nao pronta';
}

function readinessReasonLabel(reason: string) {
  const labels: Record<string, string> = {
    RETRIEVAL_POLICY_BLOCKED: 'Policy bloqueia retrieval em runtime',
    NO_INGESTED_DOCUMENTS: 'Nenhum documento com ingestao concluida',
    NO_CHUNKS_AVAILABLE: 'Nenhum chunk ativo disponivel',
    KNOWLEDGE_BASE_ARCHIVED: 'Base arquivada',
    SEMANTIC_RETRIEVAL_NOT_READY: 'Retrieval semantico ainda nao esta pronto',
  };
  return labels[reason] ?? reason;
}

function documentEmbeddingBlockReason(doc: KnowledgeDocument) {
  const chunks = doc.chunkCount ?? doc.chunks ?? 0;
  if (doc.ingestionStatus !== 'completed' && doc.status !== 'completed') return 'Documento precisa estar com ingestao concluida.';
  if (chunks <= 0) return 'Documento ainda nao possui chunks ativos.';
  return null;
}

export default function KnowledgeDetailPage() {
  const knowledgeQuery = useKnowledgeBases();
  const knowledgeBases = knowledgeQuery.data ?? [];
  const { id } = useParams<{ id: string }>();
  const documentsQuery = useKnowledgeDocuments(id);
  const { data: documentData = [] } = documentsQuery;
  const dataSourcesQuery = useKnowledgeDataSources(id);
  const { data: dataSources = [] } = dataSourcesQuery;
  const readinessQuery = useKnowledgeBaseReadiness(id);
  const readiness = readinessQuery.data;
  const { data: assistants = [] } = useAssistants();
  const createDocumentMutation = useCreateKnowledgeDocumentMutation();
  const uploadDocumentMutation = useUploadKnowledgeDocumentMutation();
  const requestIngestionMutation = useRequestKnowledgeIngestionMutation();
  const requestDocumentEmbeddingsMutation = useRequestKnowledgeDocumentEmbeddingsMutation();
  const requestBaseEmbeddingsMutation = useRequestKnowledgeBaseEmbeddingsMutation();
  const updatePolicyMutation = useUpdateKnowledgePolicyMutation();
  const archiveDocumentMutation = useArchiveKnowledgeDocumentMutation();
  const createDataSourceMutation = useCreateKnowledgeDataSourceMutation();
  const navigate = useNavigate();
  const kb = knowledgeBases.find(k => k.id === id);

  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  useEffect(() => {
    setDocuments(documentData.filter(d => d.knowledgeBaseId === id));
  }, [documentData, id]);
  const [docSearch, setDocSearch] = useState('');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [dataSourceOpen, setDataSourceOpen] = useState(false);
  const [deleteDocOpen, setDeleteDocOpen] = useState(false);
  const [selectedDoc, setSelectedDoc] = useState<KnowledgeDocument | null>(null);
  const [dataSourceForm, setDataSourceForm] = useState(defaultDataSourceForm);
  const [previewDocId, setPreviewDocId] = useState<string | undefined>();
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const [uploadFileName, setUploadFileName] = useState('');
  const [selectedUploadFile, setSelectedUploadFile] = useState<File | null>(null);
  const [documentText, setDocumentText] = useState('');
  const previewDoc = documents.find(doc => doc.id === previewDocId);
  const ingestionJobsQuery = useKnowledgeIngestionJobs(previewDoc?.id);
  const chunksQuery = useKnowledgeChunks(previewDoc?.id);
  const sourceReferencesQuery = useKnowledgeSourceReferences(previewDoc?.id);
  const ingestionJobs = ingestionJobsQuery.data ?? [];
  const chunks = chunksQuery.data ?? [];
  const sourceReferences = sourceReferencesQuery.data ?? [];

  const linkedAssistants = useMemo(() => {
    if (!kb) return [];
    return assistants.filter(a => a.knowledgeBases.includes(kb.id));
  }, [kb, assistants]);

  const filteredDocs = useMemo(() => {
    return documents.filter(d => !docSearch || d.name.toLowerCase().includes(docSearch.toLowerCase()));
  }, [documents, docSearch]);

  const docStats = useMemo(() => {
    const total = documents.length;
    const completed = documents.filter(d => d.status === 'completed').length;
    const processing = documents.filter(d => d.status === 'processing').length;
    const pending = documents.filter(d => d.status === 'pending').length;
    const failed = documents.filter(d => d.status === 'failed').length;
    return { total, completed, processing, pending, failed, progress: total > 0 ? Math.round((completed / total) * 100) : 0 };
  }, [documents]);
  const totalChunks = useMemo(() => documents.reduce((total, doc) => total + (doc.chunkCount ?? doc.chunks ?? 0), 0), [documents]);
  const uploadPending = createDocumentMutation.isPending || uploadDocumentMutation.isPending;
  const canSubmitUpload = Boolean(selectedUploadFile || (uploadFileName.trim() && documentText.trim()));
  const runtimePolicy = kb?.policy ?? {
    allowRuntimeRetrieval: false,
    allowCitationOnly: true,
    requireApprovalForExternal: true,
  };
  const readinessBlockedByPolicy = readiness?.blockedReasons?.includes('RETRIEVAL_POLICY_BLOCKED') || runtimePolicy.allowRuntimeRetrieval !== true;
  const hasEmbeddingEligibleDocuments = documents.some(doc => !documentEmbeddingBlockReason(doc));

  const resetUploadForm = () => {
    setUploadFileName('');
    setSelectedUploadFile(null);
    setDocumentText('');
    if (uploadInputRef.current) uploadInputRef.current.value = '';
  };

  if (knowledgeQuery.isLoading) {
    return <AppShell><div className="flex items-center justify-center py-16 text-sm text-muted-foreground">Carregando base de conhecimento…</div></AppShell>;
  }
  if (knowledgeQuery.isError) {
    return <AppShell><EmptyState icon={<Database className="h-6 w-6" />} title="Não foi possível carregar a base" description="Tente novamente em instantes." action={<Button onClick={() => knowledgeQuery.refetch()}>Tentar novamente</Button>} /></AppShell>;
  }
  if (!kb) {
    return (
      <AppShell>
        <EmptyState icon={<Database className="h-6 w-6" />} title="Base não encontrada" description="A base de conhecimento solicitada não existe." action={<Button onClick={() => navigate('/knowledge')}>Voltar</Button>} />
      </AppShell>
    );
  }

  const handleUpload = async () => {
    try {
      const newDoc = selectedUploadFile
        ? await uploadDocumentMutation.mutateAsync({ knowledgeBaseId: kb.id, file: selectedUploadFile })
        : await createDocumentMutation.mutateAsync({
            knowledgeBaseId: kb.id,
            payload: {
              title: uploadFileName.trim() || 'documento-manual.txt',
              sourceType: 'manual',
              sourceUri: `manual://${kb.id}/${encodeURIComponent(uploadFileName.trim() || 'documento-manual.txt')}`,
              mimeType: mimeTypeFromName(uploadFileName.trim() || 'documento-manual.txt'),
              dataClassification: kb.dataClassification ?? 'internal',
              contentText: documentText,
              metadata: {
                size: `${Math.max(1, Math.ceil(documentText.length / 1024))} KB`,
                version: '1.0',
                phase: 'local_text_ingestion',
                uploadMode: 'manual_text',
              },
            },
          });
      setDocuments(prev => [newDoc, ...prev.filter(doc => doc.id !== newDoc.id)]);
      setPreviewDocId(newDoc.id);
      setUploadOpen(false);
      resetUploadForm();
      toast({ title: 'Documento registrado', description: `"${newDoc.name}" esta pronto para ingestao local.` });
    } catch (error) {
      toast({ title: 'Erro ao catalogar documento', description: error instanceof Error ? error.message : 'Tente novamente em instantes.', variant: 'destructive' });
    }
  };

  const handleDeleteDoc = async () => {
    if (!selectedDoc) return;
    try {
      await archiveDocumentMutation.mutateAsync({ documentId: selectedDoc.id, knowledgeBaseId: kb.id });
      setDocuments(prev => prev.filter(d => d.id !== selectedDoc.id));
      setDeleteDocOpen(false);
      toast({ title: 'Documento arquivado', description: `"${selectedDoc.name}" foi arquivado.` });
      setSelectedDoc(null);
    } catch (error) {
      toast({ title: 'Erro ao arquivar documento', description: error instanceof Error ? error.message : 'Tente novamente em instantes.', variant: 'destructive' });
    }
  };

  const handleReprocessDoc = async (doc: KnowledgeDocument) => {
    try {
      const ingestion = await requestIngestionMutation.mutateAsync({ documentId: doc.id, knowledgeBaseId: kb.id });
      setDocuments(prev => prev.map(item => item.id === doc.id ? ingestion.document : item));
      setPreviewDocId(doc.id);
      toast({ title: 'Ingestão local concluída', description: `${ingestion.job.chunksCreated ?? ingestion.document.chunks} chunk(s) preparados para retrieval futuro.` });
    } catch (error) {
      toast({ title: 'Erro ao solicitar ingestão', description: error instanceof Error ? error.message : 'Tente novamente em instantes.', variant: 'destructive' });
    }
  };

  const handlePolicyUpdate = async (payload: KnowledgePolicyPayload) => {
    try {
      await updatePolicyMutation.mutateAsync({ id: kb.id, payload });
      toast({ title: 'Policy RAG atualizada', description: 'Readiness e auditoria foram atualizados para esta base.' });
    } catch (error) {
      toast({ title: 'Erro ao atualizar policy RAG', description: error instanceof Error ? error.message : 'Revise permissoes e tente novamente.', variant: 'destructive' });
    }
  };

  const handleRequestDocumentEmbeddings = async (doc: KnowledgeDocument) => {
    const blockReason = documentEmbeddingBlockReason(doc);
    if (blockReason) {
      toast({ title: 'Embeddings indisponiveis para este documento', description: blockReason, variant: 'destructive' });
      return;
    }
    try {
      const summary = await requestDocumentEmbeddingsMutation.mutateAsync({
        documentId: doc.id,
        knowledgeBaseId: kb.id,
        payload: { metadata: { source: 'knowledge_detail_ui', operation: 'document_embeddings' } },
      });
      setPreviewDocId(doc.id);
      toast({
        title: 'Embeddings do documento solicitados',
        description: `${summary.embedded} gerado(s), ${summary.skipped} ignorado(s), ${summary.failed} falha(s).`,
      });
    } catch (error) {
      toast({ title: 'Erro ao solicitar embeddings', description: error instanceof Error ? error.message : 'Tente novamente em instantes.', variant: 'destructive' });
    }
  };

  const handleRequestBaseEmbeddings = async () => {
    if (!hasEmbeddingEligibleDocuments) {
      toast({ title: 'Embeddings da base indisponiveis', description: 'Conclua a ingestao e gere chunks em ao menos um documento.', variant: 'destructive' });
      return;
    }
    try {
      const summary = await requestBaseEmbeddingsMutation.mutateAsync({
        knowledgeBaseId: kb.id,
        payload: { metadata: { source: 'knowledge_detail_ui', operation: 'base_embeddings' } },
      });
      toast({
        title: 'Embeddings da base solicitados',
        description: `${summary.requestedChunks} solicitado(s): ${summary.embedded} gerado(s), ${summary.skipped} ignorado(s), ${summary.failed} falha(s).`,
      });
    } catch (error) {
      toast({ title: 'Erro ao solicitar embeddings da base', description: error instanceof Error ? error.message : 'Tente novamente em instantes.', variant: 'destructive' });
    }
  };

  const handleCreateDataSource = async () => {
    const payload: KnowledgeDataSourcePayload = {
      name: dataSourceForm.name.trim(),
      type: dataSourceForm.type,
      config: {
        uri: dataSourceForm.uri.trim() || undefined,
        phase: 'catalog_placeholder',
      },
      status: 'active',
    };

    try {
      await createDataSourceMutation.mutateAsync({ knowledgeBaseId: kb.id, payload });
      setDataSourceOpen(false);
      setDataSourceForm(defaultDataSourceForm);
      toast({ title: 'Data source catalogado', description: `"${payload.name}" foi registrado sem execução de conector real.` });
    } catch (error) {
      toast({ title: 'Erro ao catalogar data source', description: error instanceof Error ? error.message : 'Tente novamente em instantes.', variant: 'destructive' });
    }
  };

  const classificationColors: Record<string, string> = {
    'Público': 'bg-success/10 text-success',
    'Interno': 'bg-info/10 text-info',
    'Confidencial': 'bg-warning/10 text-warning',
    'Restrito': 'bg-destructive/10 text-destructive',
  };

  return (
    <AppShell>
      <div className="orchestra-knowledge-detail animate-fade-in">
        {/* Header */}
        <div className="knowledge-detail-header">
          <Button variant="ghost" size="sm" onClick={() => navigate('/knowledge')} className="knowledge-detail-back">
            <ArrowLeft className="h-4 w-4 mr-1" />Bases de conhecimento
          </Button>
          <div className="knowledge-detail-heading">
            <div className="knowledge-detail-identity">
              <div className="knowledge-detail-icon">
                <Database className="h-6 w-6" />
              </div>
              <div>
                <div className="knowledge-detail-title-row">
                  <h1 className="knowledge-detail-title">{kb.name}</h1>
                  <StatusBadge status={kb.status} />
                  <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${classificationColors[kb.classification]}`}>
                    <ShieldCheck className="h-2.5 w-2.5 mr-0.5" />{kb.classification}
                  </span>
                </div>
                <p className="knowledge-detail-description">{kb.description}</p>
              </div>
            </div>
            <div className="knowledge-detail-actions">
              <Button variant="outline" size="sm" onClick={() => {
                toast({ title: 'Ingestão local', description: `Solicite ingestão por documento em "${kb.name}".` });
              }}>
                <RefreshCw className="h-4 w-4 mr-1" />Ingestão
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => { void handleRequestBaseEmbeddings(); }}
                disabled={!hasEmbeddingEligibleDocuments || requestBaseEmbeddingsMutation.isPending}
              >
                {requestBaseEmbeddingsMutation.isPending ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Layers className="h-4 w-4 mr-1" />}
                Embeddings da base
              </Button>
              <Button size="sm" onClick={() => setUploadOpen(true)}>
                <Upload className="h-4 w-4 mr-1" />Registrar documento
              </Button>
            </div>
          </div>
        </div>

        {/* KPIs */}
        <div className="knowledge-detail-kpis">
          {[
            { icon: FileText, label: 'Documentos', value: docStats.total },
            { icon: Layers, label: 'Chunks', value: (totalChunks || kb.totalChunks).toLocaleString() },
            { icon: HardDrive, label: 'Tamanho', value: kb.size },
            { icon: Users, label: 'Assistentes', value: linkedAssistants.length },
            { icon: Clock, label: 'Atualização', value: kb.lastUpdated },
            { icon: Link2, label: 'Conector', value: kb.connectorType === 'upload' ? 'Upload' : kb.connectorType },
          ].map((kpi, i) => (
            <div key={i} className="knowledge-detail-kpi">
              <div className="knowledge-detail-kpi-label">
                <kpi.icon className="h-3.5 w-3.5" />
                <span className="text-[11px]">{kpi.label}</span>
              </div>
              <p className="knowledge-detail-kpi-value">{typeof kpi.value === 'number' ? kpi.value.toLocaleString('pt-BR', { maximumFractionDigits: 20 }) : kpi.value}</p>
            </div>
          ))}
        </div>

        {/* Ingestion progress */}
        {docStats.processing > 0 && (
          <div className="rounded-lg border bg-warning/5 p-4">
            <div className="flex items-center gap-2 mb-2">
              <Loader2 className="h-4 w-4 text-warning animate-spin" />
              <span className="text-sm font-medium">{docStats.processing} documento{docStats.processing > 1 ? 's' : ''} em processamento</span>
            </div>
            <Progress value={docStats.progress} className="h-2" />
            <p className="text-xs text-muted-foreground mt-1">{docStats.progress}% dos documentos preparados para ingestão</p>
          </div>
        )}

        <div className={`knowledge-detail-readiness rounded-lg border p-4 text-sm ${readiness?.status === 'ready' ? 'bg-success/5 text-success' : readiness?.status === 'degraded' ? 'bg-warning/5 text-warning' : 'bg-info/5 text-info'}`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {readiness?.ready ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
              <span className="font-medium">Readiness da base: {readinessQuery.isLoading ? 'carregando' : readinessStatusLabel(readiness?.status)}</span>
            </div>
            {readiness && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge variant="outline">modo {readiness.effectiveRetrievalMode}</Badge>
                <Badge variant="outline">{readiness.documentsReady}/{readiness.documentsTotal} docs</Badge>
                <Badge variant="outline">{readiness.chunksReady} chunks</Badge>
                <Badge variant="outline">{readiness.embeddingsReady} embeddings</Badge>
              </div>
            )}
            {readinessBlockedByPolicy && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => { void handlePolicyUpdate({ allowRuntimeRetrieval: true }); }}
                disabled={updatePolicyMutation.isPending}
              >
                {updatePolicyMutation.isPending ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5 mr-1" />}
                Habilitar retrieval em runtime
              </Button>
            )}
          </div>
          {readiness?.blockedReasons?.length ? (
            <p className="mt-2 text-xs opacity-90">{readiness.blockedReasons.map(readinessReasonLabel).join(', ')}</p>
          ) : readiness?.warnings?.length ? (
            <p className="mt-2 text-xs opacity-90">{readiness.warnings.map(warning => `${warning.code}: ${warning.message}`).join(' · ')}</p>
          ) : (
            <p className="mt-2 text-xs opacity-90">Upload de documentos com extração local, ingestão e retrieval governado por policy.</p>
          )}
        </div>

        {/* Tabs */}
        <Tabs defaultValue="documents" className="knowledge-detail-tabs space-y-4">
          <TabsList className="knowledge-detail-tabs-list">
            <TabsTrigger value="documents">Documentos ({docStats.total})</TabsTrigger>
            <TabsTrigger value="data-sources">Data Sources ({dataSources.length})</TabsTrigger>
            <TabsTrigger value="assistants">Assistentes ({linkedAssistants.length})</TabsTrigger>
            <TabsTrigger value="settings">Configuração</TabsTrigger>
            <TabsTrigger value="audit">Atividade</TabsTrigger>
          </TabsList>

          {/* Documents Tab */}
          <TabsContent value="documents" className="space-y-4">
            <div className="knowledge-detail-document-toolbar">
              <div className="knowledge-detail-document-search">
                <Search className="h-3.5 w-3.5 text-muted-foreground" />
                <input type="text" value={docSearch} onChange={e => setDocSearch(e.target.value)} aria-label="Buscar documentos" placeholder="Buscar documentos..." className="bg-transparent text-sm outline-none w-full" />
              </div>
              <Button size="sm" onClick={() => setUploadOpen(true)}>
                <FileUp className="h-4 w-4 mr-1" />Registrar
              </Button>
            </div>

            {filteredDocs.length === 0 ? (
              <EmptyState icon={<FileText className="h-6 w-6" />} title="Nenhum documento" description="Cadastre documentos estruturais para esta base de conhecimento." action={<Button onClick={() => setUploadOpen(true)}><Upload className="h-4 w-4 mr-1" />Registrar</Button>} />
            ) : (
              <div className="knowledge-detail-documents-table">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Documento</TableHead>
                      <TableHead>Tipo</TableHead>
                      <TableHead>Tamanho</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-center">Chunks</TableHead>
                      <TableHead>Embedding</TableHead>
                      <TableHead>Versão</TableHead>
                      <TableHead>Enviado por</TableHead>
                      <TableHead>Data</TableHead>
                      <TableHead className="w-10"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredDocs.map(doc => {
                      const embeddingBlockReason = documentEmbeddingBlockReason(doc);
                      const embeddingPending = requestDocumentEmbeddingsMutation.isPending && requestDocumentEmbeddingsMutation.variables?.documentId === doc.id;
                      return (
                      <TableRow key={doc.id}>
                        <TableCell>
                          <div className="knowledge-detail-file-identity">
                            <span className="knowledge-detail-file-icon" aria-hidden="true">{fileTypeIcon[doc.type] || '📄'}</span>
                            <span className="font-medium text-sm">{doc.name}</span>
                          </div>
                        </TableCell>
                        <TableCell><Badge variant="outline" className="text-[10px]">{doc.type}</Badge></TableCell>
                        <TableCell className="text-xs">{doc.size}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1.5">
                            {statusIcon[doc.status] ?? <Clock className="h-4 w-4 text-muted-foreground" />}
                            <StatusBadge status={doc.status} />
                          </div>
                        </TableCell>
                        <TableCell className="text-center">{(doc.chunkCount ?? doc.chunks) > 0 ? (doc.chunkCount ?? doc.chunks) : '—'}</TableCell>
                        <TableCell>
                          <Badge variant={doc.embeddingStatus === 'ready' ? 'default' : 'outline'} className="text-[10px]">
                            {embeddingStatusLabel(doc.embeddingStatus)}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs">{doc.version}</TableCell>
                        <TableCell className="text-xs">{doc.uploadedBy}</TableCell>
                        <TableCell className="text-xs">{doc.uploadedAt}</TableCell>
                        <TableCell>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="h-7 w-7"><MoreHorizontal className="h-4 w-4" /></Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onClick={() => setPreviewDocId(doc.id)}><Eye className="h-4 w-4 mr-2" />Ver ingestão</DropdownMenuItem>
                              <DropdownMenuItem onClick={() => { void handleReprocessDoc(doc); }}><RefreshCw className="h-4 w-4 mr-2" />Solicitar ingestão</DropdownMenuItem>
                              <DropdownMenuItem
                                disabled={Boolean(embeddingBlockReason) || requestDocumentEmbeddingsMutation.isPending}
                                onClick={() => { void handleRequestDocumentEmbeddings(doc); }}
                              >
                                {embeddingPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Layers className="h-4 w-4 mr-2" />}
                                Solicitar embeddings
                              </DropdownMenuItem>
                              {embeddingBlockReason && (
                                <div className="max-w-[240px] px-2 py-1 text-[10px] text-muted-foreground">{embeddingBlockReason}</div>
                              )}
                              <DropdownMenuSeparator />
                              <DropdownMenuItem onClick={() => { setSelectedDoc(doc); setDeleteDocOpen(true); }} className="text-destructive">
                                <Trash2 className="h-4 w-4 mr-2" />Arquivar
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}

            {previewDoc && (
              <div className="knowledge-detail-preview lg:grid-cols-[0.85fr_1.15fr]">
                <div className="rounded-lg border bg-card p-4">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold">{previewDoc.name}</h3>
                      <p className="text-xs text-muted-foreground">{previewDoc.ingestionStatus ?? previewDoc.status}</p>
                    </div>
                    <StatusBadge status={previewDoc.status} />
                  </div>
                  <div className="grid grid-cols-3 gap-2 border-t pt-3 text-center">
                    <div><p className="text-lg font-bold">{previewDoc.chunkCount ?? previewDoc.chunks}</p><p className="text-[10px] text-muted-foreground">Chunks</p></div>
                    <div><p className="text-lg font-bold">{ingestionJobs.length}</p><p className="text-[10px] text-muted-foreground">Jobs</p></div>
                    <div><p className="text-lg font-bold">{sourceReferences.length}</p><p className="text-[10px] text-muted-foreground">Fontes</p></div>
                  </div>
                  <div className="mt-3 rounded-md bg-muted/50 p-2 text-xs text-muted-foreground">
                    Embedding: {embeddingStatusLabel(previewDoc.embeddingStatus)}
                    {previewDoc.embeddingCount ? ` (${previewDoc.embeddingCount})` : ''}
                    {previewDoc.embeddingModel ? ` · ${previewDoc.embeddingModel}` : ''}
                  </div>
                  <div className="mt-4 space-y-2">
                    {ingestionJobs.length === 0 ? (
                      <p className="text-xs text-muted-foreground">Nenhum job registrado para este documento.</p>
                    ) : ingestionJobs.slice(0, 4).map(job => (
                      <div key={job.id} className="rounded-md border p-2 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono">{job.strategy ?? 'local_text_chunking'}</span>
                          <StatusBadge status={job.status as IngestionStatus} />
                        </div>
                        <p className="mt-1 text-muted-foreground">{job.chunksCreated ?? 0} chunk(s), {job.sourceReferencesCreated ?? 0} referência(s)</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-lg border bg-card p-4">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold">Chunks e source references</h3>
                    <Button variant="outline" size="sm" onClick={() => { void chunksQuery.refetch(); void sourceReferencesQuery.refetch(); }}>
                      <RefreshCw className="h-3.5 w-3.5 mr-1" />Atualizar
                    </Button>
                  </div>
                  {chunksQuery.isLoading ? (
                    <p className="text-sm text-muted-foreground">Carregando chunks...</p>
                  ) : chunks.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Nenhum chunk ativo. Solicite ingestão após preencher conteúdo textual.</p>
                  ) : (
                    <div className="space-y-3">
                      {chunks.slice(0, 5).map(chunk => {
                        const reference = sourceReferences.find(item => item.chunkId === chunk.id);
                        return (
                          <div key={chunk.id} className="rounded-md border p-3">
                            <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
                              <Badge variant="outline">#{chunk.chunkIndex + 1}</Badge>
                              <span>{chunk.charCount} chars</span>
                              <span>~{chunk.tokenEstimate} tokens</span>
                              {reference && <span className="text-muted-foreground">{reference.label}</span>}
                            </div>
                            <p className="line-clamp-3 text-sm text-muted-foreground">{chunk.content}</p>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </TabsContent>

          {/* Data Sources Tab */}
          <TabsContent value="data-sources" className="space-y-4">
            <div className="flex justify-end">
              <Button size="sm" onClick={() => setDataSourceOpen(true)}>
                <Plus className="h-4 w-4 mr-1" />Novo data source
              </Button>
            </div>
            {dataSources.length === 0 ? (
              <EmptyState icon={<Link2 className="h-6 w-6" />} title="Nenhum data source" description="Cadastre referências estruturais para futuras rotinas de ingestão." action={<Button variant="outline" onClick={() => setDataSourceOpen(true)}><Plus className="h-4 w-4 mr-1" />Novo data source</Button>} />
            ) : (
              <div className="rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Nome</TableHead>
                      <TableHead>Tipo</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Configuração</TableHead>
                      <TableHead>Criado em</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {dataSources.map(source => (
                      <TableRow key={source.id}>
                        <TableCell className="font-medium">{source.name}</TableCell>
                        <TableCell><Badge variant="outline" className="text-[10px]">{source.type}</Badge></TableCell>
                        <TableCell><StatusBadge status={source.status} /></TableCell>
                        <TableCell>
                          <code className="block max-w-[280px] truncate rounded bg-muted px-1.5 py-0.5 text-[10px]">
                            {source.config ? JSON.stringify(source.config) : '—'}
                          </code>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">{new Date(source.createdAt).toLocaleDateString('pt-BR')}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </TabsContent>

          {/* Assistants Tab */}
          <TabsContent value="assistants" className="space-y-4">
            {linkedAssistants.length === 0 ? (
              <EmptyState icon={<Users className="h-6 w-6" />} title="Sem assistentes vinculados" description="Nenhum assistente está usando esta base de conhecimento." action={<Button variant="outline" onClick={() => navigate('/assistants')}>Ver Assistentes</Button>} />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {linkedAssistants.map(a => (
                  <div key={a.id} className="rounded-lg border bg-card p-4 hover:shadow-sm transition-shadow cursor-pointer" onClick={() => navigate(`/assistants/${a.id}`)}>
                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="font-semibold">{a.name}</h4>
                        <p className="text-xs text-muted-foreground">{a.area} · {a.owner}</p>
                      </div>
                      <StatusBadge status={a.status} />
                    </div>
                    <p className="mt-2 text-sm text-muted-foreground line-clamp-1">{a.description}</p>
                    <div className="mt-2 flex gap-3 text-xs text-muted-foreground">
                      <span>{a.conversations.toLocaleString()} conversas</span>
                      <span>v{a.version}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>

          {/* Settings Tab */}
          <TabsContent value="settings" className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-lg border bg-card p-5 space-y-4">
                <h3 className="font-semibold flex items-center gap-2"><Settings className="h-4 w-4" />Configuração de Catálogo</h3>
                <div className="space-y-3">
                  <div className="flex justify-between text-sm"><span className="text-muted-foreground">Modelo de Embedding</span><span className="font-medium">{kb.embeddingModel}</span></div>
                  <div className="flex justify-between text-sm"><span className="text-muted-foreground">Chunk Size</span><span className="font-medium">{kb.chunkSize} tokens</span></div>
                  <div className="flex justify-between text-sm"><span className="text-muted-foreground">Chunk Overlap</span><span className="font-medium">{kb.chunkOverlap} tokens</span></div>
                  <div className="flex justify-between text-sm"><span className="text-muted-foreground">Conector</span><span className="font-medium capitalize">{kb.connectorType}</span></div>
                </div>
              </div>
              <div className="rounded-lg border bg-card p-5 space-y-4">
                <h3 className="font-semibold flex items-center gap-2"><ShieldCheck className="h-4 w-4" />Governança</h3>
                <div className="space-y-3">
                  <div className="flex justify-between text-sm"><span className="text-muted-foreground">Classificação</span><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${classificationColors[kb.classification]}`}>{kb.classification}</span></div>
                  <div className="flex justify-between text-sm"><span className="text-muted-foreground">Retenção</span><span className="font-medium">{kb.retention}</span></div>
                  <div className="flex justify-between text-sm"><span className="text-muted-foreground">Owner</span><span className="font-medium">{kb.owner}</span></div>
                  <div className="flex justify-between text-sm"><span className="text-muted-foreground">Criação</span><span className="font-medium">{kb.createdAt}</span></div>
                </div>
              </div>
              <div className="rounded-lg border bg-card p-5 space-y-4 sm:col-span-2">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-semibold flex items-center gap-2"><ShieldCheck className="h-4 w-4" />Governança RAG operacional</h3>
                    <p className="mt-1 text-xs text-muted-foreground">Policy de retrieval runtime da base. Sem conteúdo bruto, secrets ou vetores na UI.</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={runtimePolicy.allowRuntimeRetrieval ? 'default' : 'outline'}>
                      {runtimePolicy.allowRuntimeRetrieval ? 'runtime habilitado' : 'runtime bloqueado'}
                    </Badge>
                    {readiness && <Badge variant="outline">modo efetivo {readiness.effectiveRetrievalMode}</Badge>}
                  </div>
                </div>

                <div className="grid gap-3 md:grid-cols-3">
                  <div className="rounded-md border p-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium">Retrieval em runtime</p>
                        <p className="text-[10px] text-muted-foreground">allowRuntimeRetrieval</p>
                      </div>
                      <Switch
                        checked={runtimePolicy.allowRuntimeRetrieval}
                        disabled={updatePolicyMutation.isPending}
                        onCheckedChange={checked => { void handlePolicyUpdate({ allowRuntimeRetrieval: checked }); }}
                      />
                    </div>
                  </div>
                  <div className="rounded-md border p-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium">Somente com citações</p>
                        <p className="text-[10px] text-muted-foreground">allowCitationOnly</p>
                      </div>
                      <Switch
                        checked={runtimePolicy.allowCitationOnly}
                        disabled={updatePolicyMutation.isPending}
                        onCheckedChange={checked => { void handlePolicyUpdate({ allowCitationOnly: checked }); }}
                      />
                    </div>
                  </div>
                  <div className="rounded-md border p-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium">Approval externo</p>
                        <p className="text-[10px] text-muted-foreground">requireApprovalForExternal</p>
                      </div>
                      <Switch
                        checked={runtimePolicy.requireApprovalForExternal}
                        disabled={updatePolicyMutation.isPending}
                        onCheckedChange={checked => { void handlePolicyUpdate({ requireApprovalForExternal: checked }); }}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => { void handlePolicyUpdate({ allowRuntimeRetrieval: true }); }}
                    disabled={runtimePolicy.allowRuntimeRetrieval || updatePolicyMutation.isPending}
                  >
                    <ShieldCheck className="h-4 w-4 mr-1" />Habilitar retrieval em runtime
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => { void handleRequestBaseEmbeddings(); }}
                    disabled={!hasEmbeddingEligibleDocuments || requestBaseEmbeddingsMutation.isPending}
                  >
                    {requestBaseEmbeddingsMutation.isPending ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Layers className="h-4 w-4 mr-1" />}
                    Solicitar embeddings da base
                  </Button>
                </div>

                {readiness?.warnings?.length ? (
                  <div className="rounded-md bg-warning/10 p-3 text-xs text-warning">
                    {readiness.warnings.map(warning => `${warning.code}: ${warning.message}`).join(' · ')}
                  </div>
                ) : null}
              </div>
            </div>
          </TabsContent>

          {/* Audit Tab */}
          <TabsContent value="audit" className="space-y-4">
            {env.useMocks ? (
            <div className="space-y-3">
              {[
                { time: '2026-03-08 15:00', event: 'Documento "Processo de Admissão - Fluxo.pdf" enviado para processamento', user: 'Maria Silva' },
                { time: '2026-03-01 16:00', event: 'Documento "Tabela de Cargos e Salários.xlsx" atualizado para v2.0', user: 'Maria Silva' },
                { time: '2026-02-10 11:00', event: 'Documento "Regulamento de Home Office.pdf" indexado com sucesso (67 chunks)', user: 'Sistema' },
                { time: '2026-02-01 14:00', event: 'Manual de Políticas RH atualizado para v3.0 (480 chunks)', user: 'Maria Silva' },
                { time: '2026-01-15 10:00', event: 'Base de conhecimento re-indexada com novo modelo de embedding', user: 'Fernando Alves' },
                { time: '2025-12-20 09:00', event: 'Código de Conduta 2026 adicionado à base', user: 'Juliana Costa' },
                { time: '2025-08-10 10:00', event: 'Base de conhecimento "Políticas de RH 2026" criada', user: 'Maria Silva' },
              ].map((log, i) => (
                <div key={i} className="flex items-start gap-3 p-3 rounded-lg border bg-card">
                  <div className="mt-0.5 h-2 w-2 rounded-full bg-primary flex-shrink-0" />
                  <div className="flex-1">
                    <p className="text-sm">{log.event}</p>
                    <div className="flex items-center gap-2 mt-1 text-xs text-muted-foreground">
                      <span>{log.user}</span>
                      <span>·</span>
                      <span>{log.time}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            ) : (
              <EmptyState
                icon={<ShieldCheck className="h-6 w-6" />}
                title="Historico detalhado ainda indisponivel"
                description="A API real desta fase nao fornece uma timeline especifica da base. Eventos de demonstracao nao sao exibidos."
              />
            )}
          </TabsContent>
        </Tabs>
      </div>

      {/* Document Dialog */}
      <Dialog open={uploadOpen} onOpenChange={(open) => {
        setUploadOpen(open);
        if (!open) resetUploadForm();
      }}>
        <OrchestraDialog
          dialogSize="lg"
          className="knowledge-document-dialog"
        >
          <OrchestraDialogHeader
            title="Registrar Documento"
            description={<>Envie documentos para "{kb.name}" ou cadastre texto manual para ingestão local.</>}
            icon={<KnowledgeUploadDialogIcon />}
          />
          <OrchestraDialogBody>

          <div className="space-y-4">
            <input
              ref={uploadInputRef}
              type="file"
              accept={knowledgeUploadAccept}
              className="hidden"
              onChange={event => {
                const file = event.target.files?.[0] ?? null;
                setSelectedUploadFile(file);
                setUploadFileName(file?.name ?? '');
                if (file) setDocumentText('');
              }}
            />
            <button type="button" className="border-2 border-dashed rounded-lg p-8 text-center hover:border-primary/50 transition-colors cursor-pointer" onClick={() => uploadInputRef.current?.click()}>
              <Upload className="h-8 w-8 mx-auto text-muted-foreground mb-2" />
              <span className="text-sm font-medium">Selecionar arquivo operacional</span>
              <span className="block text-xs text-muted-foreground mt-1">{knowledgeUploadLabel}</span>
               <span className="block text-[11px] text-muted-foreground mt-1">PDFs precisam conter texto selecionável. Limites de upload e indexação são validados pelo servidor.</span>
            </button>
            {selectedUploadFile && (
              <div className="flex items-center gap-2 p-2 rounded-lg bg-muted/50">
                <FileText className="h-4 w-4 text-info" />
                <span className="text-sm flex-1">{selectedUploadFile.name} · {Math.max(1, Math.ceil(selectedUploadFile.size / 1024))} KB</span>
                <Button variant="ghost" size="icon" className="h-6 w-6" onClick={resetUploadForm}><XCircle className="h-3.5 w-3.5" /></Button>
              </div>
            )}
            <div className="space-y-2">
              <Label>Nome do documento manual</Label>
              <Input value={uploadFileName} onChange={e => setUploadFileName(e.target.value)} placeholder="Ex: manual-operacional.md" disabled={Boolean(selectedUploadFile)} />
            </div>
            <div className="space-y-2">
              <Label>Conteúdo textual manual</Label>
              <Textarea value={documentText} onChange={e => setDocumentText(e.target.value)} rows={8} maxLength={100000} placeholder="Cole aqui o texto que sera preparado pelo chunking local." disabled={Boolean(selectedUploadFile)} />
              <p className="text-[10px] text-muted-foreground">{documentText.length}/100000 caracteres. Conteúdo bruto não entra em audit logs.</p>
            </div>
          </div>
          </OrchestraDialogBody>
          <OrchestraDialogFooter>

            <Button variant="outline" onClick={() => setUploadOpen(false)}>Cancelar</Button>
            <Button onClick={() => { void handleUpload(); }} disabled={!canSubmitUpload || uploadPending}><Upload className="h-4 w-4 mr-1" />Registrar</Button>
          </OrchestraDialogFooter>
        </OrchestraDialog>
      </Dialog>

      {/* Data Source Dialog */}
      <Dialog open={dataSourceOpen} onOpenChange={setDataSourceOpen}>
        <OrchestraDialog
          dialogSize="md"
          className="knowledge-source-dialog"
        >
          <OrchestraDialogHeader
            title="Novo Data Source"
            description={<>Cadastre uma referência governada. Nenhum conector real será executado nesta fase.</>}
            icon={<KnowledgeSourceDialogIcon />}
          />
          <OrchestraDialogBody>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Nome</Label>
              <Input value={dataSourceForm.name} onChange={event => setDataSourceForm(prev => ({ ...prev, name: event.target.value }))} placeholder="Ex: Manual interno RH" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Tipo</Label>
                <Select value={dataSourceForm.type} onValueChange={value => setDataSourceForm(prev => ({ ...prev, type: value as KnowledgeDataSourcePayload['type'] }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="manual">Manual</SelectItem>
                    <SelectItem value="url">URL</SelectItem>
                    <SelectItem value="connector">Connector</SelectItem>
                    <SelectItem value="api">API</SelectItem>
                    <SelectItem value="storage">Storage</SelectItem>
                    <SelectItem value="other">Outro</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>URI/Referência</Label>
                <Input value={dataSourceForm.uri} onChange={event => setDataSourceForm(prev => ({ ...prev, uri: event.target.value }))} placeholder="catalog://source" />
              </div>
            </div>
          </div>
          </OrchestraDialogBody>
          <OrchestraDialogFooter>

            <Button variant="outline" onClick={() => setDataSourceOpen(false)}>Cancelar</Button>
            <Button onClick={() => { void handleCreateDataSource(); }} disabled={!dataSourceForm.name || createDataSourceMutation.isPending}>Cadastrar</Button>
          </OrchestraDialogFooter>
        </OrchestraDialog>
      </Dialog>

      {/* Delete Document Dialog */}
      <Dialog open={deleteDocOpen} onOpenChange={setDeleteDocOpen}>
        <OrchestraConfirmDialog
          title="Arquivar Documento"
          description={<>
              Tem certeza que deseja arquivar "{selectedDoc?.name}"? O histórico de preparação e ingestão será preservado.
            </>}
          icon={<KnowledgeDocumentArchiveIcon />}
          tone="danger"
        >

            <Button variant="outline" onClick={() => setDeleteDocOpen(false)}>Cancelar</Button>
            <Button variant="destructive" onClick={() => { void handleDeleteDoc(); }} disabled={archiveDocumentMutation.isPending}>Arquivar</Button>
        </OrchestraConfirmDialog>
      </Dialog>
    </AppShell>
  );
}
