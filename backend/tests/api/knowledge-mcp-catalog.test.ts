import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app/app';
import { env } from '../../src/config/env';
import { signSession } from '../../src/shared/security/session';
import type { AuthenticatedUser } from '../../src/shared/types/auth';

const mocks = vi.hoisted(() => {
  const knowledgeRepository = {
    listKnowledgeBases: vi.fn(),
    findKnowledgeBaseById: vi.fn(),
    createKnowledgeBase: vi.fn(),
    updateKnowledgeBase: vi.fn(),
    updateKnowledgePolicy: vi.fn(),
    archiveKnowledgeBase: vi.fn(),
    restoreKnowledgeBase: vi.fn(),
    getKnowledgeBaseReadiness: vi.fn(),
    listDocuments: vi.fn(),
    findDocument: vi.fn(),
    createDocument: vi.fn(),
    updateDocument: vi.fn(),
    archiveDocument: vi.fn(),
    recordFailedIngestion: vi.fn(),
    requestIngestion: vi.fn(),
    listIngestionJobs: vi.fn(),
    findIngestionJob: vi.fn(),
    listDocumentChunks: vi.fn(),
    listKnowledgeBaseChunks: vi.fn(),
    listDocumentChunksForEmbedding: vi.fn(),
    listKnowledgeBaseChunksForEmbedding: vi.fn(),
    listExistingEmbeddedChunkEmbeddings: vi.fn(),
    upsertEmbeddedChunkEmbedding: vi.fn(),
    upsertFailedChunkEmbedding: vi.fn(),
    findChunk: vi.fn(),
    listDocumentSourceReferences: vi.fn(),
    listChunkSourceReferences: vi.fn(),
    getRagReadiness: vi.fn(),
    localSearch: vi.fn(),
    findRagRetrievalCandidates: vi.fn(),
    findSemanticRagRetrievalCandidates: vi.fn(),
    createRagQueryWithResults: vi.fn(),
    linkRagQueryToAgentRun: vi.fn(),
    listRagQueries: vi.fn(),
    findRagQuery: vi.fn(),
    listRagQueryResults: vi.fn(),
    listDataSources: vi.fn(),
    createDataSource: vi.fn(),
    updateDataSource: vi.fn(),
    archiveDataSource: vi.fn(),
    findAssistant: vi.fn(),
    listBindings: vi.fn(),
    createBinding: vi.fn(),
    updateBinding: vi.fn(),
    disableBinding: vi.fn(),
  };
  const mcpRepository = {
    listServers: vi.fn(),
    findServer: vi.fn(),
    createServer: vi.fn(),
    updateServer: vi.fn(),
    classifyRemoteServer: vi.fn(),
    archiveServer: vi.fn(),
    restoreServer: vi.fn(),
    listTools: vi.fn(),
    findTool: vi.fn(),
    findToolForEligibility: vi.fn(),
    grantToolEligibility: vi.fn(),
    revokeRemoteGovernance: vi.fn(),
    createTool: vi.fn(),
    updateTool: vi.fn(),
    archiveTool: vi.fn(),
    listResources: vi.fn(),
    createResource: vi.fn(),
    listPrompts: vi.fn(),
    createPrompt: vi.fn(),
    findAssistant: vi.fn(),
    findAssistantForExecution: vi.fn(),
    getExecutionPolicy: vi.fn(),
    listMatchingBindings: vi.fn(),
    findToolForExecution: vi.fn(),
    findAgentRunForMcp: vi.fn(),
    createMcpToolCallWithEvents: vi.fn(),
    listMcpToolCalls: vi.fn(),
    findMcpToolCall: vi.fn(),
    listMcpToolCallEvents: vi.fn(),
    listBindings: vi.fn(),
    listCatalogBindings: vi.fn(),
    createBinding: vi.fn(),
    updateBinding: vi.fn(),
    disableBinding: vi.fn(),
  };
  const embeddingsService = {
    getEmbeddingReadiness: vi.fn(),
    embedText: vi.fn(),
    embedBatch: vi.fn(),
  };
  return {
    knowledgeRepository,
    mcpRepository,
    embeddingsService,
    assessCorporateReadonlyServer: vi.fn(),
    assessCorporateReadonlyToolEligibility: vi.fn(),
    recordAuditEvent: vi.fn().mockResolvedValue(undefined),
  };
});

vi.mock('../../src/modules/knowledge/knowledge.repository', () => ({
  knowledgeRepository: mocks.knowledgeRepository,
}));

vi.mock('../../src/modules/mcp/mcp.repository', () => ({
  mcpRepository: mocks.mcpRepository,
}));

vi.mock('../../src/modules/mcp/remote/mcp-remote-tool-eligibility', () => ({
  assessCorporateReadonlyToolEligibility: mocks.assessCorporateReadonlyToolEligibility,
  toolEligibilityRevision: () => 'a'.repeat(64),
}));

vi.mock('../../src/modules/mcp/remote/mcp-remote-server-assessment', () => ({
  assessCorporateReadonlyServer: mocks.assessCorporateReadonlyServer,
}));

vi.mock('../../src/modules/audit/audit.service', () => ({
  recordAuditEvent: mocks.recordAuditEvent,
}));

vi.mock('../../src/modules/embeddings', () => ({
  embeddingsService: mocks.embeddingsService,
}));

const tenantId = '00000000-0000-0000-0000-000000000010';
const workspaceId = '00000000-0000-0000-0000-000000000020';
const otherWorkspaceId = '00000000-0000-0000-0000-000000000021';
const userId = '00000000-0000-0000-0000-000000000001';
const assistantId = '00000000-0000-0000-0000-000000000101';
const knowledgeBaseId = '00000000-0000-0000-0000-000000000201';
const documentId = '00000000-0000-0000-0000-000000000301';
const dataSourceId = '00000000-0000-0000-0000-000000000401';
const ingestionJobId = '00000000-0000-0000-0000-000000000501';
const knowledgeBindingId = '00000000-0000-0000-0000-000000000601';
const chunkId = '00000000-0000-0000-0000-000000000611';
const sourceReferenceId = '00000000-0000-0000-0000-000000000612';
const ragQueryId = '00000000-0000-0000-0000-000000000621';
const ragQueryResultId = '00000000-0000-0000-0000-000000000622';
const mcpServerId = '00000000-0000-0000-0000-000000000701';
const mcpLocalDemoServerId = '00000000-0000-4000-8000-0000000018d0';
const mcpToolId = '00000000-0000-0000-0000-000000000801';
const mcpBindingId = '00000000-0000-0000-0000-000000000901';
const mcpToolCallId = '00000000-0000-0000-0000-000000000911';
const mcpToolCallEventId = '00000000-0000-0000-0000-000000000912';
const agentRunId = '00000000-0000-0000-0000-000000000921';
const now = new Date('2026-06-11T12:00:00.000Z');
const originalKnowledgeMaxUploadBytes = env.KNOWLEDGE_MAX_UPLOAD_BYTES;
const originalKnowledgeRetrievalMode = env.KNOWLEDGE_RETRIEVAL_MODE;
const originalKnowledgeRetrievalScoreThreshold = env.KNOWLEDGE_RETRIEVAL_SCORE_THRESHOLD;

const catalogPermissions = [
  'assistants.read',
  'knowledge.read',
  'knowledge.create',
  'knowledge.update',
  'knowledge.archive',
  'knowledge.restore',
  'knowledge.bind',
  'knowledge.ingestion.read',
  'knowledge.ingestion.manage',
  'mcp.read',
  'mcp.create',
  'mcp.update',
  'mcp.archive',
  'mcp.restore',
  'mcp.bind',
  'mcp.tools.read',
  'mcp.tools.manage',
  'mcp.policies.manage',
  'execution.precheck',
  'execution.run_sandbox',
];

const testUser: AuthenticatedUser = {
  id: userId,
  email: 'admin.dev@orchestra.local',
  name: 'Development Admin',
  tenant: {
    id: tenantId,
    name: 'Orchestra Dev Tenant',
    slug: 'orchestra-dev',
  },
  workspaces: [
    {
      id: workspaceId,
      name: 'Default Workspace',
      slug: 'default',
      role: 'admin',
    },
  ],
  roles: ['admin_platform'],
  permissions: catalogPermissions,
};

function sessionCookie(user: AuthenticatedUser = testUser) {
  const token = signSession({ sub: user.id, user });
  return `${env.COOKIE_NAME}=${token}`;
}

function knowledgePolicyFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: '00000000-0000-0000-0000-000000000202',
    tenantId,
    workspaceId,
    knowledgeBaseId,
    allowRuntimeRetrieval: false,
    allowCitationOnly: true,
    requireApprovalForExternal: true,
    metadata: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function knowledgeBaseFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: knowledgeBaseId,
    tenantId,
    workspaceId,
    name: 'Governed Knowledge',
    description: 'Catalog entry.',
    status: 'active',
    visibility: 'workspace',
    dataClassification: 'internal',
    ownerUserId: userId,
    metadata: { source: 'api-test' },
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    owner: { id: userId, name: 'Development Admin', email: 'admin.dev@orchestra.local' },
    policies: [knowledgePolicyFixture()],
    _count: { documents: 1, dataSources: 1, bindings: 1, ingestionJobs: 1 },
    ...overrides,
  };
}

function documentFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: documentId,
    tenantId,
    workspaceId,
    knowledgeBaseId,
    title: 'Governance document',
    description: null,
    sourceType: 'manual',
    sourceUri: null,
    mimeType: 'text/plain',
    status: 'draft',
    ingestionStatus: 'pending',
    ingestionErrorCode: null,
    ingestionErrorMessage: null,
    dataClassification: 'internal',
    contentText: 'Politica operacional de teste para ingestao local. Este texto gera chunks locais.',
    contentHash: null,
    ingestedAt: null,
    chunkCount: 0,
    metadata: null,
    createdById: userId,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    ...overrides,
  };
}

function dataSourceFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: dataSourceId,
    tenantId,
    workspaceId,
    knowledgeBaseId,
    name: 'Manual source',
    type: 'manual',
    config: { note: 'placeholder only' },
    status: 'active',
    createdById: userId,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    ...overrides,
  };
}

function ingestionJobFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: ingestionJobId,
    tenantId,
    workspaceId,
    knowledgeBaseId,
    documentId,
    status: 'completed',
    strategy: 'local_text_chunking',
    startedAt: now,
    completedAt: now,
    errorCode: null,
    errorMessage: null,
    chunksCreated: 1,
    sourceReferencesCreated: 1,
    metadata: { strategy: 'local_text_chunking' },
    createdById: userId,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function ingestionEventFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: '00000000-0000-0000-0000-000000000613',
    jobId: ingestionJobId,
    tenantId,
    workspaceId,
    knowledgeBaseId,
    documentId,
    eventType: 'knowledge_ingestion_completed',
    level: 'info',
    message: 'Local text ingestion completed.',
    metadata: { chunksCreated: 1 },
    createdAt: now,
    ...overrides,
  };
}

function chunkFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: chunkId,
    tenantId,
    workspaceId,
    knowledgeBaseId,
    documentId,
    chunkIndex: 0,
    content: 'Politica operacional de teste para ingestao local.',
    contentHash: 'chunk-hash',
    tokenEstimate: 12,
    charCount: 52,
    status: 'active',
    metadata: { startOffset: 0, endOffset: 52 },
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function sourceReferenceFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: sourceReferenceId,
    tenantId,
    workspaceId,
    knowledgeBaseId,
    documentId,
    chunkId,
    label: 'Governance document #1',
    sourceType: 'manual',
    sourceUri: `knowledge-document://${documentId}`,
    sectionTitle: 'Governance document',
    pageNumber: null,
    startOffset: 0,
    endOffset: 52,
    metadata: { strategy: 'local_text_chunking' },
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function assistantFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: assistantId,
    tenantId,
    workspaceId,
    status: 'draft',
    deletedAt: null,
    ...overrides,
  };
}

function knowledgeBindingFixture() {
  return {
    id: knowledgeBindingId,
    tenantId,
    workspaceId,
    assistantId,
    knowledgeBaseId,
    isEnabled: true,
    retrievalMode: 'retrieval_placeholder',
    priority: 100,
    createdById: userId,
    createdAt: now,
    updatedAt: now,
    knowledgeBase: knowledgeBaseFixture(),
  };
}

function ragReadinessFixture(overrides: Record<string, unknown> = {}) {
  const bindings = [knowledgeBindingFixture()];
  return {
    assistant: { id: assistantId, workspaceId },
    bindings,
    enabledBindings: bindings,
    activeBindings: bindings,
    activeKnowledgeBaseIds: [knowledgeBaseId],
    knowledgeBasesBound: 1,
    knowledgeBaseCount: 1,
    documentsIngested: 1,
    documentCount: 1,
    chunksAvailable: 1,
    chunkCount: 1,
    sourceReferenceCount: 1,
    enabledBindingCount: 1,
    blockedReasons: [],
    warnings: [],
    ...overrides,
  };
}

function knowledgeBaseReadinessFixture(overrides: Record<string, unknown> = {}) {
  return {
    base: knowledgeBaseFixture(),
    policy: knowledgePolicyFixture({ allowRuntimeRetrieval: true }),
    documentsTotal: 1,
    documentsReady: 1,
    chunksReady: 1,
    embeddingsReady: 0,
    lastJob: ingestionJobFixture(),
    lastFailedDocument: null,
    ...overrides,
  };
}

function embeddingReadinessFixture(overrides: Record<string, unknown> = {}) {
  return {
    enabled: false,
    configured: false,
    executionEnabled: false,
    provider: 'disabled',
    status: 'disabled',
    failClosed: true,
    reason: 'Embeddings are disabled by backend configuration.',
    model: null,
    dimension: null,
    secretsConfigured: false,
    externalProviderCalled: false,
    rawInputStored: false,
    rawOutputStored: false,
    ...overrides,
  };
}

function readyEmbeddingReadinessFixture(overrides: Record<string, unknown> = {}) {
  return embeddingReadinessFixture({
    enabled: true,
    configured: true,
    executionEnabled: true,
    provider: 'openai',
    status: 'ready',
    failClosed: false,
    reason: 'OpenAI embeddings are configured and execution is explicitly enabled.',
    model: 'text-embedding-3-small',
    dimension: 3,
    secretsConfigured: true,
    ...overrides,
  });
}

function stubEmbeddingReadinessFixture(overrides: Record<string, unknown> = {}) {
  return readyEmbeddingReadinessFixture({
    provider: 'stub',
    reason: 'Deterministic offline embedding stub is enabled for local or test execution.',
    model: 'stub-sha256-v1',
    dimension: 32,
    secretsConfigured: false,
    externalProviderCalled: false,
    ...overrides,
  });
}

function ragCandidateChunkFixture(overrides: Record<string, unknown> = {}) {
  return {
    ...chunkFixture(),
    document: {
      id: documentId,
      title: 'Governance document',
      sourceType: 'manual',
      sourceUri: `knowledge-document://${documentId}`,
      status: 'indexed',
      ingestionStatus: 'completed',
      deletedAt: null,
    },
    knowledgeBase: {
      id: knowledgeBaseId,
      name: 'Governed Knowledge',
      status: 'active',
      deletedAt: null,
      workspaceId,
    },
    sourceReferences: [sourceReferenceFixture()],
    ...overrides,
  };
}

function semanticRagCandidateChunkFixture(overrides: Record<string, unknown> = {}) {
  return {
    ...ragCandidateChunkFixture(),
    semanticScore: 0.82,
    semanticDistance: 0.18,
    ...overrides,
  };
}

const homologation16i = {
  policyDocumentId: '00000000-0000-0000-0000-000000000311',
  faqDocumentId: '00000000-0000-0000-0000-000000000312',
  equipmentDocumentId: '00000000-0000-0000-0000-000000000313',
  policyChunkId: '00000000-0000-0000-0000-000000000631',
  faqChunkId: '00000000-0000-0000-0000-000000000632',
  equipmentChunkId: '00000000-0000-0000-0000-000000000633',
  policySourceReferenceId: '00000000-0000-0000-0000-000000000641',
  faqSourceReferenceId: '00000000-0000-0000-0000-000000000642',
  equipmentSourceReferenceId: '00000000-0000-0000-0000-000000000643',
};

function homologation16iChunk(input: {
  documentId: string;
  chunkId: string;
  sourceReferenceId: string;
  title: string;
  sourceUri: string;
  content: string;
  semanticScore?: number;
  semanticDistance?: number;
}) {
  return semanticRagCandidateChunkFixture({
    id: input.chunkId,
    documentId: input.documentId,
    content: input.content,
    charCount: input.content.length,
    contentHash: `hash-${input.chunkId}`,
    semanticScore: input.semanticScore ?? 0.2,
    semanticDistance: input.semanticDistance ?? 0.8,
    document: {
      id: input.documentId,
      title: input.title,
      sourceType: 'upload',
      sourceUri: input.sourceUri,
      status: 'indexed',
      ingestionStatus: 'completed',
      deletedAt: null,
    },
    sourceReferences: [sourceReferenceFixture({
      id: input.sourceReferenceId,
      documentId: input.documentId,
      chunkId: input.chunkId,
      label: input.sourceUri,
      sourceType: 'upload',
      sourceUri: input.sourceUri,
      sectionTitle: input.title,
      endOffset: input.content.length,
    })],
  });
}

function homologation16iChunks() {
  return [
    homologation16iChunk({
      documentId: homologation16i.policyDocumentId,
      chunkId: homologation16i.policyChunkId,
      sourceReferenceId: homologation16i.policySourceReferenceId,
      title: 'politicas-rh-16i.md',
      sourceUri: 'upload://politicas-rh-16i.md',
      semanticScore: 0.2,
      semanticDistance: 0.8,
      content: [
        'Base Homologação 16I - Políticas RH.',
        'A antecedência mínima para solicitar férias é de 45 dias.',
        'O home office pode ocorrer até 3 vezes por semana.',
        'A frase-código oficial da homologação 16I é: RAG operacional 16I validado com upload real, ingestão e retrieval governado.',
      ].join(' '),
    }),
    homologation16iChunk({
      documentId: homologation16i.faqDocumentId,
      chunkId: homologation16i.faqChunkId,
      sourceReferenceId: homologation16i.faqSourceReferenceId,
      title: 'faq-ti-16i.txt',
      sourceUri: 'upload://faq-ti-16i.txt',
      semanticScore: 0.1,
      semanticDistance: 0.9,
      content: 'FAQ TI 16I. Para instalar software externo, o colaborador deve abrir chamado para TI antes da instalação. Para troca de notebook corporativo, abrir chamado para TI e aguardar validação.',
    }),
    homologation16iChunk({
      documentId: homologation16i.equipmentDocumentId,
      chunkId: homologation16i.equipmentChunkId,
      sourceReferenceId: homologation16i.equipmentSourceReferenceId,
      title: 'equipamentos-16i.csv',
      sourceUri: 'upload://equipamentos-16i.csv',
      semanticScore: 0.95,
      semanticDistance: 0.05,
      content: 'item,politica,aprovacao Notebook padrão,Livre,Gestor Software externo,Exige aprovação de TI,TI',
    }),
  ];
}

function ragQueryResultFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: ragQueryResultId,
    tenantId,
    workspaceId,
    ragQueryId,
    knowledgeBaseId,
    documentId,
    chunkId,
    sourceReferenceId,
    rank: 1,
    score: 0.8,
    matchType: 'mixed',
    excerpt: 'Politica operacional de teste para ingestao local.',
    citationLabel: 'Fonte 1',
    metadata: { rawScore: 8 },
    createdAt: now,
    document: { id: documentId, title: 'Governance document', sourceUri: `knowledge-document://${documentId}`, sourceType: 'manual' },
    sourceReference: { id: sourceReferenceId, label: 'Governance document #1', sourceUri: `knowledge-document://${documentId}`, sectionTitle: 'Governance document', pageNumber: null },
    ...overrides,
  };
}

function ragQueryFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: ragQueryId,
    tenantId,
    workspaceId,
    assistantId,
    assistantVersionId: null,
    agentRunId: null,
    queryText: 'Politica operacional',
    normalizedQuery: 'politica operacional',
    mode: 'local_keyword',
    status: 'completed',
    limit: 5,
    resultCount: 1,
    blockedReason: null,
    errorCode: null,
    errorMessage: null,
    createdById: userId,
    requestId: 'req-test',
    traceId: null,
    metadata: { retrievalMode: 'local_chunks_only' },
    createdAt: now,
    results: [ragQueryResultFixture()],
    ...overrides,
  };
}

function mcpPolicyFixture(mcpToolIdValue: string | null = null) {
  return {
    id: mcpToolIdValue ? '00000000-0000-0000-0000-000000000802' : '00000000-0000-0000-0000-000000000702',
    tenantId,
    workspaceId,
    mcpServerId,
    mcpToolId: mcpToolIdValue,
    allowRuntimeExecution: false,
    sandboxOnly: true,
    requiresApproval: true,
    blockedByDefault: true,
    metadata: null,
    createdAt: now,
    updatedAt: now,
  };
}

function mcpServerFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: mcpServerId,
    tenantId,
    workspaceId,
    name: 'Governed MCP Server',
    description: 'Catalog entry.',
    serverType: 'remote',
    baseUrl: 'https://mcp.example.local',
    status: 'active',
    trustLevel: 'restricted',
    riskLevel: 'medium',
    authType: 'none',
    secretRef: null,
    metadata: null,
    createdById: userId,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    createdBy: { id: userId, name: 'Development Admin', email: 'admin.dev@orchestra.local' },
    policies: [mcpPolicyFixture(null)],
    _count: { tools: 1, resources: 0, prompts: 0, bindings: 1 },
    ...overrides,
  };
}

function mcpToolFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: mcpToolId,
    tenantId,
    workspaceId,
    mcpServerId,
    name: 'search_records',
    description: 'Structural tool catalog.',
    inputSchema: { type: 'object' },
    outputSchema: { type: 'object' },
    riskLevel: 'high',
    requiresApproval: true,
    isEnabled: true,
    metadata: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    server: mcpServerFixture(),
    policies: [mcpPolicyFixture(mcpToolId)],
    ...overrides,
  };
}

function mcpBindingFixture() {
  return {
    id: mcpBindingId,
    tenantId,
    workspaceId,
    assistantId,
    mcpServerId,
    mcpToolId,
    isEnabled: true,
    mode: 'sandbox_only',
    requiresApprovalOverride: null,
    createdById: userId,
    createdAt: now,
    updatedAt: now,
    server: mcpServerFixture(),
    tool: mcpToolFixture(),
  };
}

function governedRemoteCatalogEntryFixture(
  overrides: Record<string, unknown> = {},
) {
  return {
    id: '00000000-0000-0000-0000-000000000831',
    materializedMcpToolId: mcpToolId,
    lifecycleStatus: 'approved_for_catalog',
    requiresApproval: true,
    allowRuntimeExecution: false,
    sandboxOnly: true,
    blockedByDefault: true,
    approvalMode: 'manual',
    runtimeEnabled: false,
    remoteExecutionEnabled: false,
    approvedAt: now,
    deletedAt: null,
    ...overrides,
  };
}

function governedRemoteMcpToolFixture(
  overrides: Record<string, unknown> = {},
) {
  return mcpToolFixture({
    name: 'corporate.status.read',
    description: 'Governed remote corporate readonly tool.',
    riskLevel: 'low',
    requiresApproval: true,
    isEnabled: false,
    server: mcpServerFixture({
      serverType: 'remote',
      status: 'active',
      deletedAt: null,
    }),
    policies: [mcpPolicyFixture(mcpToolId)],
    remoteCatalogEntry: governedRemoteCatalogEntryFixture(),
    ...overrides,
  });
}

function governedRemoteMcpBindingFixture(
  overrides: Record<string, unknown> = {},
) {
  return {
    ...mcpBindingFixture(),
    isEnabled: false,
    mode: 'disabled',
    requiresApprovalOverride: true,
    server: mcpServerFixture({
      serverType: 'remote',
      status: 'active',
      deletedAt: null,
    }),
    tool: governedRemoteMcpToolFixture(),
    ...overrides,
  };
}

function assistantExecutionPolicyFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: '00000000-0000-0000-0000-000000000922',
    tenantId,
    workspaceId,
    assistantId,
    executionMode: 'sandbox',
    requiresApprovalToPublish: false,
    sandboxEnabled: true,
    sandboxRequiresAuth: true,
    sandboxAllowedForRoles: null,
    sandboxBlocksExternalTools: true,
    sandboxBlocksRealProviders: true,
    sandboxLogsRequired: true,
    sandboxCostLimitPlaceholder: null,
    allowDraftTesting: true,
    allowPublishedExecution: false,
    isExecutionEnabled: false,
    createdAt: now,
    updatedAt: now,
    updatedById: null,
    ...overrides,
  };
}

function assistantForMcpExecutionFixture(overrides: Record<string, unknown> = {}) {
  return {
    ...assistantFixture(),
    versions: [{ id: '00000000-0000-0000-0000-000000000923', createdAt: now }],
    executionPolicy: assistantExecutionPolicyFixture(),
    ...overrides,
  };
}

function agentRunFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: agentRunId,
    tenantId,
    workspaceId,
    assistantId,
    assistantVersionId: '00000000-0000-0000-0000-000000000923',
    assistantPublicationId: null,
    conversationId: null,
    requestedById: userId,
    status: 'running',
    mode: 'sandbox',
    source: 'api-test',
    inputSummary: 'sandbox run',
    requestId: 'req-run',
    traceId: 'trace-test-run',
    startedAt: now,
    completedAt: null,
    failedAt: null,
    cancelledAt: null,
    blockedAt: null,
    errorCode: null,
    errorMessage: null,
    precheckSnapshot: null,
    metadata: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function lowRiskMcpToolFixture(overrides: Record<string, unknown> = {}) {
  return mcpToolFixture({
    riskLevel: 'low',
    requiresApproval: false,
    policies: [mcpPolicyFixture(mcpToolId)],
    ...overrides,
  });
}

function lowRiskMcpBindingFixture(overrides: Record<string, unknown> = {}) {
  const tool = lowRiskMcpToolFixture();
  return {
    ...mcpBindingFixture(),
    tool,
    requiresApprovalOverride: null,
    ...overrides,
  };
}

function mcpToolCallEventFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: mcpToolCallEventId,
    tenantId,
    workspaceId,
    toolCallId: mcpToolCallId,
    agentRunId: null,
    type: 'execution_completed',
    message: 'Execucao sandbox local concluida sem chamada MCP externa.',
    metadata: { sandbox: true },
    createdAt: now,
    ...overrides,
  };
}

function mcpToolCallFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: mcpToolCallId,
    tenantId,
    workspaceId,
    assistantId,
    assistantVersionId: '00000000-0000-0000-0000-000000000923',
    agentRunId: null,
    mcpServerId,
    mcpToolId,
    assistantMcpBindingId: mcpBindingId,
    requestedByUserId: userId,
    mode: 'sandbox',
    status: 'completed',
    riskLevelSnapshot: 'low',
    approvalRequiredSnapshot: false,
    requestId: 'req-test',
    traceId: 'trace-test',
    inputHash: 'hash-test',
    inputPreview: '{"query":"teste"}',
    outputPreview: 'Sandbox execution completed for tool "search_records". No external MCP server was called.',
    errorCode: null,
    errorMessage: null,
    policySnapshot: { status: 'allowed', reasons: [] },
    metadata: { sandbox: true, externalMcpCall: false },
    startedAt: now,
    completedAt: now,
    durationMs: 1,
    createdAt: now,
    updatedAt: now,
    server: mcpServerFixture(),
    tool: lowRiskMcpToolFixture(),
    assistantMcpBinding: lowRiskMcpBindingFixture(),
    events: [mcpToolCallEventFixture()],
    ...overrides,
  };
}

describe('knowledge and MCP catalog endpoints', () => {
  afterEach(() => {
    env.KNOWLEDGE_MAX_UPLOAD_BYTES = originalKnowledgeMaxUploadBytes;
    env.KNOWLEDGE_RETRIEVAL_MODE = originalKnowledgeRetrievalMode;
    env.KNOWLEDGE_RETRIEVAL_SCORE_THRESHOLD = originalKnowledgeRetrievalScoreThreshold;
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.recordAuditEvent.mockResolvedValue(undefined);
    mocks.knowledgeRepository.listKnowledgeBases.mockResolvedValue({ data: [knowledgeBaseFixture()], total: 1 });
    mocks.knowledgeRepository.findKnowledgeBaseById.mockResolvedValue(knowledgeBaseFixture());
    mocks.knowledgeRepository.createKnowledgeBase.mockResolvedValue(knowledgeBaseFixture());
    mocks.knowledgeRepository.updateKnowledgePolicy.mockResolvedValue(knowledgeBaseFixture({
      policies: [knowledgePolicyFixture({ allowRuntimeRetrieval: true })],
    }));
    mocks.knowledgeRepository.getKnowledgeBaseReadiness.mockResolvedValue(knowledgeBaseReadinessFixture());
    mocks.knowledgeRepository.listDocuments.mockResolvedValue([documentFixture()]);
    mocks.knowledgeRepository.createDocument.mockResolvedValue(documentFixture());
    mocks.knowledgeRepository.findDocument.mockResolvedValue(documentFixture());
    mocks.knowledgeRepository.recordFailedIngestion.mockResolvedValue({
      document: documentFixture({ status: 'failed', ingestionStatus: 'failed', ingestionErrorCode: 'KNOWLEDGE_DOCUMENT_NO_CONTENT', ingestionErrorMessage: 'Documento nao possui conteudo textual simples para ingestao local.' }),
      job: ingestionJobFixture({ status: 'failed', errorCode: 'KNOWLEDGE_DOCUMENT_NO_CONTENT', errorMessage: 'Documento nao possui conteudo textual simples para ingestao local.', chunksCreated: 0, sourceReferencesCreated: 0 }),
      events: [ingestionEventFixture({ eventType: 'knowledge_ingestion_failed', level: 'error' })],
    });
    mocks.knowledgeRepository.requestIngestion.mockResolvedValue({
      document: documentFixture({ status: 'indexed', ingestionStatus: 'completed', chunkCount: 1, contentHash: 'document-hash', ingestedAt: now }),
      job: ingestionJobFixture(),
      chunks: [chunkFixture()],
      sourceReferences: [sourceReferenceFixture()],
      events: [ingestionEventFixture()],
    });
    mocks.knowledgeRepository.listIngestionJobs.mockResolvedValue([ingestionJobFixture()]);
    mocks.knowledgeRepository.findIngestionJob.mockResolvedValue({ ...ingestionJobFixture(), events: [ingestionEventFixture()] });
    mocks.knowledgeRepository.listDocumentChunks.mockResolvedValue({ data: [chunkFixture()], total: 1 });
    mocks.knowledgeRepository.listKnowledgeBaseChunks.mockResolvedValue({ data: [chunkFixture()], total: 1 });
    mocks.knowledgeRepository.listDocumentChunksForEmbedding.mockResolvedValue([chunkFixture()]);
    mocks.knowledgeRepository.listKnowledgeBaseChunksForEmbedding.mockResolvedValue([chunkFixture()]);
    mocks.knowledgeRepository.listExistingEmbeddedChunkEmbeddings.mockResolvedValue([]);
    mocks.knowledgeRepository.upsertEmbeddedChunkEmbedding.mockResolvedValue(undefined);
    mocks.knowledgeRepository.upsertFailedChunkEmbedding.mockResolvedValue(undefined);
    mocks.knowledgeRepository.findChunk.mockResolvedValue(chunkFixture());
    mocks.knowledgeRepository.listDocumentSourceReferences.mockResolvedValue([sourceReferenceFixture()]);
    mocks.knowledgeRepository.listChunkSourceReferences.mockResolvedValue([sourceReferenceFixture()]);
    mocks.knowledgeRepository.getRagReadiness.mockResolvedValue(ragReadinessFixture());
    mocks.knowledgeRepository.localSearch.mockResolvedValue({
      readiness: ragReadinessFixture(),
      chunks: [chunkFixture({ sourceReferences: [sourceReferenceFixture()] })],
    });
    mocks.knowledgeRepository.findRagRetrievalCandidates.mockResolvedValue({
      readiness: ragReadinessFixture(),
      chunks: [ragCandidateChunkFixture()],
    });
    mocks.knowledgeRepository.findSemanticRagRetrievalCandidates.mockResolvedValue({
      readiness: ragReadinessFixture(),
      chunks: [semanticRagCandidateChunkFixture()],
      semanticCandidateCount: 1,
    });
    mocks.knowledgeRepository.linkRagQueryToAgentRun.mockResolvedValue({ id: ragQueryId, agentRunId });
    mocks.knowledgeRepository.createRagQueryWithResults.mockImplementation(async (input: {
      results?: Record<string, unknown>[];
      queryText: string;
      normalizedQuery: string;
      mode: string;
      status: string;
      limit: number;
      resultCount: number;
      blockedReason?: string | null;
      errorCode?: string | null;
      errorMessage?: string | null;
      metadata?: unknown;
    }) => {
      const results = (input.results ?? []).map((result: Record<string, unknown>) => {
        const metadata = typeof result.metadata === 'object' && result.metadata && !Array.isArray(result.metadata)
          ? result.metadata as Record<string, unknown>
          : {};
        const resultDocumentId = typeof result.documentId === 'string' ? result.documentId : documentId;
        const resultSourceReferenceId = typeof result.sourceReferenceId === 'string' ? result.sourceReferenceId : sourceReferenceId;
        const resultDocumentTitle = typeof metadata.documentTitle === 'string' ? metadata.documentTitle : 'Governance document';
        const resultSourceLabel = typeof metadata.sourceReferenceLabel === 'string' ? metadata.sourceReferenceLabel : `${resultDocumentTitle} #1`;
        const resultSourceUri = typeof metadata.sourceName === 'string' ? `upload://${metadata.sourceName}` : `knowledge-document://${resultDocumentId}`;
        const resultSourceType = typeof metadata.sourceType === 'string' ? metadata.sourceType : 'manual';
        const resultSectionTitle = typeof metadata.sectionTitle === 'string' ? metadata.sectionTitle : resultDocumentTitle;
        return ragQueryResultFixture({
          ...result,
          ragQueryId,
          document: { id: resultDocumentId, title: resultDocumentTitle, sourceUri: resultSourceUri, sourceType: resultSourceType },
          sourceReference: { id: resultSourceReferenceId, label: resultSourceLabel, sourceUri: resultSourceUri, sectionTitle: resultSectionTitle, pageNumber: null },
        });
      });
      return ragQueryFixture({
        queryText: input.queryText,
        normalizedQuery: input.normalizedQuery,
        mode: input.mode,
        status: input.status,
        limit: input.limit,
        resultCount: input.resultCount,
        blockedReason: input.blockedReason ?? null,
        errorCode: input.errorCode ?? null,
        errorMessage: input.errorMessage ?? null,
        metadata: input.metadata ?? null,
        results,
      });
    });
    mocks.knowledgeRepository.listRagQueries.mockResolvedValue({ data: [ragQueryFixture({ results: undefined })], total: 1 });
    mocks.knowledgeRepository.findRagQuery.mockResolvedValue(ragQueryFixture());
    mocks.knowledgeRepository.listRagQueryResults.mockResolvedValue([ragQueryResultFixture()]);
    mocks.knowledgeRepository.listDataSources.mockResolvedValue([dataSourceFixture()]);
    mocks.knowledgeRepository.createDataSource.mockResolvedValue(dataSourceFixture());
    mocks.knowledgeRepository.findAssistant.mockResolvedValue(assistantFixture());
    mocks.knowledgeRepository.createBinding.mockResolvedValue(knowledgeBindingFixture());
    mocks.knowledgeRepository.listBindings.mockResolvedValue([knowledgeBindingFixture()]);

    mocks.embeddingsService.getEmbeddingReadiness.mockReturnValue(embeddingReadinessFixture());
    mocks.embeddingsService.embedText.mockResolvedValue({
      provider: 'openai',
      model: 'text-embedding-3-small',
      dimension: 3,
      vector: [0.1, 0.2, 0.3],
      usage: { inputTokens: 12 },
      metadata: {
        externalProviderCalled: true,
        rawInputStored: false,
        rawOutputStored: false,
        estimatedCost: null,
      },
    });
    mocks.embeddingsService.embedBatch.mockResolvedValue([]);

    mocks.mcpRepository.listServers.mockResolvedValue({ data: [mcpServerFixture()], total: 1 });
    mocks.mcpRepository.findServer.mockResolvedValue(mcpServerFixture());
    mocks.mcpRepository.createServer.mockResolvedValue(mcpServerFixture());
    mocks.mcpRepository.listTools.mockResolvedValue([mcpToolFixture()]);
    mocks.mcpRepository.findTool.mockResolvedValue(mcpToolFixture());
    mocks.mcpRepository.createTool.mockResolvedValue(mcpToolFixture());
    mocks.mcpRepository.findAssistant.mockResolvedValue(assistantFixture());
    mocks.mcpRepository.findAssistantForExecution.mockResolvedValue(assistantForMcpExecutionFixture());
    mocks.mcpRepository.getExecutionPolicy.mockResolvedValue(assistantExecutionPolicyFixture());
    mocks.mcpRepository.listMatchingBindings.mockResolvedValue([lowRiskMcpBindingFixture()]);
    mocks.mcpRepository.findToolForExecution.mockResolvedValue(lowRiskMcpToolFixture());
    mocks.mcpRepository.findAgentRunForMcp.mockResolvedValue(agentRunFixture());
    mocks.mcpRepository.createMcpToolCallWithEvents.mockImplementation(async (input: {
      status: string;
      agentRunId?: string | null;
      events?: Array<{ type: string; message?: string; metadata?: unknown }>;
      outputPreview?: string | null;
      errorCode?: string | null;
      errorMessage?: string | null;
      riskLevelSnapshot?: string;
      approvalRequiredSnapshot?: boolean;
      assistantMcpBindingId?: string | null;
      policySnapshot?: unknown;
      durationMs?: number | null;
    }) => mcpToolCallFixture({
      status: input.status,
      agentRunId: input.agentRunId ?? null,
      outputPreview: input.outputPreview ?? null,
      errorCode: input.errorCode ?? null,
      errorMessage: input.errorMessage ?? null,
      riskLevelSnapshot: input.riskLevelSnapshot ?? 'low',
      approvalRequiredSnapshot: input.approvalRequiredSnapshot ?? false,
      assistantMcpBindingId: input.assistantMcpBindingId ?? mcpBindingId,
      policySnapshot: input.policySnapshot ?? { status: input.status },
      durationMs: input.durationMs ?? 1,
      events: (input.events ?? []).map((event, index) => mcpToolCallEventFixture({
        id: `00000000-0000-0000-0000-0000000009${30 + index}`,
        type: event.type,
        message: event.message ?? null,
        metadata: event.metadata ?? null,
        agentRunId: input.agentRunId ?? null,
      })),
    }));
    mocks.mcpRepository.listMcpToolCalls.mockResolvedValue({ data: [mcpToolCallFixture()], total: 1 });
    mocks.mcpRepository.findMcpToolCall.mockResolvedValue(mcpToolCallFixture());
    mocks.mcpRepository.listMcpToolCallEvents.mockResolvedValue([mcpToolCallEventFixture()]);
    mocks.mcpRepository.createBinding.mockResolvedValue(mcpBindingFixture());
    mocks.mcpRepository.listBindings.mockResolvedValue([mcpBindingFixture()]);
    mocks.mcpRepository.listCatalogBindings.mockResolvedValue([mcpBindingFixture()]);
  });

  it('creates and lists knowledge bases', async () => {
    const createResponse = await request(createApp())
      .post('/api/v1/knowledge-bases')
      .set('Cookie', [sessionCookie()])
      .send({ name: 'Governed Knowledge', visibility: 'workspace', dataClassification: 'internal' })
      .expect(201);

    const listResponse = await request(createApp())
      .get('/api/v1/knowledge-bases')
      .set('Cookie', [sessionCookie()])
      .expect(200);

    expect(createResponse.body.data.policy.allowCitationOnly).toBe(true);
    expect(listResponse.body.pagination.total).toBe(1);
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'knowledge_base_created' }));
  });

  it('creates document, data source and local ingestion', async () => {
    await request(createApp())
      .post(`/api/v1/knowledge-bases/${knowledgeBaseId}/documents`)
      .set('Cookie', [sessionCookie()])
      .send({ title: 'Governance document', sourceType: 'manual', mimeType: 'text/plain', contentText: 'Politica operacional de teste para ingestao local.' })
      .expect(201);

    const ingestionResponse = await request(createApp())
      .post(`/api/v1/knowledge-documents/${documentId}/request-ingestion`)
      .set('Cookie', [sessionCookie()])
      .send({ metadata: { scenario: 'placeholder' } })
      .expect(201);

    await request(createApp())
      .post(`/api/v1/knowledge-bases/${knowledgeBaseId}/data-sources`)
      .set('Cookie', [sessionCookie()])
      .send({ name: 'Manual source', type: 'manual', config: { note: 'placeholder only' } })
      .expect(201);

    expect(ingestionResponse.body.data.job.status).toBe('completed');
    expect(ingestionResponse.body.data.chunksCreated).toBe(1);
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'knowledge_document_created' }));
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'knowledge_ingestion_requested' }));
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'knowledge_data_source_created' }));
  });

  it('returns readiness for a knowledge base', async () => {
    const response = await request(createApp())
      .get(`/api/v1/knowledge-bases/${knowledgeBaseId}/readiness`)
      .set('Cookie', [sessionCookie()])
      .expect(200);

    expect(response.body.data).toMatchObject({
      knowledgeBaseId,
      status: 'degraded',
      ready: true,
      keywordReady: true,
      semanticReady: false,
      documentsTotal: 1,
      documentsReady: 1,
      chunksReady: 1,
      embeddingsReady: 0,
      retrievalMode: 'hybrid',
      effectiveRetrievalMode: 'keyword',
    });
  });

  it('updates knowledge base policy and readiness no longer reports runtime retrieval policy block', async () => {
    mocks.knowledgeRepository.getKnowledgeBaseReadiness
      .mockResolvedValueOnce(knowledgeBaseReadinessFixture({
        policy: knowledgePolicyFixture({ allowRuntimeRetrieval: false }),
      }))
      .mockResolvedValueOnce(knowledgeBaseReadinessFixture({
        policy: knowledgePolicyFixture({ allowRuntimeRetrieval: true }),
      }));

    const blockedResponse = await request(createApp())
      .get(`/api/v1/knowledge-bases/${knowledgeBaseId}/readiness`)
      .set('Cookie', [sessionCookie()])
      .expect(200);

    expect(blockedResponse.body.data).toMatchObject({
      status: 'not_ready',
      effectiveRetrievalMode: 'none',
      blockedReasons: ['RETRIEVAL_POLICY_BLOCKED'],
    });

    const updateResponse = await request(createApp())
      .patch(`/api/v1/knowledge-bases/${knowledgeBaseId}/policy`)
      .set('Cookie', [sessionCookie()])
      .send({ allowRuntimeRetrieval: true })
      .expect(200);

    expect(updateResponse.body.data.policy).toMatchObject({
      allowRuntimeRetrieval: true,
      allowCitationOnly: true,
      requireApprovalForExternal: true,
    });
    expect(mocks.knowledgeRepository.updateKnowledgePolicy).toHaveBeenCalledWith(
      knowledgeBaseId,
      tenantId,
      [workspaceId],
      { allowRuntimeRetrieval: true },
    );
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({
      action: 'knowledge_policy_updated',
      metadata: expect.objectContaining({
        knowledgeBaseId,
        changedFields: ['allowRuntimeRetrieval'],
        rawContentLogged: false,
      }),
    }));

    const readyResponse = await request(createApp())
      .get(`/api/v1/knowledge-bases/${knowledgeBaseId}/readiness`)
      .set('Cookie', [sessionCookie()])
      .expect(200);

    expect(readyResponse.body.data.blockedReasons).not.toContain('RETRIEVAL_POLICY_BLOCKED');
    expect(readyResponse.body.data).toMatchObject({
      ready: true,
      effectiveRetrievalMode: 'keyword',
    });
  });

  it('uploads a TXT document without placing raw content in audit metadata', async () => {
    mocks.knowledgeRepository.createDocument.mockResolvedValueOnce(documentFixture({
      title: 'manual-upload.txt',
      sourceType: 'file',
      mimeType: 'text/plain',
      contentText: 'Conteudo operacional para RAG avancado.',
      metadata: {
        fileName: 'manual-upload.txt',
        extension: 'txt',
        size: '1 KB',
        uploadMode: 'operational_file_upload',
      },
    }));

    const response = await request(createApp())
      .post(`/api/v1/knowledge-bases/${knowledgeBaseId}/documents/upload`)
      .set('Cookie', [sessionCookie()])
      .set('X-File-Name', encodeURIComponent('manual-upload.txt'))
      .set('Content-Type', 'text/plain')
      .send(Buffer.from('Conteudo operacional para RAG avancado.', 'utf8'))
      .expect(201);

    expect(response.body.data).toMatchObject({
      title: 'manual-upload.txt',
      sourceType: 'file',
      mimeType: 'text/plain',
    });
    expect(mocks.knowledgeRepository.createDocument).toHaveBeenCalledWith(expect.objectContaining({
      title: 'manual-upload.txt',
      sourceType: 'file',
      mimeType: 'text/plain',
      contentText: 'Conteudo operacional para RAG avancado.',
      metadata: expect.objectContaining({
        fileName: 'manual-upload.txt',
        fileExtension: 'txt',
        uploadMode: 'memory_utf8_text',
        rawFilePersisted: false,
      }),
    }));
    const auditPayload = JSON.stringify(mocks.recordAuditEvent.mock.calls);
    expect(auditPayload).toContain('knowledge_document_uploaded');
    expect(auditPayload).not.toContain('Conteudo operacional para RAG avancado');
  });

  it('extracts uploaded HTML locally without persisting active content or logging document text', async () => {
    const response = await request(createApp())
      .post(`/api/v1/knowledge-bases/${knowledgeBaseId}/documents/upload`)
      .set('Cookie', [sessionCookie()])
      .set('X-File-Name', 'manual.html')
      .set('Content-Type', 'text/html')
      .send(Buffer.from('<h1>ORC-4821</h1><script>ACTIVE_CONTENT</script><p>Manual para RAG</p>'))
      .expect(201);
    expect(response.body.data).toBeDefined();
    expect(mocks.knowledgeRepository.createDocument).toHaveBeenCalledWith(expect.objectContaining({
      title: 'manual.html', mimeType: 'text/html', contentText: 'ORC-4821\nManual para RAG',
      metadata: expect.objectContaining({ uploadMode: 'local_document_extraction', rawFilePersisted: false }),
    }));
    expect(JSON.stringify(mocks.recordAuditEvent.mock.calls)).not.toMatch(/ORC-4821|ACTIVE_CONTENT|Manual para RAG/);
  });

  it('rejects malformed PDF before document creation', async () => {
    await request(createApp())
      .post(`/api/v1/knowledge-bases/${knowledgeBaseId}/documents/upload`)
      .set('Cookie', [sessionCookie()])
      .set('X-File-Name', 'invalid.pdf')
      .set('Content-Type', 'application/pdf')
      .send(Buffer.from('not-a-pdf'))
      .expect(422);
    expect(mocks.knowledgeRepository.createDocument).not.toHaveBeenCalled();
  });

  it('uses KNOWLEDGE_MAX_UPLOAD_BYTES as the raw upload parser limit', async () => {
    env.KNOWLEDGE_MAX_UPLOAD_BYTES = 1024;

    const response = await request(createApp())
      .post(`/api/v1/knowledge-bases/${knowledgeBaseId}/documents/upload`)
      .set('Cookie', [sessionCookie()])
      .set('X-File-Name', encodeURIComponent('too-large.txt'))
      .set('Content-Type', 'text/plain')
      .send(Buffer.from('x'.repeat(1025), 'utf8'))
      .expect(413);

    expect(response.body.code).toBe('KNOWLEDGE_UPLOAD_TOO_LARGE');
    expect(mocks.knowledgeRepository.findKnowledgeBaseById).not.toHaveBeenCalled();
    expect(mocks.knowledgeRepository.createDocument).not.toHaveBeenCalled();
    expect(mocks.recordAuditEvent).not.toHaveBeenCalled();
  });

  it('requests controlled embeddings for an ingested document without returning raw text or vectors', async () => {
    mocks.knowledgeRepository.findDocument.mockResolvedValueOnce(documentFixture({
      status: 'indexed',
      ingestionStatus: 'completed',
      chunkCount: 1,
    }));
    mocks.embeddingsService.getEmbeddingReadiness.mockReturnValue(stubEmbeddingReadinessFixture());
    mocks.embeddingsService.embedText.mockResolvedValueOnce({
      provider: 'stub',
      model: 'stub-sha256-v1',
      dimension: 32,
      vector: Array.from({ length: 32 }, (_, index) => (index + 1) / 100),
      usage: { inputTokens: 12 },
      metadata: {
        externalProviderCalled: false,
        rawInputStored: false,
        rawOutputStored: false,
        estimatedCost: null,
      },
    });

    const response = await request(createApp())
      .post(`/api/v1/knowledge-documents/${documentId}/request-embeddings`)
      .set('Cookie', [sessionCookie()])
      .send({ metadata: { scenario: 'doc-embedding' } })
      .expect(202);

    expect(response.body.data).toMatchObject({
      scope: 'document',
      scopeId: documentId,
      status: 'completed',
      provider: 'stub',
      model: 'stub-sha256-v1',
      dimension: 32,
      requestedChunks: 1,
      selectedForEmbedding: 1,
      embedded: 1,
      skipped: 0,
      failed: 0,
      retrievalMode: 'local_chunks_only',
      ragUpdated: false,
      vectorSearchEnabled: false,
    });
    const serialized = JSON.stringify(response.body.data);
    expect(serialized).not.toContain('Politica operacional');
    expect(serialized).not.toContain('0.1');
    expect(mocks.embeddingsService.embedText).toHaveBeenCalledWith(expect.objectContaining({
      text: expect.stringContaining('Politica operacional'),
      model: 'stub-sha256-v1',
    }));
    expect(mocks.knowledgeRepository.upsertEmbeddedChunkEmbedding).toHaveBeenCalledWith(expect.objectContaining({
      chunkId,
      provider: 'stub',
      model: 'stub-sha256-v1',
      dimension: 32,
      contentHash: 'chunk-hash',
      embeddingHash: expect.any(String),
      metadata: expect.objectContaining({
        externalProviderCalled: false,
        rawInputStored: false,
        rawOutputStored: false,
      }),
    }));
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'knowledge_embeddings_requested' }));
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'knowledge_embeddings_completed' }));
  });

  it('requests controlled embeddings for a knowledge base', async () => {
    mocks.embeddingsService.getEmbeddingReadiness.mockReturnValue(stubEmbeddingReadinessFixture());
    mocks.embeddingsService.embedText.mockResolvedValueOnce({
      provider: 'stub',
      model: 'stub-sha256-v1',
      dimension: 32,
      vector: Array.from({ length: 32 }, (_, index) => (index + 1) / 100),
      usage: { inputTokens: 12 },
      metadata: {
        externalProviderCalled: false,
        rawInputStored: false,
        rawOutputStored: false,
        estimatedCost: null,
      },
    });

    const response = await request(createApp())
      .post(`/api/v1/knowledge-bases/${knowledgeBaseId}/request-embeddings`)
      .set('Cookie', [sessionCookie()])
      .send({ limit: 10 })
      .expect(202);

    expect(response.body.data).toMatchObject({
      scope: 'knowledge_base',
      scopeId: knowledgeBaseId,
      status: 'completed',
      provider: 'stub',
      model: 'stub-sha256-v1',
      dimension: 32,
      requestedChunks: 1,
      selectedForEmbedding: 1,
      embedded: 1,
      skipped: 0,
      failed: 0,
      retrievalMode: 'local_chunks_only',
      ragUpdated: false,
      vectorSearchEnabled: false,
    });
    expect(mocks.knowledgeRepository.listKnowledgeBaseChunksForEmbedding).toHaveBeenCalledWith(
      knowledgeBaseId,
      tenantId,
      [workspaceId],
      expect.objectContaining({ limit: 10 }),
    );
  });

  it('skips existing embedded chunks unless force is requested', async () => {
    mocks.knowledgeRepository.findDocument.mockResolvedValue(documentFixture({
      status: 'indexed',
      ingestionStatus: 'completed',
      chunkCount: 1,
    }));
    mocks.embeddingsService.getEmbeddingReadiness.mockReturnValue(readyEmbeddingReadinessFixture());
    mocks.knowledgeRepository.listExistingEmbeddedChunkEmbeddings.mockResolvedValue([
      { chunkId, contentHash: 'chunk-hash', status: 'embedded' },
    ]);

    const skippedResponse = await request(createApp())
      .post(`/api/v1/knowledge-documents/${documentId}/request-embeddings`)
      .set('Cookie', [sessionCookie()])
      .send({})
      .expect(202);

    expect(skippedResponse.body.data).toMatchObject({
      status: 'completed',
      requestedChunks: 1,
      selectedForEmbedding: 0,
      embedded: 0,
      skipped: 1,
      failed: 0,
    });
    expect(mocks.embeddingsService.embedText).not.toHaveBeenCalled();

    const forcedResponse = await request(createApp())
      .post(`/api/v1/knowledge-documents/${documentId}/request-embeddings`)
      .set('Cookie', [sessionCookie()])
      .send({ force: true })
      .expect(202);

    expect(forcedResponse.body.data).toMatchObject({
      selectedForEmbedding: 1,
      embedded: 1,
      skipped: 0,
    });
    expect(mocks.embeddingsService.embedText).toHaveBeenCalledTimes(1);
  });

  it('fails closed when embeddings are not ready', async () => {
    mocks.knowledgeRepository.findDocument.mockResolvedValueOnce(documentFixture({
      status: 'indexed',
      ingestionStatus: 'completed',
      chunkCount: 1,
    }));

    const response = await request(createApp())
      .post(`/api/v1/knowledge-documents/${documentId}/request-embeddings`)
      .set('Cookie', [sessionCookie()])
      .send({})
      .expect(409);

    expect(response.body.code).toBe('EMBEDDINGS_NOT_READY');
    expect(mocks.embeddingsService.embedText).not.toHaveBeenCalled();
    expect(mocks.knowledgeRepository.upsertEmbeddedChunkEmbedding).not.toHaveBeenCalled();
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'knowledge_embeddings_failed' }));
  });

  it('persists per-chunk embedding failures with sanitized messages', async () => {
    const failedChunkId = '00000000-0000-0000-0000-000000000614';
    mocks.knowledgeRepository.findDocument.mockResolvedValueOnce(documentFixture({
      status: 'indexed',
      ingestionStatus: 'completed',
      chunkCount: 2,
    }));
    mocks.knowledgeRepository.listDocumentChunksForEmbedding.mockResolvedValueOnce([
      chunkFixture(),
      chunkFixture({
        id: failedChunkId,
        chunkIndex: 1,
        content: 'Conteudo de segundo chunk para embeddings.',
        contentHash: 'chunk-hash-2',
      }),
    ]);
    mocks.embeddingsService.getEmbeddingReadiness.mockReturnValue(readyEmbeddingReadinessFixture());
    mocks.embeddingsService.embedText
      .mockResolvedValueOnce({
        provider: 'openai',
        model: 'text-embedding-3-small',
        dimension: 3,
        vector: [0.1, 0.2, 0.3],
        metadata: { externalProviderCalled: true, rawInputStored: false, rawOutputStored: false },
      })
      .mockRejectedValueOnce(Object.assign(new Error('Provider failed with token=fixture-token-value'), {
        code: 'EMBEDDING_PROVIDER_REQUEST_FAILED',
      }));

    const response = await request(createApp())
      .post(`/api/v1/knowledge-documents/${documentId}/request-embeddings`)
      .set('Cookie', [sessionCookie()])
      .send({ metadata: { scenario: 'partial-failure' } })
      .expect(202);

    expect(response.body.data).toMatchObject({
      status: 'partial',
      requestedChunks: 2,
      selectedForEmbedding: 2,
      embedded: 1,
      skipped: 0,
      failed: 1,
    });
    expect(response.body.data.failures[0]).toMatchObject({
      chunkId: failedChunkId,
      code: 'EMBEDDING_PROVIDER_REQUEST_FAILED',
    });
    expect(response.body.data.failures[0].message).not.toContain('fixture-token-value');
    expect(response.body.data.failures[0].message).not.toContain('token=fixture-token-value');
    expect(mocks.knowledgeRepository.upsertFailedChunkEmbedding).toHaveBeenCalledWith(expect.objectContaining({
      chunkId: failedChunkId,
      errorCode: 'EMBEDDING_PROVIDER_REQUEST_FAILED',
      errorMessage: expect.not.stringContaining('fixture-token-value'),
    }));
  });

  it('rejects sensitive embedding request metadata and missing ingestion permission', async () => {
    mocks.embeddingsService.getEmbeddingReadiness.mockReturnValue(readyEmbeddingReadinessFixture());

    const invalidResponse = await request(createApp())
      .post(`/api/v1/knowledge-documents/${documentId}/request-embeddings`)
      .set('Cookie', [sessionCookie()])
      .send({ metadata: { token: 'secret' } })
      .expect(422);

    await request(createApp())
      .post(`/api/v1/knowledge-documents/${documentId}/request-embeddings`)
      .set('Cookie', [sessionCookie({ ...testUser, permissions: ['knowledge.read'] })])
      .send({})
      .expect(403);

    expect(invalidResponse.body.code).toBe('VALIDATION_ERROR');
  });

  it('persists failed local ingestion job before returning 422 for documents without text', async () => {
    mocks.knowledgeRepository.findDocument.mockResolvedValueOnce(documentFixture({ contentText: null }));

    const response = await request(createApp())
      .post(`/api/v1/knowledge-documents/${documentId}/request-ingestion`)
      .set('Cookie', [sessionCookie()])
      .send({ metadata: { scenario: 'no-content' } })
      .expect(422);

    expect(response.body.code).toBe('KNOWLEDGE_DOCUMENT_NO_CONTENT');
    expect(mocks.knowledgeRepository.recordFailedIngestion).toHaveBeenCalledWith(expect.objectContaining({
      documentId,
      errorCode: 'KNOWLEDGE_DOCUMENT_NO_CONTENT',
      createdById: userId,
    }));
    expect(mocks.knowledgeRepository.requestIngestion).not.toHaveBeenCalled();
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'knowledge_ingestion_failed' }));
  });

  it('lists chunks, source references, job events and RAG readiness', async () => {
    const chunksResponse = await request(createApp())
      .get(`/api/v1/knowledge-documents/${documentId}/chunks`)
      .set('Cookie', [sessionCookie()])
      .expect(200);

    const baseChunksResponse = await request(createApp())
      .get(`/api/v1/knowledge-bases/${knowledgeBaseId}/chunks`)
      .set('Cookie', [sessionCookie()])
      .expect(200);

    const sourceReferencesResponse = await request(createApp())
      .get(`/api/v1/knowledge-documents/${documentId}/source-references`)
      .set('Cookie', [sessionCookie()])
      .expect(200);

    const chunkResponse = await request(createApp())
      .get(`/api/v1/knowledge-chunks/${chunkId}`)
      .set('Cookie', [sessionCookie()])
      .expect(200);

    const chunkSourcesResponse = await request(createApp())
      .get(`/api/v1/knowledge-chunks/${chunkId}/source-references`)
      .set('Cookie', [sessionCookie()])
      .expect(200);

    const jobResponse = await request(createApp())
      .get(`/api/v1/knowledge-ingestion-jobs/${ingestionJobId}`)
      .set('Cookie', [sessionCookie()])
      .expect(200);

    const readinessResponse = await request(createApp())
      .get(`/api/v1/assistants/${assistantId}/rag-readiness`)
      .set('Cookie', [sessionCookie()])
      .expect(200);

    const searchResponse = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/rag-local-search`)
      .set('Cookie', [sessionCookie()])
      .send({ query: 'operacional' })
      .expect(200);

    expect(chunksResponse.body.data[0].id).toBe(chunkId);
    expect(baseChunksResponse.body.pagination.total).toBe(1);
    expect(sourceReferencesResponse.body.data[0].id).toBe(sourceReferenceId);
    expect(chunkResponse.body.data.content).toContain('Politica operacional');
    expect(chunkSourcesResponse.body.data[0].chunkId).toBe(chunkId);
    expect(jobResponse.body.data.events[0].eventType).toBe('knowledge_ingestion_completed');
    expect(readinessResponse.body.data.retrievalMode).toBe('local_chunks_only');
    expect(readinessResponse.body.data.embeddings).toMatchObject({
      enabled: false,
      configured: false,
      provider: 'disabled',
      status: 'disabled',
      failClosed: true,
      externalProviderCalled: false,
    });
    expect(searchResponse.body.data.mode).toBe('keyword_local_placeholder');
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'rag_readiness_checked' }));
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'rag_local_search_executed' }));
  });

  it('executes controlled semantic RAG search without returning vectors or persisting official RAG queries', async () => {
    mocks.embeddingsService.getEmbeddingReadiness.mockReturnValue(readyEmbeddingReadinessFixture());

    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/rag/semantic-search`)
      .set('Cookie', [sessionCookie()])
      .send({ query: 'Politica operacional', limit: 3 })
      .expect(200);

    expect(response.body.data).toMatchObject({
      assistantId,
      status: 'completed',
      retrievalMode: 'semantic_vector',
      semanticEnabled: true,
      vectorStoreUsed: true,
      fallbackUsed: false,
      fallbackReason: null,
      provider: 'openai',
      model: 'text-embedding-3-small',
      dimension: 3,
      resultCount: 1,
    });
    expect(response.body.data.results[0]).toMatchObject({
      chunkId,
      documentId,
      knowledgeBaseId,
      score: 0.82,
      semanticDistance: 0.18,
      matchType: 'semantic_vector',
      source: {
        label: 'Governance document #1',
        sourceUri: `knowledge-document://${documentId}`,
        sectionTitle: 'Governance document',
      },
    });
    const serialized = JSON.stringify(response.body.data);
    expect(serialized).not.toContain('"vector"');
    expect(serialized).not.toContain('[0.1');
    expect(serialized).not.toContain('rawInput');
    expect(serialized).not.toContain('rawOutput');
    expect(mocks.embeddingsService.embedText).toHaveBeenCalledWith(expect.objectContaining({
      text: 'Politica operacional',
      model: 'text-embedding-3-small',
    }));
    expect(mocks.knowledgeRepository.findSemanticRagRetrievalCandidates).toHaveBeenCalledWith(expect.objectContaining({
      assistantId,
      tenantId,
      workspaceIds: [workspaceId],
      queryVector: [0.1, 0.2, 0.3],
      provider: 'openai',
      model: 'text-embedding-3-small',
      dimension: 3,
      take: 3,
    }));
    expect(mocks.knowledgeRepository.createRagQueryWithResults).not.toHaveBeenCalled();
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'rag_semantic_search_requested' }));
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'rag_semantic_search_completed' }));
  });

  it('falls back to lexical RAG search when embeddings are not ready', async () => {
    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/rag/semantic-search`)
      .set('Cookie', [sessionCookie()])
      .send({ query: 'Politica operacional', limit: 5 })
      .expect(200);

    expect(response.body.data).toMatchObject({
      assistantId,
      status: 'completed',
      retrievalMode: 'fallback_local_keyword',
      semanticEnabled: false,
      vectorStoreUsed: false,
      fallbackUsed: true,
      fallbackReason: 'EMBEDDINGS_NOT_READY',
      resultCount: 1,
    });
    expect(response.body.data.results[0].matchType).toBe('content');
    expect(mocks.embeddingsService.embedText).not.toHaveBeenCalled();
    expect(mocks.knowledgeRepository.findSemanticRagRetrievalCandidates).not.toHaveBeenCalled();
    expect(mocks.knowledgeRepository.findRagRetrievalCandidates).toHaveBeenCalledWith(expect.objectContaining({
      assistantId,
      queryText: 'Politica operacional',
    }));
    expect(mocks.knowledgeRepository.createRagQueryWithResults).not.toHaveBeenCalled();
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'rag_semantic_search_fallback' }));
  });

  it('falls back to lexical RAG search when semantic retrieval returns no results', async () => {
    mocks.embeddingsService.getEmbeddingReadiness.mockReturnValue(readyEmbeddingReadinessFixture());
    mocks.knowledgeRepository.findSemanticRagRetrievalCandidates.mockResolvedValueOnce({
      readiness: ragReadinessFixture(),
      chunks: [],
      semanticCandidateCount: 1,
    });

    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/rag/semantic-search`)
      .set('Cookie', [sessionCookie()])
      .send({ query: 'Politica operacional', limit: 5 })
      .expect(200);

    expect(response.body.data).toMatchObject({
      retrievalMode: 'fallback_local_keyword',
      fallbackUsed: true,
      fallbackReason: 'SEMANTIC_NO_RESULTS',
      resultCount: 1,
    });
    expect(mocks.knowledgeRepository.findRagRetrievalCandidates).toHaveBeenCalled();
    expect(mocks.knowledgeRepository.createRagQueryWithResults).not.toHaveBeenCalled();
  });

  it('returns a controlled response when fallback is disabled and semantic search is unavailable', async () => {
    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/rag/semantic-search`)
      .set('Cookie', [sessionCookie()])
      .send({ query: 'Politica operacional', fallback: false })
      .expect(200);

    expect(response.body.data).toMatchObject({
      status: 'blocked',
      retrievalMode: 'semantic_vector',
      vectorStoreUsed: false,
      fallbackUsed: false,
      fallbackReason: 'EMBEDDINGS_NOT_READY',
      resultCount: 0,
      results: [],
    });
    expect(mocks.knowledgeRepository.findRagRetrievalCandidates).not.toHaveBeenCalled();
    expect(mocks.knowledgeRepository.findSemanticRagRetrievalCandidates).not.toHaveBeenCalled();
  });

  it('validates semantic RAG search payload and knowledge.read permission', async () => {
    const invalidResponse = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/rag/semantic-search`)
      .set('Cookie', [sessionCookie()])
      .send({ query: 'a', limit: 99 })
      .expect(422);

    const forbiddenUser: AuthenticatedUser = {
      ...testUser,
      permissions: catalogPermissions.filter((permission) => permission !== 'knowledge.read'),
    };
    const forbiddenResponse = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/rag/semantic-search`)
      .set('Cookie', [sessionCookie(forbiddenUser)])
      .send({ query: 'Politica operacional' })
      .expect(403);

    expect(invalidResponse.body.code).toBe('VALIDATION_ERROR');
    expect(forbiddenResponse.body.code).toBe('FORBIDDEN');
  });

  it('executes official RAG query with hybrid retrieval, persisted citations and history', async () => {
    mocks.embeddingsService.getEmbeddingReadiness.mockReturnValue(readyEmbeddingReadinessFixture());

    const queryResponse = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/rag/query`)
      .set('Cookie', [sessionCookie()])
      .send({ query: 'Politica operacional', limit: 5 })
      .expect(201);

    const historyResponse = await request(createApp())
      .get(`/api/v1/assistants/${assistantId}/rag/queries`)
      .set('Cookie', [sessionCookie()])
      .expect(200);

    const detailResponse = await request(createApp())
      .get(`/api/v1/rag/queries/${ragQueryId}`)
      .set('Cookie', [sessionCookie()])
      .expect(200);

    const sourcesResponse = await request(createApp())
      .get(`/api/v1/rag/queries/${ragQueryId}/sources`)
      .set('Cookie', [sessionCookie()])
      .expect(200);

    expect(queryResponse.body.data.status).toBe('completed');
    expect(queryResponse.body.data).toMatchObject({
      retrievalMode: 'hybrid_keyword_semantic',
      keywordUsed: true,
      semanticEnabled: true,
      semanticUsed: true,
      hybridMergeApplied: true,
      stubKeywordPriority: false,
      vectorStoreUsed: true,
      fallbackUsed: false,
      fallbackReason: null,
      provider: 'openai',
      model: 'text-embedding-3-small',
      dimension: 3,
    });
    expect(queryResponse.body.data.resultCount).toBe(1);
    expect(queryResponse.body.data.sources[0].citationLabel).toBe('Fonte 1');
    expect(queryResponse.body.data.sources[0].documentTitle).toBe('Governance document');
    expect(queryResponse.body.data.sources[0].matchType).toBe('content');
    expect(historyResponse.body.pagination.total).toBe(1);
    expect(detailResponse.body.data.queryId).toBe(ragQueryId);
    expect(sourcesResponse.body.data[0].sourceReferenceId).toBe(sourceReferenceId);
    const serialized = JSON.stringify(queryResponse.body.data);
    expect(serialized).not.toContain('[0.1');
    expect(serialized).not.toContain('rawInput');
    expect(serialized).not.toContain('rawOutput');
    expect(mocks.embeddingsService.embedText).toHaveBeenCalledWith(expect.objectContaining({
      text: 'Politica operacional',
      model: 'text-embedding-3-small',
    }));
    expect(mocks.knowledgeRepository.findSemanticRagRetrievalCandidates).toHaveBeenCalledWith(expect.objectContaining({
      assistantId,
      tenantId,
      workspaceIds: [workspaceId],
      queryVector: [0.1, 0.2, 0.3],
      provider: 'openai',
      model: 'text-embedding-3-small',
      dimension: 3,
      take: 5,
    }));
    expect(mocks.knowledgeRepository.createRagQueryWithResults).toHaveBeenCalledWith(expect.objectContaining({
      mode: 'hybrid_keyword_semantic',
      status: 'completed',
      resultCount: 1,
      metadata: expect.objectContaining({
        retrievalMode: 'hybrid_keyword_semantic',
        keywordUsed: true,
        semanticEnabled: true,
        semanticUsed: true,
        hybridMergeApplied: true,
        stubKeywordPriority: false,
        vectorStoreUsed: true,
        fallbackUsed: false,
        fallbackReason: null,
        provider: 'openai',
        model: 'text-embedding-3-small',
        dimension: 3,
      }),
      results: expect.arrayContaining([
        expect.objectContaining({
          citationLabel: 'Fonte 1',
          matchType: 'content',
          metadata: expect.objectContaining({
            rawScore: expect.any(Number),
            semanticAuxiliary: true,
            semanticScore: 0.82,
            chunkIndex: 0,
            tokenEstimate: 12,
            charCount: 52,
            documentTitle: 'Governance document',
            sourceReferenceLabel: 'Governance document #1',
          }),
        }),
      ]),
    }));
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'rag_query_requested' }));
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'rag_query_completed' }));
  });

  it('answers the five 16I homologation retrieval questions with hybrid stub keyword priority', async () => {
    env.KNOWLEDGE_RETRIEVAL_MODE = 'hybrid';
    env.KNOWLEDGE_RETRIEVAL_SCORE_THRESHOLD = 0;
    mocks.embeddingsService.getEmbeddingReadiness.mockReturnValue(stubEmbeddingReadinessFixture());
    mocks.embeddingsService.embedText.mockResolvedValue({
      provider: 'stub',
      model: 'stub-sha256-v1',
      dimension: 32,
      vector: Array.from({ length: 32 }, (_, index) => index / 32),
      usage: { inputTokens: 12 },
      metadata: {
        externalProviderCalled: false,
        rawInputStored: false,
        rawOutputStored: false,
      },
    });

    const chunks = homologation16iChunks();
    const policyChunk = chunks.find((chunk) => chunk.id === homologation16i.policyChunkId)!;
    const faqChunk = chunks.find((chunk) => chunk.id === homologation16i.faqChunkId)!;
    const equipmentChunk = chunks.find((chunk) => chunk.id === homologation16i.equipmentChunkId)!;
    const cases = [
      {
        query: 'Qual é a frase-código oficial da homologação 16I?',
        expectedDocumentId: homologation16i.policyDocumentId,
        expectedDocumentTitle: 'politicas-rh-16i.md',
        expectedExcerpt: 'frase-código oficial',
        semanticChunks: [equipmentChunk],
        expectedMode: 'hybrid_stub_keyword_priority',
        expectedFallback: false,
      },
      {
        query: 'Segundo a Base Homologação 16I, qual é a antecedência mínima para solicitar férias?',
        expectedDocumentId: homologation16i.policyDocumentId,
        expectedDocumentTitle: 'politicas-rh-16i.md',
        expectedExcerpt: '45 dias',
        semanticChunks: [equipmentChunk],
        expectedMode: 'hybrid_stub_keyword_priority',
        expectedFallback: false,
      },
      {
        query: 'Segundo a Base Homologação 16I, quantas vezes por semana o home office pode ocorrer?',
        expectedDocumentId: homologation16i.policyDocumentId,
        expectedDocumentTitle: 'politicas-rh-16i.md',
        expectedExcerpt: 'até 3 vezes por semana',
        semanticChunks: [faqChunk, equipmentChunk],
        expectedMode: 'hybrid_stub_keyword_priority',
        expectedFallback: false,
      },
      {
        query: 'Na base de equipamentos 16I, qual item exige aprovação de TI?',
        expectedDocumentId: homologation16i.equipmentDocumentId,
        expectedDocumentTitle: 'equipamentos-16i.csv',
        expectedExcerpt: 'Software externo',
        semanticChunks: [policyChunk],
        expectedMode: 'hybrid_stub_keyword_priority',
        expectedFallback: false,
      },
      {
        query: 'Segundo o FAQ TI 16I, o que deve ser feito para instalar software externo?',
        expectedDocumentId: homologation16i.faqDocumentId,
        expectedDocumentTitle: 'faq-ti-16i.txt',
        expectedExcerpt: 'abrir chamado para TI',
        semanticChunks: [],
        expectedMode: 'semantic_fallback_local_keyword',
        expectedFallback: true,
      },
    ];

    for (const item of cases) {
      mocks.knowledgeRepository.findRagRetrievalCandidates.mockResolvedValueOnce({
        readiness: ragReadinessFixture({
          documentsIngested: 3,
          documentCount: 3,
          chunksAvailable: 3,
          chunkCount: 3,
          sourceReferenceCount: 3,
          embeddingsAvailable: 3,
        }),
        chunks,
      });
      mocks.knowledgeRepository.findSemanticRagRetrievalCandidates.mockResolvedValueOnce({
        readiness: ragReadinessFixture({
          documentsIngested: 3,
          documentCount: 3,
          chunksAvailable: 3,
          chunkCount: 3,
          sourceReferenceCount: 3,
          embeddingsAvailable: 3,
        }),
        chunks: item.semanticChunks,
        semanticCandidateCount: item.semanticChunks.length === 0 ? 1 : item.semanticChunks.length,
      });

      const response = await request(createApp())
        .post(`/api/v1/assistants/${assistantId}/rag/query`)
        .set('Cookie', [sessionCookie()])
        .send({ query: item.query, limit: 1 })
        .expect(201);

      expect(response.body.data).toMatchObject({
        status: 'completed',
        retrievalMode: item.expectedMode,
        provider: 'stub',
        model: 'stub-sha256-v1',
        dimension: 32,
        keywordUsed: true,
        semanticEnabled: true,
        semanticUsed: true,
        fallbackUsed: item.expectedFallback,
        resultCount: 1,
      });
      expect(response.body.data.sources[0]).toMatchObject({
        documentId: item.expectedDocumentId,
        documentTitle: item.expectedDocumentTitle,
      });
      expect(response.body.data.sources[0].excerpt).toContain(item.expectedExcerpt);

      const persistedCalls = mocks.knowledgeRepository.createRagQueryWithResults.mock.calls;
      const persistedInput = persistedCalls[persistedCalls.length - 1]?.[0];
      expect(persistedInput).toEqual(expect.objectContaining({
        mode: item.expectedMode,
        resultCount: 1,
        metadata: expect.objectContaining({
          retrievalMode: item.expectedMode,
          keywordUsed: true,
          semanticEnabled: true,
          semanticUsed: true,
          provider: 'stub',
          model: 'stub-sha256-v1',
          dimension: 32,
          fallbackUsed: item.expectedFallback,
        }),
        results: [
          expect.objectContaining({
            documentId: item.expectedDocumentId,
            excerpt: expect.stringContaining(item.expectedExcerpt),
            metadata: expect.objectContaining({
              documentTitle: item.expectedDocumentTitle,
            }),
          }),
        ],
      }));
      if (item.expectedMode === 'hybrid_stub_keyword_priority') {
        expect(persistedInput?.metadata).toEqual(expect.objectContaining({
          hybridMergeApplied: true,
          stubKeywordPriority: true,
          vectorStoreUsed: true,
        }));
      } else {
        expect(persistedInput?.metadata).toEqual(expect.objectContaining({
          fallbackReason: 'SEMANTIC_NO_RESULTS',
          vectorStoreUsed: true,
        }));
      }
    }
  });

  it('prioritizes stopword-flexible notebook phrase ranking over semantic stub noise', async () => {
    env.KNOWLEDGE_RETRIEVAL_MODE = 'hybrid';
    env.KNOWLEDGE_RETRIEVAL_SCORE_THRESHOLD = 0;
    mocks.embeddingsService.getEmbeddingReadiness.mockReturnValue(stubEmbeddingReadinessFixture());
    mocks.embeddingsService.embedText.mockResolvedValue({
      provider: 'stub',
      model: 'stub-sha256-v1',
      dimension: 32,
      vector: Array.from({ length: 32 }, (_, index) => index / 32),
      usage: { inputTokens: 4 },
      metadata: {
        externalProviderCalled: false,
        rawInputStored: false,
        rawOutputStored: false,
      },
    });

    const chunks = homologation16iChunks();
    const equipmentChunk = chunks.find((chunk) => chunk.id === homologation16i.equipmentChunkId)!;
    mocks.knowledgeRepository.findRagRetrievalCandidates.mockResolvedValueOnce({
      readiness: ragReadinessFixture({
        documentsIngested: 3,
        documentCount: 3,
        chunksAvailable: 3,
        chunkCount: 3,
        sourceReferenceCount: 3,
        embeddingsAvailable: 3,
      }),
      chunks,
    });
    mocks.knowledgeRepository.findSemanticRagRetrievalCandidates.mockResolvedValueOnce({
      readiness: ragReadinessFixture({
        documentsIngested: 3,
        documentCount: 3,
        chunksAvailable: 3,
        chunkCount: 3,
        sourceReferenceCount: 3,
        embeddingsAvailable: 3,
      }),
      chunks: [equipmentChunk],
      semanticCandidateCount: 1,
    });

    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/rag/query`)
      .set('Cookie', [sessionCookie()])
      .send({ query: 'troca notebook', limit: 1 })
      .expect(201);

    expect(response.body.data).toMatchObject({
      status: 'completed',
      retrievalMode: 'hybrid_stub_keyword_priority',
      keywordUsed: true,
      semanticEnabled: true,
      semanticUsed: true,
      hybridMergeApplied: true,
      stubKeywordPriority: true,
      resultCount: 1,
    });
    expect(response.body.data.sources[0]).toMatchObject({
      documentId: homologation16i.faqDocumentId,
      documentTitle: 'faq-ti-16i.txt',
    });
    expect(response.body.data.sources[0].excerpt).toContain('troca de notebook corporativo');
    const persistedInput = mocks.knowledgeRepository.createRagQueryWithResults.mock.calls.at(-1)?.[0];
    expect(persistedInput).toEqual(expect.objectContaining({
      mode: 'hybrid_stub_keyword_priority',
      resultCount: 1,
      metadata: expect.objectContaining({
        retrievalMode: 'hybrid_stub_keyword_priority',
        hybridMergeApplied: true,
        stubKeywordPriority: true,
      }),
      results: [
        expect.objectContaining({
          documentId: homologation16i.faqDocumentId,
          excerpt: expect.stringContaining('troca de notebook corporativo'),
        }),
      ],
    }));
  });

  it('falls back official RAG query to lexical retrieval when embeddings are not ready', async () => {
    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/rag/query`)
      .set('Cookie', [sessionCookie()])
      .send({ query: 'Politica operacional', limit: 5 })
      .expect(201);

    expect(response.body.data).toMatchObject({
      status: 'completed',
      retrievalMode: 'semantic_fallback_local_keyword',
      semanticEnabled: false,
      vectorStoreUsed: false,
      fallbackUsed: true,
      fallbackReason: 'EMBEDDINGS_NOT_READY',
      resultCount: 1,
    });
    expect(response.body.data.sources[0].matchType).toBe('content');
    expect(mocks.embeddingsService.embedText).not.toHaveBeenCalled();
    expect(mocks.knowledgeRepository.findSemanticRagRetrievalCandidates).not.toHaveBeenCalled();
    expect(mocks.knowledgeRepository.createRagQueryWithResults).toHaveBeenCalledWith(expect.objectContaining({
      mode: 'semantic_fallback_local_keyword',
      status: 'completed',
      resultCount: 1,
      metadata: expect.objectContaining({
        retrievalMode: 'semantic_fallback_local_keyword',
        semanticEnabled: false,
        vectorStoreUsed: false,
        fallbackUsed: true,
        fallbackReason: 'EMBEDDINGS_NOT_READY',
      }),
      results: expect.arrayContaining([
        expect.objectContaining({
          citationLabel: 'Fonte 1',
          matchType: 'content',
          metadata: expect.objectContaining({
            rawScore: expect.any(Number),
            chunkIndex: 0,
            tokenEstimate: 12,
            charCount: 52,
          }),
        }),
      ]),
    }));
  });

  it('falls back official RAG query to lexical retrieval when semantic search has no results', async () => {
    mocks.embeddingsService.getEmbeddingReadiness.mockReturnValue(readyEmbeddingReadinessFixture());
    mocks.knowledgeRepository.findSemanticRagRetrievalCandidates.mockResolvedValueOnce({
      readiness: ragReadinessFixture(),
      chunks: [],
      semanticCandidateCount: 1,
    });

    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/rag/query`)
      .set('Cookie', [sessionCookie()])
      .send({ query: 'Politica operacional', limit: 5 })
      .expect(201);

    expect(response.body.data).toMatchObject({
      status: 'completed',
      retrievalMode: 'semantic_fallback_local_keyword',
      semanticEnabled: true,
      semanticUsed: true,
      vectorStoreUsed: true,
      fallbackUsed: true,
      fallbackReason: 'SEMANTIC_NO_RESULTS',
      resultCount: 1,
    });
    expect(mocks.embeddingsService.embedText).toHaveBeenCalled();
    expect(mocks.knowledgeRepository.findSemanticRagRetrievalCandidates).toHaveBeenCalled();
    expect(mocks.knowledgeRepository.createRagQueryWithResults).toHaveBeenCalledWith(expect.objectContaining({
      mode: 'semantic_fallback_local_keyword',
      metadata: expect.objectContaining({
        fallbackReason: 'SEMANTIC_NO_RESULTS',
        semanticUsed: true,
        vectorStoreUsed: true,
      }),
      results: expect.arrayContaining([expect.objectContaining({ matchType: 'content' })]),
    }));
  });

  it('fails closed official RAG query on semantic repository failure', async () => {
    mocks.embeddingsService.getEmbeddingReadiness.mockReturnValue(readyEmbeddingReadinessFixture());
    mocks.knowledgeRepository.findSemanticRagRetrievalCandidates.mockRejectedValueOnce(new Error('semantic unavailable'));

    await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/rag/query`)
      .set('Cookie', [sessionCookie()])
      .send({ query: 'Politica operacional', limit: 5 })
      .expect(503);

    expect(mocks.knowledgeRepository.createRagQueryWithResults).not.toHaveBeenCalled();
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({
      action: 'rag_query_failed',
      metadata: expect.objectContaining({ errorCode: 'RAG_RETRIEVAL_FAILED' }),
    }));
  });

  it('persists blocked official RAG query when readiness is not satisfied', async () => {
    mocks.knowledgeRepository.findRagRetrievalCandidates.mockResolvedValueOnce({
      readiness: ragReadinessFixture({
        activeKnowledgeBaseIds: [],
        knowledgeBasesBound: 0,
        knowledgeBaseCount: 0,
        documentsIngested: 0,
        documentCount: 0,
        chunksAvailable: 0,
        chunkCount: 0,
        sourceReferenceCount: 0,
        blockedReasons: ['NO_ENABLED_KNOWLEDGE_BINDINGS'],
      }),
      chunks: [],
    });

    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/rag/query`)
      .set('Cookie', [sessionCookie()])
      .send({ query: 'Politica operacional', limit: 5 })
      .expect(201);

    expect(response.body.data.status).toBe('blocked');
    expect(response.body.data.code).toBe('RAG_NOT_READY');
    expect(response.body.data.reasons).toContain('NO_ENABLED_KNOWLEDGE_BINDINGS');
    expect(response.body.data).toMatchObject({
      retrievalMode: 'local_readiness',
      semanticEnabled: false,
      vectorStoreUsed: false,
      fallbackUsed: false,
      fallbackReason: 'RAG_NOT_READY',
    });
    expect(mocks.knowledgeRepository.createRagQueryWithResults).toHaveBeenCalledWith(expect.objectContaining({
      mode: 'local_readiness',
      status: 'blocked',
      blockedReason: 'NO_ENABLED_KNOWLEDGE_BINDINGS',
      resultCount: 0,
      metadata: expect.objectContaining({
        retrievalMode: 'local_readiness',
        fallbackReason: 'RAG_NOT_READY',
      }),
    }));
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'rag_query_blocked' }));
  });

  it('validates official RAG query payload', async () => {
    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/rag/query`)
      .set('Cookie', [sessionCookie()])
      .send({ query: 'a', limit: 99 })
      .expect(422);

    expect(response.body.code).toBe('VALIDATION_ERROR');
  });

  it('creates and lists assistant knowledge bindings', async () => {
    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/knowledge-bindings`)
      .set('Cookie', [sessionCookie()])
      .send({ knowledgeBaseId, retrievalMode: 'retrieval_placeholder', priority: 10 })
      .expect(201);

    const listResponse = await request(createApp())
      .get(`/api/v1/assistants/${assistantId}/knowledge-bindings`)
      .set('Cookie', [sessionCookie()])
      .expect(200);

    expect(response.body.data.knowledgeBaseId).toBe(knowledgeBaseId);
    expect(listResponse.body.data).toHaveLength(1);
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'knowledge_binding_created' }));
  });

  it('blocks assistant knowledge binding across workspace scope', async () => {
    mocks.knowledgeRepository.findKnowledgeBaseById.mockResolvedValueOnce(knowledgeBaseFixture({ workspaceId: otherWorkspaceId }));

    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/knowledge-bindings`)
      .set('Cookie', [sessionCookie()])
      .send({ knowledgeBaseId })
      .expect(403);

    expect(response.body.code).toBe('WORKSPACE_SCOPE_MISMATCH');
    expect(mocks.knowledgeRepository.createBinding).not.toHaveBeenCalled();
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'permission_denied' }));
  });

  it('creates and lists MCP servers and tools', async () => {
    const serverResponse = await request(createApp())
      .post('/api/v1/mcp/servers')
      .set('Cookie', [sessionCookie()])
      .send({
        name: 'Governed MCP Server',
        baseUrl: 'https://mcp.example.local',
        status: 'active',
        trustLevel: 'restricted',
      })
      .expect(201);

    const toolResponse = await request(createApp())
      .post(`/api/v1/mcp/servers/${mcpServerId}/tools`)
      .set('Cookie', [sessionCookie()])
      .send({ name: 'search_records', riskLevel: 'high', inputSchema: { type: 'object' } })
      .expect(201);

    await request(createApp())
      .get(`/api/v1/mcp/servers/${mcpServerId}/tools`)
      .set('Cookie', [sessionCookie()])
      .expect(200);

    expect(serverResponse.body.data.status).toBe('active');
    expect(toolResponse.body.data.requiresApproval).toBe(true);
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'mcp_server_created' }));
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'mcp_tool_created' }));
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'mcp_policy_updated' }));
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'mcp.tool.catalog.viewed' }));
  });

  it('allows ordinary MCP registration with the closed default classification', async () => {
    const catalogEditor = {
      ...testUser,
      permissions: ['mcp.create', 'mcp.update'],
    };

    await request(createApp())
      .post('/api/v1/mcp/servers')
      .set('Cookie', [sessionCookie(catalogEditor)])
      .send({ name: 'Governed remote server' })
      .expect(201);

    expect(mocks.mcpRepository.createServer).toHaveBeenCalledWith(
      expect.objectContaining({
        trustLevel: 'restricted',
        riskLevel: 'medium',
      }),
    );
  });

  it.each([
    { trustLevel: 'trusted' },
    { riskLevel: 'low' },
    { riskLevel: 'high' },
  ])('rejects non-default MCP classification without policy authority: %j', async (classification) => {
    const catalogEditor = {
      ...testUser,
      permissions: ['mcp.create', 'mcp.update'],
    };

    await request(createApp())
      .post('/api/v1/mcp/servers')
      .set('Cookie', [sessionCookie(catalogEditor)])
      .send({
        name: 'Unauthorized classification',
        ...classification,
      })
      .expect(403);

    expect(mocks.mcpRepository.createServer).not.toHaveBeenCalled();
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'permission_denied',
        metadata: expect.objectContaining({
          policy: 'mcp.policies.manage',
        }),
      }),
    );
  });

  it('blocks direct remote promotion even for policy administrators', async () => {
    await request(createApp())
      .post('/api/v1/mcp/servers')
      .set('Cookie', [sessionCookie()])
      .send({
        name: 'Direct remote promotion',
        trustLevel: 'trusted',
        riskLevel: 'low',
      })
      .expect(409);

    expect(mocks.mcpRepository.createServer).not.toHaveBeenCalled();
  });

  it.each([
    { trustLevel: 'trusted' },
    { riskLevel: 'low' },
    { serverType: 'local' },
  ])('rejects unauthorized MCP classification changes: %j', async (classification) => {
    const catalogEditor = {
      ...testUser,
      permissions: ['mcp.update'],
    };

    await request(createApp())
      .patch(`/api/v1/mcp/servers/${mcpServerId}`)
      .set('Cookie', [sessionCookie(catalogEditor)])
      .send(classification)
      .expect(403);

    expect(mocks.mcpRepository.updateServer).not.toHaveBeenCalled();
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'permission_denied',
      }),
    );
  });

  it('blocks converting a local MCP server to remote without policy authority', async () => {
    mocks.mcpRepository.findServer.mockResolvedValueOnce(
      mcpServerFixture({
        serverType: 'local',
        trustLevel: 'trusted',
        riskLevel: 'low',
      }),
    );

    const catalogEditor = {
      ...testUser,
      permissions: ['mcp.update'],
    };

    await request(createApp())
      .patch(`/api/v1/mcp/servers/${mcpServerId}`)
      .set('Cookie', [sessionCookie(catalogEditor)])
      .send({ serverType: 'remote' })
      .expect(403);

    expect(mocks.mcpRepository.updateServer).not.toHaveBeenCalled();
  });

  it('preserves ordinary MCP edits without writing unchanged classification fields', async () => {
    const catalogEditor = {
      ...testUser,
      permissions: ['mcp.update'],
    };

    mocks.mcpRepository.updateServer.mockResolvedValueOnce(
      mcpServerFixture({ name: 'Updated catalog name' }),
    );

    await request(createApp())
      .patch(`/api/v1/mcp/servers/${mcpServerId}`)
      .set('Cookie', [sessionCookie(catalogEditor)])
      .send({
        name: 'Updated catalog name',
        trustLevel: 'restricted',
        riskLevel: 'medium',
        serverType: 'remote',
      })
      .expect(200);

    expect(mocks.mcpRepository.updateServer).toHaveBeenCalledWith(
      mcpServerId,
      tenantId,
      [workspaceId],
      { name: 'Updated catalog name' },
      expect.objectContaining({ id: mcpServerId, updatedAt: now }),
    );
  });

  it('does not persist a classification-only no-op from a catalog editor', async () => {
    const catalogEditor = {
      ...testUser,
      permissions: ['mcp.update'],
    };

    await request(createApp())
      .patch(`/api/v1/mcp/servers/${mcpServerId}`)
      .set('Cookie', [sessionCookie(catalogEditor)])
      .send({
        trustLevel: 'restricted',
        riskLevel: 'medium',
        serverType: 'remote',
      })
      .expect(200);

    expect(mocks.mcpRepository.updateServer).not.toHaveBeenCalled();
  });

  it('blocks classification through the ordinary server PATCH', async () => {
    await request(createApp())
      .patch(`/api/v1/mcp/servers/${mcpServerId}`)
      .set('Cookie', [sessionCookie()])
      .send({ trustLevel: 'trusted', riskLevel: 'low' })
      .expect(409);

    expect(mocks.mcpRepository.updateServer).not.toHaveBeenCalled();
  });

  it('preserves explicit local classification for authorized administrators', async () => {
    mocks.mcpRepository.createServer.mockResolvedValueOnce(
      mcpServerFixture({ serverType: 'local', trustLevel: 'trusted', riskLevel: 'low' }),
    );

    await request(createApp())
      .post('/api/v1/mcp/servers')
      .set('Cookie', [sessionCookie()])
      .send({
        name: 'Authorized local server',
        serverType: 'local',
        trustLevel: 'trusted',
        riskLevel: 'low',
      })
      .expect(201);
  });

  it('returns a structural assessment without changing classification', async () => {
    mocks.assessCorporateReadonlyServer.mockReturnValueOnce({
      status: 'candidate',
      eligibleForAdministrativeReview: true,
      reasons: [],
      dnsChecked: false,
      transportChecked: false,
    });

    const response = await request(createApp())
      .get(`/api/v1/mcp/servers/${mcpServerId}/governance-assessment`)
      .set('Cookie', [sessionCookie()])
      .expect(200);

    expect(response.body.data).toMatchObject({
      serverId: mcpServerId,
      expectedUpdatedAt: now.toISOString(),
      status: 'candidate',
      trustLevel: 'restricted',
      riskLevel: 'medium',
    });
    expect(mocks.mcpRepository.classifyRemoteServer).not.toHaveBeenCalled();
  });

  it('blocks governance assessment without policy authority', async () => {
    await request(createApp())
      .get(`/api/v1/mcp/servers/${mcpServerId}/governance-assessment`)
      .set('Cookie', [sessionCookie({ ...testUser, permissions: ['mcp.read'] })])
      .expect(403);
    expect(mocks.assessCorporateReadonlyServer).not.toHaveBeenCalled();
  });

  it('blocks governance classification without policy authority', async () => {
    await request(createApp())
      .post(`/api/v1/mcp/servers/${mcpServerId}/governance-classification`)
      .set('Cookie', [sessionCookie({ ...testUser, permissions: ['mcp.update'] })])
      .send({ expectedUpdatedAt: now.toISOString(), confirmClassification: true, reason: 'Administrative review completed' })
      .expect(403);
    expect(mocks.mcpRepository.classifyRemoteServer).not.toHaveBeenCalled();
  });

  it('requires explicit confirmation for classification', async () => {
    await request(createApp())
      .post(`/api/v1/mcp/servers/${mcpServerId}/governance-classification`)
      .set('Cookie', [sessionCookie()])
      .send({ expectedUpdatedAt: now.toISOString(), reason: 'Administrative review completed' })
      .expect(422);
    expect(mocks.mcpRepository.classifyRemoteServer).not.toHaveBeenCalled();
  });

  it('rejects an outdated governance assessment revision', async () => {
    const response = await request(createApp())
      .post(`/api/v1/mcp/servers/${mcpServerId}/governance-classification`)
      .set('Cookie', [sessionCookie()])
      .send({ expectedUpdatedAt: '2020-01-01T00:00:00.000Z', confirmClassification: true, reason: 'Administrative review completed' })
      .expect(409);
    expect(response.body.code).toBe('MCP_SERVER_REVISION_CONFLICT');
    expect(mocks.mcpRepository.classifyRemoteServer).not.toHaveBeenCalled();
  });

  it('rejects classification when technical assessment is blocked', async () => {
    mocks.assessCorporateReadonlyServer.mockReturnValueOnce({ status: 'blocked', reasons: ['corporate_origin_not_approved'] });
    const response = await request(createApp())
      .post(`/api/v1/mcp/servers/${mcpServerId}/governance-classification`)
      .set('Cookie', [sessionCookie()])
      .send({ expectedUpdatedAt: now.toISOString(), confirmClassification: true, reason: 'Administrative review completed' })
      .expect(409);
    expect(response.body.code).toBe('MCP_SERVER_ASSESSMENT_BLOCKED');
    expect(mocks.mcpRepository.classifyRemoteServer).not.toHaveBeenCalled();
  });

  it('classifies a candidate through the dedicated administrative operation', async () => {
    mocks.assessCorporateReadonlyServer.mockReturnValueOnce({ status: 'candidate', reasons: [] });
    mocks.mcpRepository.classifyRemoteServer.mockResolvedValueOnce(
      mcpServerFixture({ trustLevel: 'trusted', riskLevel: 'low' }),
    );
    const reason = 'Administrative review completed';
    const response = await request(createApp())
      .post(`/api/v1/mcp/servers/${mcpServerId}/governance-classification`)
      .set('Cookie', [sessionCookie()])
      .send({ expectedUpdatedAt: now.toISOString(), confirmClassification: true, reason })
      .expect(200);
    expect(response.body.data).toMatchObject({ trustLevel: 'trusted', riskLevel: 'low' });
    expect(mocks.mcpRepository.classifyRemoteServer).toHaveBeenCalledWith(
      expect.objectContaining({ id: mcpServerId, updatedAt: now }),
      tenantId,
      [workspaceId],
      expect.objectContaining({
        action: 'mcp_server_governance_classified',
        actorUserId: userId,
        metadata: expect.objectContaining({
          reasonHash: expect.stringMatching(/^[a-f0-9]{64}$/),
          reasonLength: reason.length,
          executionAuthorized: false,
        }),
      }),
    );
    expect(JSON.stringify(mocks.mcpRepository.classifyRemoteServer.mock.calls)).not.toContain(reason);
  });

  it('fails closed if atomic classification cannot be persisted', async () => {
    mocks.assessCorporateReadonlyServer.mockReturnValueOnce({ status: 'candidate', reasons: [] });
    mocks.mcpRepository.classifyRemoteServer.mockResolvedValueOnce(null);
    const response = await request(createApp())
      .post(`/api/v1/mcp/servers/${mcpServerId}/governance-classification`)
      .set('Cookie', [sessionCookie()])
      .send({ expectedUpdatedAt: now.toISOString(), confirmClassification: true, reason: 'Administrative review completed' })
      .expect(409);
    expect(response.body.code).toBe('MCP_SERVER_CLASSIFICATION_CONFLICT');
  });

  it.each([
    { baseUrl: 'https://changed.example.test' },
    { authType: 'none' },
    { secretRef: 'env://OTHER_TOKEN' },
    { serverType: 'local' },
    { metadata: { version: 'changed' } },
  ])('blocks sensitive edits on a classified remote server: %j', async (payload) => {
    mocks.mcpRepository.findServer.mockResolvedValueOnce(
      mcpServerFixture({
        trustLevel: 'trusted',
        riskLevel: 'low',
        authType: 'bearer',
        secretRef: 'env://ORCHESTRA_CORPORATE_READONLY_STATUS_TOKEN',
      }),
    );
    const response = await request(createApp())
      .patch(`/api/v1/mcp/servers/${mcpServerId}`)
      .set('Cookie', [sessionCookie()])
      .send(payload)
      .expect(409);
    expect(response.body.code).toBe('MCP_GOVERNANCE_RECLASSIFICATION_REQUIRED');
    expect(mocks.mcpRepository.updateServer).not.toHaveBeenCalled();
  });

  it('blocks reactivation of a classified remote server through ordinary PATCH', async () => {
    mocks.mcpRepository.findServer.mockResolvedValueOnce(
      mcpServerFixture({ trustLevel: 'trusted', riskLevel: 'low', status: 'disabled' }),
    );
    await request(createApp())
      .patch(`/api/v1/mcp/servers/${mcpServerId}`)
      .set('Cookie', [sessionCookie()])
      .send({ status: 'active' })
      .expect(409);
    expect(mocks.mcpRepository.updateServer).not.toHaveBeenCalled();
  });

  it('rejects an ordinary server update when its revision conflicts', async () => {
    mocks.mcpRepository.updateServer.mockResolvedValueOnce(null);
    const response = await request(createApp())
      .patch(`/api/v1/mcp/servers/${mcpServerId}`)
      .set('Cookie', [sessionCookie()])
      .send({ name: 'Conflicting update' })
      .expect(409);
    expect(response.body.code).toBe('MCP_SERVER_REVISION_CONFLICT');
  });

  it('exposes a fail-closed local demo precheck and protects the seeded catalog', async () => {
    mocks.mcpRepository.findServer.mockResolvedValue(mcpServerFixture({
      id: mcpLocalDemoServerId,
      name: 'MCP Demo Local — Corporate Readonly',
      serverType: 'local',
      baseUrl: null,
      trustLevel: 'trusted',
      riskLevel: 'low',
      metadata: {
        phase: '18D',
        localDemo: true,
        readOnly: true,
        sandboxOnly: true,
        remoteExecution: false,
        externalNetworkAllowed: false,
        writeToolsAllowed: false,
      },
    }));

    const precheckResponse = await request(createApp())
      .get(`/api/v1/mcp/servers/${mcpLocalDemoServerId}/local-demo-precheck`)
      .set('Cookie', [sessionCookie()])
      .expect(200);

    expect(precheckResponse.body.data).toMatchObject({
      status: 'ready',
      configured: true,
      healthy: true,
      allowed: false,
      failClosed: true,
      mode: 'local_demo_precheck',
      policy: {
        readOnly: true,
        remoteExecution: false,
        writeToolsAllowed: false,
        externalNetworkAllowed: false,
        sandboxOnly: true,
        allowRuntimeExecution: false,
      },
    });
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'mcp.precheck.demo_checked' }));

    await request(createApp())
      .get(`/api/v1/mcp/servers/${mcpLocalDemoServerId}`)
      .set('Cookie', [sessionCookie()])
      .expect(200);

    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'mcp.server.viewed' }));

    const updateResponse = await request(createApp())
      .patch(`/api/v1/mcp/servers/${mcpLocalDemoServerId}`)
      .set('Cookie', [sessionCookie()])
      .send({ description: 'attempted mutation' })
      .expect(409);

    expect(updateResponse.body.code).toBe('MCP_LOCAL_DEMO_READ_ONLY');
    expect(mocks.mcpRepository.updateServer).not.toHaveBeenCalled();
  });

  it('lists MCP bindings for the Hub catalog', async () => {
    const response = await request(createApp())
      .get('/api/v1/mcp/bindings')
      .set('Cookie', [sessionCookie()])
      .expect(200);

    expect(response.body.data).toHaveLength(1);
    expect(response.body.data[0]).toMatchObject({
      assistantId,
      mcpServerId,
      mcpToolId,
      mode: 'sandbox_only',
      isEnabled: true,
    });
  });

  it('rejects tool-call creation for the precheck-only local demo catalog', async () => {
    mocks.mcpRepository.findToolForExecution.mockResolvedValueOnce(lowRiskMcpToolFixture({
      metadata: {
        phase: '18D',
        localDemo: true,
        readOnly: true,
        sandboxOnly: true,
        remoteExecution: false,
        externalNetworkAllowed: false,
        writeToolsAllowed: false,
        executionMode: 'precheck_only',
      },
    }));

    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/mcp/tool-calls`)
      .set('Cookie', [sessionCookie()])
      .send({ mcpToolId, mode: 'sandbox', input: { query: 'demo local' } })
      .expect(409);

    expect(response.body.code).toBe('MCP_LOCAL_DEMO_PRECHECK_ONLY');
    expect(mocks.mcpRepository.createMcpToolCallWithEvents).not.toHaveBeenCalled();
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'mcp.precheck.blocked' }));
  });

  it('creates assistant MCP binding but blocks false approval override for high risk tools', async () => {
    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/mcp-bindings`)
      .set('Cookie', [sessionCookie()])
      .send({ mcpServerId, mcpToolId, mode: 'sandbox_only' })
      .expect(201);

    expect(response.body.data.mcpToolId).toBe(mcpToolId);
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'mcp_binding_created' }));

    const blockedResponse = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/mcp-bindings`)
      .set('Cookie', [sessionCookie()])
      .send({ mcpServerId, mcpToolId, requiresApprovalOverride: false })
      .expect(422);

    expect(blockedResponse.body.code).toBe('MCP_APPROVAL_REQUIRED');
  });

  it('creates a closed binding for a governed remote materialized tool without creating tool calls', async () => {
    mocks.mcpRepository.findTool.mockResolvedValueOnce(
      governedRemoteMcpToolFixture(),
    );
    mocks.mcpRepository.createBinding.mockResolvedValueOnce(
      governedRemoteMcpBindingFixture(),
    );

    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/mcp-bindings`)
      .set('Cookie', [sessionCookie()])
      .send({
        mcpServerId,
        mcpToolId,
        isEnabled: false,
        mode: 'disabled',
        requiresApprovalOverride: true,
      })
      .expect(201);

    expect(response.body.data).toMatchObject({
      mcpToolId,
      isEnabled: false,
      mode: 'disabled',
      requiresApprovalOverride: true,
    });

    expect(mocks.mcpRepository.createBinding).toHaveBeenCalledWith(
      expect.objectContaining({
        assistantId,
        mcpServerId,
        mcpToolId,
        isEnabled: false,
        mode: 'disabled',
        requiresApprovalOverride: true,
      }),
    );

    expect(
      mocks.mcpRepository.createMcpToolCallWithEvents,
    ).not.toHaveBeenCalled();
  });

  it('rejects attempts to open a governed remote materialized binding during creation', async () => {
    mocks.mcpRepository.findTool.mockResolvedValue(
      governedRemoteMcpToolFixture(),
    );

    const invalidPayloads = [
      {
        mcpServerId,
        mcpToolId,
        isEnabled: true,
        mode: 'disabled',
        requiresApprovalOverride: true,
      },
      {
        mcpServerId,
        mcpToolId,
        isEnabled: false,
        mode: 'sandbox_only',
        requiresApprovalOverride: true,
      },
      {
        mcpServerId,
        mcpToolId,
        isEnabled: false,
        mode: 'disabled',
        requiresApprovalOverride: false,
      },
    ];

    for (const payload of invalidPayloads) {
      const response = await request(createApp())
        .post(`/api/v1/assistants/${assistantId}/mcp-bindings`)
        .set('Cookie', [sessionCookie()])
        .send(payload)
        .expect(422);

      expect(response.body.code).toBe(
        'MCP_REMOTE_BINDING_GOVERNANCE_REQUIRED',
      );
    }

    expect(mocks.mcpRepository.createBinding).not.toHaveBeenCalled();
  });

  it('keeps an ordinary disabled MCP tool non-bindable', async () => {
    mocks.mcpRepository.findTool.mockResolvedValueOnce(
      mcpToolFixture({
        isEnabled: false,
        remoteCatalogEntry: null,
      }),
    );

    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/mcp-bindings`)
      .set('Cookie', [sessionCookie()])
      .send({
        mcpServerId,
        mcpToolId,
        isEnabled: false,
        mode: 'disabled',
        requiresApprovalOverride: true,
      })
      .expect(409);

    expect(response.body.code).toBe('MCP_TOOL_NOT_BINDABLE');
    expect(mocks.mcpRepository.createBinding).not.toHaveBeenCalled();
  });

  it('does not treat a partially open remote catalog entry as a governed bindable tool', async () => {
    mocks.mcpRepository.findTool.mockResolvedValueOnce(
      governedRemoteMcpToolFixture({
        remoteCatalogEntry: governedRemoteCatalogEntryFixture({
          allowRuntimeExecution: true,
        }),
      }),
    );

    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/mcp-bindings`)
      .set('Cookie', [sessionCookie()])
      .send({
        mcpServerId,
        mcpToolId,
        isEnabled: false,
        mode: 'disabled',
        requiresApprovalOverride: true,
      })
      .expect(409);

    expect(response.body.code).toBe('MCP_TOOL_NOT_BINDABLE');
    expect(mocks.mcpRepository.createBinding).not.toHaveBeenCalled();
  });

  it('requires an explicit tool for remote MCP bindings', async () => {
    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/mcp-bindings`)
      .set('Cookie', [sessionCookie()])
      .send({
        mcpServerId,
        isEnabled: false,
        mode: 'disabled',
        requiresApprovalOverride: true,
      })
      .expect(422);

    expect(response.body.code).toBe('MCP_REMOTE_BINDING_TOOL_REQUIRED');
    expect(mocks.mcpRepository.findTool).not.toHaveBeenCalled();
    expect(mocks.mcpRepository.createBinding).not.toHaveBeenCalled();
  });

  it('rejects PATCH attempts that open a governed remote materialized binding', async () => {
    mocks.mcpRepository.listBindings.mockResolvedValue([
      governedRemoteMcpBindingFixture(),
    ]);

    const invalidUpdates = [
      { isEnabled: true },
      { mode: 'sandbox_only' },
      { requiresApprovalOverride: false },
    ];

    for (const payload of invalidUpdates) {
      const response = await request(createApp())
        .patch(
          `/api/v1/assistants/${assistantId}/mcp-bindings/${mcpBindingId}`,
        )
        .set('Cookie', [sessionCookie()])
        .send(payload)
        .expect(422);

      expect(response.body.code).toBe(
        'MCP_REMOTE_BINDING_GOVERNANCE_REQUIRED',
      );
    }

    expect(mocks.mcpRepository.updateBinding).not.toHaveBeenCalled();
  });

  it('returns tool eligibility assessment with scoped read and no mutations', async () => {
    mocks.mcpRepository.findToolForEligibility.mockResolvedValueOnce(governedRemoteMcpToolFixture());
    mocks.assessCorporateReadonlyToolEligibility.mockReturnValueOnce({ status: 'candidate', executionAuthorized: false });
    const response = await request(createApp())
      .get(`/api/v1/mcp/tools/${mcpToolId}/governance-assessment`)
      .set('Cookie', [sessionCookie()]).expect(200);
    expect(response.body.data).toEqual({ toolId: mcpToolId, serverId: mcpServerId, expectedRevision: 'a'.repeat(64), status: 'candidate', executionAuthorized: false });
    expect(mocks.mcpRepository.findToolForEligibility).toHaveBeenCalledWith(mcpToolId, tenantId, [workspaceId]);
    expect(mocks.mcpRepository.updateTool).not.toHaveBeenCalled();
    expect(mocks.mcpRepository.createMcpToolCallWithEvents).not.toHaveBeenCalled();
  });

  it('grants tool eligibility only through the administrative operation', async () => {
    mocks.mcpRepository.findToolForEligibility.mockResolvedValueOnce(governedRemoteMcpToolFixture());
    mocks.mcpRepository.grantToolEligibility.mockResolvedValueOnce({ status: 'granted',
      tool: governedRemoteMcpToolFixture({ isEnabled: true,
        policies: [{ ...mcpPolicyFixture(mcpToolId), allowRuntimeExecution: true, sandboxOnly: false, blockedByDefault: false }] }) });
    const reason = 'Administrative eligibility decision';
    const response = await request(createApp()).post(`/api/v1/mcp/tools/${mcpToolId}/governance-eligibility`)
      .set('Cookie', [sessionCookie()]).send({ expectedRevision: 'a'.repeat(64), confirmEligibility: true, reason }).expect(200);
    expect(response.body.data).toMatchObject({ tool: { isEnabled: true, requiresApproval: true,
      policy: { allowRuntimeExecution: true, sandboxOnly: false, blockedByDefault: false, requiresApproval: true } },
      requiresExecutionApproval: true, executionAuthorized: false });
    expect(mocks.mcpRepository.grantToolEligibility).toHaveBeenCalledWith(expect.objectContaining({
      toolId: mcpToolId, tenantId, workspaceIds: [workspaceId], actorUserId: userId,
      expectedRevision: 'a'.repeat(64), reasonHash: expect.stringMatching(/^[a-f0-9]{64}$/), reasonLength: reason.length,
    }));
    expect(JSON.stringify(mocks.mcpRepository.grantToolEligibility.mock.calls)).not.toContain(reason);
    expect(mocks.mcpRepository.updateTool).not.toHaveBeenCalled();
    expect(mocks.mcpRepository.updateBinding).not.toHaveBeenCalled();
    expect(mocks.mcpRepository.createMcpToolCallWithEvents).not.toHaveBeenCalled();
  });

  it.each(['mcp.tools.manage', 'mcp.policies.manage'])('requires both tool and policy permissions: %j', async (permissions) => {
    await request(createApp()).post(`/api/v1/mcp/tools/${mcpToolId}/governance-eligibility`)
      .set('Cookie', [sessionCookie({ ...testUser, permissions: [permissions] })])
      .send({ expectedRevision: 'a'.repeat(64), confirmEligibility: true, reason: 'Administrative eligibility decision' }).expect(403);
    expect(mocks.mcpRepository.grantToolEligibility).not.toHaveBeenCalled();
  });

  it('requires explicit confirmation for tool eligibility', async () => {
    await request(createApp()).post(`/api/v1/mcp/tools/${mcpToolId}/governance-eligibility`)
      .set('Cookie', [sessionCookie()]).send({ expectedRevision: 'a'.repeat(64), reason: 'Administrative eligibility decision' }).expect(422);
    expect(mocks.mcpRepository.grantToolEligibility).not.toHaveBeenCalled();
  });

  it('rejects a stale eligibility revision before mutation', async () => {
    mocks.mcpRepository.findToolForEligibility.mockResolvedValueOnce(governedRemoteMcpToolFixture());
    const response = await request(createApp()).post(`/api/v1/mcp/tools/${mcpToolId}/governance-eligibility`)
      .set('Cookie', [sessionCookie()]).send({ expectedRevision: 'b'.repeat(64), confirmEligibility: true, reason: 'Administrative eligibility decision' }).expect(409);
    expect(response.body.code).toBe('MCP_TOOL_ELIGIBILITY_CONFLICT');
    expect(mocks.mcpRepository.grantToolEligibility).not.toHaveBeenCalled();
  });

  it.each([
    ['blocked', 'MCP_TOOL_ELIGIBILITY_BLOCKED'],
    ['conflict', 'MCP_TOOL_ELIGIBILITY_CONFLICT'],
  ])('fails closed when the eligibility transaction returns %s', async (status, code) => {
    mocks.mcpRepository.findToolForEligibility.mockResolvedValueOnce(governedRemoteMcpToolFixture());
    mocks.mcpRepository.grantToolEligibility.mockResolvedValueOnce({ status });
    const response = await request(createApp()).post(`/api/v1/mcp/tools/${mcpToolId}/governance-eligibility`)
      .set('Cookie', [sessionCookie()]).send({ expectedRevision: 'a'.repeat(64), confirmEligibility: true, reason: 'Administrative eligibility decision' }).expect(409);
    expect(response.body.code).toBe(code);
    expect(mocks.mcpRepository.createMcpToolCallWithEvents).not.toHaveBeenCalled();
  });

  it('does not grant eligibility to an out-of-scope tool', async () => {
    mocks.mcpRepository.findToolForEligibility.mockResolvedValueOnce(null);
    await request(createApp()).post(`/api/v1/mcp/tools/${mcpToolId}/governance-eligibility`)
      .set('Cookie', [sessionCookie()]).send({ expectedRevision: 'a'.repeat(64), confirmEligibility: true, reason: 'Administrative eligibility decision' }).expect(404);
    expect(mocks.mcpRepository.grantToolEligibility).not.toHaveBeenCalled();
  });

  it.each([
    ['tools', mcpToolId, 'tool'], ['servers', mcpServerId, 'server'],
  ])('revokes %s through the administrative endpoint', async (resource, id, target) => {
    if (target === 'tool') mocks.mcpRepository.findTool.mockResolvedValueOnce(governedRemoteMcpToolFixture());
    mocks.mcpRepository.revokeRemoteGovernance.mockResolvedValueOnce({ status: 'revoked', executionAuthorized: false });
    const reason = 'Administrative revocation decision';
    const response = await request(createApp()).post(`/api/v1/mcp/${resource}/${id}/governance-revocation`)
      .set('Cookie', [sessionCookie()]).send({ confirmRevocation: true, reason }).expect(200);
    expect(response.body.data).toMatchObject({ status: 'revoked', executionAuthorized: false });
    expect(mocks.mcpRepository.revokeRemoteGovernance).toHaveBeenCalledWith(expect.objectContaining({
      target, id, tenantId, workspaceIds: [workspaceId], actorUserId: userId,
      reasonHash: expect.stringMatching(/^[a-f0-9]{64}$/),
    }));
    expect(JSON.stringify(mocks.mcpRepository.revokeRemoteGovernance.mock.calls)).not.toContain(reason);
  });

  it('blocks revocation without policy authority', async () => {
    await request(createApp()).post(`/api/v1/mcp/tools/${mcpToolId}/governance-revocation`)
      .set('Cookie', [sessionCookie({ ...testUser, permissions: ['mcp.tools.manage'] })])
      .send({ confirmRevocation: true, reason: 'Administrative revocation' }).expect(403);
    expect(mocks.mcpRepository.revokeRemoteGovernance).not.toHaveBeenCalled();
  });

  it('requires explicit revocation confirmation', async () => {
    await request(createApp()).post(`/api/v1/mcp/servers/${mcpServerId}/governance-revocation`)
      .set('Cookie', [sessionCookie()]).send({ reason: 'Administrative revocation' }).expect(422);
    expect(mocks.mcpRepository.revokeRemoteGovernance).not.toHaveBeenCalled();
  });

  it('rejects ordinary changes to a materialized contract', async () => {
    mocks.mcpRepository.findTool.mockResolvedValueOnce(governedRemoteMcpToolFixture({ isEnabled: true }));
    const response = await request(createApp()).patch(`/api/v1/mcp/tools/${mcpToolId}`)
      .set('Cookie', [sessionCookie()]).send({ requiresApproval: false }).expect(409);
    expect(response.body.code).toBe('MCP_MATERIALIZED_TOOL_GOVERNANCE_REQUIRED');
    expect(mocks.mcpRepository.updateTool).not.toHaveBeenCalled();
  });

  it('rejects ordinary classification downgrade without transactional revocation', async () => {
    mocks.mcpRepository.findServer.mockResolvedValueOnce(mcpServerFixture({ trustLevel: 'trusted', riskLevel: 'low' }));
    const response = await request(createApp()).patch(`/api/v1/mcp/servers/${mcpServerId}`)
      .set('Cookie', [sessionCookie()]).send({ trustLevel: 'restricted', riskLevel: 'medium' }).expect(409);
    expect(response.body.code).toBe('MCP_GOVERNANCE_RECLASSIFICATION_REQUIRED');
    expect(mocks.mcpRepository.updateServer).not.toHaveBeenCalled();
  });

  it('blocks tool eligibility assessment without policy authority', async () => {
    await request(createApp()).get(`/api/v1/mcp/tools/${mcpToolId}/governance-assessment`)
      .set('Cookie', [sessionCookie({ ...testUser, permissions: ['mcp.tools.read'] })]).expect(403);
    expect(mocks.mcpRepository.findToolForEligibility).not.toHaveBeenCalled();
  });

  it('does not disclose an out-of-scope tool during eligibility assessment', async () => {
    mocks.mcpRepository.findToolForEligibility.mockResolvedValueOnce(null);
    await request(createApp()).get(`/api/v1/mcp/tools/${mcpToolId}/governance-assessment`)
      .set('Cookie', [sessionCookie()]).expect(404);
    expect(mocks.assessCorporateReadonlyToolEligibility).not.toHaveBeenCalled();
  });

  it('keeps eligible materialized tools restricted to closed bindings on creation', async () => {
    mocks.mcpRepository.findTool.mockResolvedValueOnce(governedRemoteMcpToolFixture({
      isEnabled: true,
      policies: [{ ...mcpPolicyFixture(mcpToolId), allowRuntimeExecution: true, sandboxOnly: false, blockedByDefault: false }],
    }));
    const response = await request(createApp()).post(`/api/v1/assistants/${assistantId}/mcp-bindings`)
      .set('Cookie', [sessionCookie()]).send({ mcpServerId, mcpToolId, isEnabled: true,
        mode: 'enabled_placeholder', requiresApprovalOverride: true }).expect(422);
    expect(response.body.code).toBe('MCP_REMOTE_BINDING_GOVERNANCE_REQUIRED');
    expect(mocks.mcpRepository.createBinding).not.toHaveBeenCalled();
  });

  it('blocks ordinary binding promotion even after a materialized tool becomes eligible', async () => {
    mocks.mcpRepository.listBindings.mockResolvedValueOnce([governedRemoteMcpBindingFixture({
      tool: governedRemoteMcpToolFixture({ isEnabled: true,
        policies: [{ ...mcpPolicyFixture(mcpToolId), allowRuntimeExecution: true, sandboxOnly: false, blockedByDefault: false }] }),
    })]);
    const response = await request(createApp()).patch(`/api/v1/assistants/${assistantId}/mcp-bindings/${mcpBindingId}`)
      .set('Cookie', [sessionCookie()]).send({ isEnabled: true, mode: 'enabled_placeholder' }).expect(422);
    expect(response.body.code).toBe('MCP_REMOTE_BINDING_GOVERNANCE_REQUIRED');
    expect(mocks.mcpRepository.updateBinding).not.toHaveBeenCalled();
  });

  it('accepts a closed binding for an eligible materialized tool', async () => {
    mocks.mcpRepository.findTool.mockResolvedValueOnce(governedRemoteMcpToolFixture({
      isEnabled: true,
      policies: [{ ...mcpPolicyFixture(mcpToolId), allowRuntimeExecution: true, sandboxOnly: false, blockedByDefault: false }],
    }));
    mocks.mcpRepository.createBinding.mockResolvedValueOnce(governedRemoteMcpBindingFixture());
    await request(createApp()).post(`/api/v1/assistants/${assistantId}/mcp-bindings`)
      .set('Cookie', [sessionCookie()]).send({ mcpServerId, mcpToolId, isEnabled: false,
        mode: 'disabled', requiresApprovalOverride: true }).expect(201);
    expect(mocks.mcpRepository.createBinding).toHaveBeenCalledWith(expect.objectContaining({
      isEnabled: false, mode: 'disabled', requiresApprovalOverride: true }));
  });

  it('keeps governed remote materialized tool blocked in MCP precheck with zero tool calls', async () => {
    mocks.mcpRepository.findToolForExecution.mockResolvedValueOnce(
      governedRemoteMcpToolFixture(),
    );
    mocks.mcpRepository.listMatchingBindings.mockResolvedValueOnce([
      governedRemoteMcpBindingFixture(),
    ]);

    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/mcp/precheck`)
      .set('Cookie', [sessionCookie()])
      .send({
        mcpToolId,
        mode: 'sandbox',
        input: { query: 'status corporativo' },
      })
      .expect(200);

    expect(response.body.data.canExecute).toBe(false);
    expect(response.body.data.status).toBe('blocked');
    expect(response.body.data.reasons).toEqual(
      expect.arrayContaining([
        'tool_disabled',
        'binding_disabled',
      ]),
    );

    expect(
      mocks.mcpRepository.createMcpToolCallWithEvents,
    ).not.toHaveBeenCalled();
  });

  it('ignores server-wide bindings when prechecking remote MCP tools', async () => {
    mocks.mcpRepository.findToolForExecution.mockResolvedValueOnce(
      mcpToolFixture({
        riskLevel: 'low',
        requiresApproval: false,
        isEnabled: true,
        server: mcpServerFixture({
          serverType: 'remote',
          status: 'active',
        }),
      }),
    );

    mocks.mcpRepository.listMatchingBindings.mockResolvedValueOnce([
      {
        ...mcpBindingFixture(),
        mcpToolId: null,
        isEnabled: true,
        mode: 'sandbox_only',
      },
    ]);

    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/mcp/precheck`)
      .set('Cookie', [sessionCookie()])
      .send({
        mcpToolId,
        mode: 'sandbox',
        input: { query: 'remote wildcard must not authorize' },
      })
      .expect(200);

    expect(response.body.data.canExecute).toBe(false);
    expect(response.body.data.status).toBe('blocked');
    expect(response.body.data.reasons).toContain(
      'remote_tool_requires_explicit_binding',
    );

    expect(
      mocks.mcpRepository.createMcpToolCallWithEvents,
    ).not.toHaveBeenCalled();
  });

  it('prechecks MCP sandbox execution as allowed for bound low risk tools', async () => {
    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/mcp/precheck`)
      .set('Cookie', [sessionCookie()])
      .send({ mcpToolId, mode: 'sandbox', input: { query: 'teste' } })
      .expect(200);

    expect(response.body.data.canExecute).toBe(true);
    expect(response.body.data.status).toBe('allowed');
    expect(response.body.data.policy.riskLevel).toBe('low');
    expect(response.body.data.policy.requiresApproval).toBe(false);
    expect(mocks.mcpRepository.listMatchingBindings).toHaveBeenCalledWith(assistantId, mcpServerId, mcpToolId, tenantId, [workspaceId]);
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'mcp_execution_precheck_allowed' }));
  });

  it('executes deterministic MCP sandbox tool calls and exposes history detail and events', async () => {
    const callResponse = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/mcp/tool-calls`)
      .set('Cookie', [sessionCookie()])
      .send({ mcpToolId, mode: 'sandbox', input: { query: 'teste' }, agentRunId })
      .expect(201);

    const historyResponse = await request(createApp())
      .get(`/api/v1/assistants/${assistantId}/mcp/tool-calls`)
      .set('Cookie', [sessionCookie()])
      .expect(200);

    const detailResponse = await request(createApp())
      .get(`/api/v1/mcp/tool-calls/${mcpToolCallId}`)
      .set('Cookie', [sessionCookie()])
      .expect(200);

    const eventsResponse = await request(createApp())
      .get(`/api/v1/mcp/tool-calls/${mcpToolCallId}/events`)
      .set('Cookie', [sessionCookie()])
      .expect(200);

    expect(callResponse.body.data.status).toBe('completed');
    expect(callResponse.body.data.mode).toBe('sandbox');
    expect(callResponse.body.data.outputPreview).toContain('No external MCP server was called');
    expect(callResponse.body.data.inputPreview).toContain('teste');
    expect(callResponse.body.data.events.map((event: { type: string }) => event.type)).toEqual([
      'precheck_started',
      'precheck_passed',
      'execution_started',
      'execution_completed',
    ]);
    expect(historyResponse.body.pagination.total).toBe(1);
    expect(detailResponse.body.data.id).toBe(mcpToolCallId);
    expect(eventsResponse.body.data[0].type).toBe('execution_completed');
    expect(mocks.mcpRepository.createMcpToolCallWithEvents).toHaveBeenCalledWith(expect.objectContaining({
      status: 'completed',
      agentRunId,
      inputPreview: expect.stringContaining('teste'),
      policySnapshot: expect.objectContaining({ status: 'allowed' }),
    }));
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'mcp_tool_call_completed' }));
  });

  it('persists blocked MCP sandbox tool calls without assistant binding', async () => {
    mocks.mcpRepository.listMatchingBindings.mockResolvedValueOnce([]);

    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/mcp/tool-calls`)
      .set('Cookie', [sessionCookie()])
      .send({ mcpToolId, mode: 'sandbox', input: { query: 'teste' } })
      .expect(201);

    expect(response.body.data.status).toBe('blocked');
    expect(response.body.data.reasons).toContain('tool_not_bound_to_assistant');
    expect(mocks.mcpRepository.createMcpToolCallWithEvents).toHaveBeenCalledWith(expect.objectContaining({
      status: 'blocked',
      assistantMcpBindingId: null,
      errorCode: 'tool_not_bound_to_assistant',
    }));
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'mcp_tool_call_blocked' }));
  });

  it('returns approval_required for high risk MCP sandbox tool calls', async () => {
    mocks.mcpRepository.findToolForExecution.mockResolvedValueOnce(mcpToolFixture());
    mocks.mcpRepository.listMatchingBindings.mockResolvedValueOnce([mcpBindingFixture()]);

    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/mcp/tool-calls`)
      .set('Cookie', [sessionCookie()])
      .send({ mcpToolId, mode: 'sandbox', input: { query: 'teste' } })
      .expect(201);

    expect(response.body.data.status).toBe('approval_required');
    expect(response.body.data.reasons).toContain('tool_requires_approval');
    expect(mocks.mcpRepository.createMcpToolCallWithEvents).toHaveBeenCalledWith(expect.objectContaining({
      status: 'approval_required',
      errorCode: 'tool_requires_approval',
      riskLevelSnapshot: 'high',
      approvalRequiredSnapshot: true,
    }));
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'mcp_tool_call_approval_required' }));
  });

  it('blocks disabled MCP tools during sandbox execution', async () => {
    mocks.mcpRepository.findToolForExecution.mockResolvedValueOnce(lowRiskMcpToolFixture({ isEnabled: false }));
    mocks.mcpRepository.listMatchingBindings.mockResolvedValueOnce([lowRiskMcpBindingFixture()]);

    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/mcp/tool-calls`)
      .set('Cookie', [sessionCookie()])
      .send({ mcpToolId, mode: 'sandbox', input: { query: 'teste' } })
      .expect(201);

    expect(response.body.data.status).toBe('blocked');
    expect(response.body.data.reasons).toContain('tool_disabled');
    expect(mocks.mcpRepository.createMcpToolCallWithEvents).toHaveBeenCalledWith(expect.objectContaining({
      status: 'blocked',
      errorCode: 'tool_disabled',
    }));
  });

  it('returns structured MCP execution errors for missing records and invalid payloads', async () => {
    mocks.mcpRepository.findMcpToolCall.mockResolvedValueOnce(null);
    const notFoundResponse = await request(createApp())
      .get(`/api/v1/mcp/tool-calls/${mcpToolCallId}`)
      .set('Cookie', [sessionCookie()])
      .expect(404);

    const invalidResponse = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/mcp/tool-calls`)
      .set('Cookie', [sessionCookie()])
      .send({ mcpToolId: 'not-a-uuid', input: { query: 'teste' } })
      .expect(422);

    expect(notFoundResponse.body.code).toBe('MCP_TOOL_CALL_NOT_FOUND');
    expect(invalidResponse.body.code).toBe('VALIDATION_ERROR');
  });

  it('returns structured errors for missing permissions, missing records and invalid payloads', async () => {
    await request(createApp())
      .post('/api/v1/knowledge-bases')
      .set('Cookie', [sessionCookie({ ...testUser, permissions: ['knowledge.read'] })])
      .send({ name: 'Blocked Knowledge' })
      .expect(403);

    mocks.knowledgeRepository.findKnowledgeBaseById.mockResolvedValueOnce(null);
    const notFoundResponse = await request(createApp())
      .get(`/api/v1/knowledge-bases/${knowledgeBaseId}`)
      .set('Cookie', [sessionCookie()])
      .expect(404);

    const invalidResponse = await request(createApp())
      .post('/api/v1/mcp/servers')
      .set('Cookie', [sessionCookie()])
      .send({ name: '' })
      .expect(422);

    expect(notFoundResponse.body.code).toBe('KNOWLEDGE_BASE_NOT_FOUND');
    expect(invalidResponse.body.code).toBe('VALIDATION_ERROR');
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'permission_denied' }));
  });
});
