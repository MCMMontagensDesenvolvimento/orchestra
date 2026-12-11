import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app/app';
import { env } from '../../src/config/env';
import { llmService } from '../../src/modules/llm/llm.service';
import {
  assistantRuntimeSpecVersionV1,
  runtimeExecuteRequestV1Schema,
  runtimeExecuteResponseSpecVersionV1,
  runtimeService,
} from '../../src/modules/runtime';
import { signSession } from '../../src/shared/security/session';
import type { AuthenticatedUser } from '../../src/shared/types/auth';

const mocks = vi.hoisted(() => {
  const agentRunsRepository = {
    findAssistantForRun: vi.fn(),
    getExecutionPolicy: vi.fn(),
    countPendingApprovals: vi.fn(),
    getRuntimeContextSummary: vi.fn(),
    createRun: vi.fn(),
    finalizeRun: vi.fn(),
    appendEvents: vi.fn(),
    updateRun: vi.fn(),
    findToolGatewayRun: vi.fn(),
    listByAssistant: vi.fn(),
    list: vi.fn(),
    findById: vi.fn(),
    listEvents: vi.fn(),
  };

  return {
    agentRunsRepository,
    knowledgeService: {
      queryRag: vi.fn(),
      linkRagQueryToAgentRun: vi.fn(),
    },
    recordAuditEvent: vi.fn().mockResolvedValue(undefined),
    recordAiUsageEvent: vi.fn().mockResolvedValue(undefined),
    evaluateAiUsageLimits: vi.fn(),
    mcpExecutionApprovalService: {
      claimForAgentRun: vi.fn(),
    },
  };
});

vi.mock('../../src/modules/agent-runs/agent-runs.repository', () => ({
  agentRunsRepository: mocks.agentRunsRepository,
}));

vi.mock('../../src/modules/knowledge/knowledge.service', () => ({
  knowledgeService: mocks.knowledgeService,
}));

vi.mock('../../src/modules/audit/audit.service', () => ({
  recordAuditEvent: mocks.recordAuditEvent,
}));

vi.mock('../../src/modules/ai-observability/ai-observability.service', () => ({
  recordAiUsageEvent: mocks.recordAiUsageEvent,
}));

vi.mock('../../src/modules/ai-observability/ai-usage-limits.service', () => ({
  evaluateAiUsageLimits: mocks.evaluateAiUsageLimits,
}));

vi.mock('../../src/modules/mcp/mcp-execution-approval.service', () => ({
  mcpExecutionApprovalService: mocks.mcpExecutionApprovalService,
}));

const workspaceId = '00000000-0000-0000-0000-000000000020';
const tenantId = '00000000-0000-0000-0000-000000000010';
const userId = '00000000-0000-0000-0000-000000000001';
const assistantId = '00000000-0000-0000-0000-000000000101';
const versionId = '00000000-0000-0000-0000-000000000201';
const publicationId = '00000000-0000-0000-0000-000000000301';
const runId = '00000000-0000-0000-0000-000000000401';
const executionApprovalId = '00000000-0000-0000-0000-000000000402';

const originalRuntimeEnv = {
  RUNTIME_PROVIDER: env.RUNTIME_PROVIDER,
  RUNTIME_ADAPTER_ENABLED: env.RUNTIME_ADAPTER_ENABLED,
  AGNO_RUNTIME_HTTP_ENABLED: env.AGNO_RUNTIME_HTTP_ENABLED,
  AGNO_RUNTIME_HTTP_BASE_URL: env.AGNO_RUNTIME_HTTP_BASE_URL,
  AGNO_RUNTIME_HTTP_SECURITY_KEY: env.AGNO_RUNTIME_HTTP_SECURITY_KEY,
  AGNO_RUNTIME_HTTP_REQUIRE_SECURITY_KEY: env.AGNO_RUNTIME_HTTP_REQUIRE_SECURITY_KEY,
  AGNO_RUNTIME_HTTP_RAG_CONTEXT_ENABLED: env.AGNO_RUNTIME_HTTP_RAG_CONTEXT_ENABLED,
  AGNO_RUNTIME_HTTP_MAX_RAG_SOURCES: env.AGNO_RUNTIME_HTTP_MAX_RAG_SOURCES,
  AGNO_RUNTIME_HTTP_MAX_RAG_EXCERPT_CHARS: env.AGNO_RUNTIME_HTTP_MAX_RAG_EXCERPT_CHARS,
  AGNO_RUNTIME_HTTP_MAX_RAG_CONTEXT_CHARS: env.AGNO_RUNTIME_HTTP_MAX_RAG_CONTEXT_CHARS,
  AGNO_RUNTIME_HTTP_TOOLS_ENABLED: env.AGNO_RUNTIME_HTTP_TOOLS_ENABLED,
  AGNO_RUNTIME_HTTP_MAX_TOOL_DESCRIPTORS: env.AGNO_RUNTIME_HTTP_MAX_TOOL_DESCRIPTORS,
  AGNO_RUNTIME_HTTP_MAX_TOOL_CALLS: env.AGNO_RUNTIME_HTTP_MAX_TOOL_CALLS,
  AGNO_RUNTIME_HTTP_MAX_TOOL_SCHEMA_CHARS: env.AGNO_RUNTIME_HTTP_MAX_TOOL_SCHEMA_CHARS,
  AGNO_RUNTIME_HTTP_TOOL_GATEWAY_ENABLED: env.AGNO_RUNTIME_HTTP_TOOL_GATEWAY_ENABLED,
  AGNO_RUNTIME_HTTP_TOOL_GATEWAY_MAX_PAYLOAD_BYTES: env.AGNO_RUNTIME_HTTP_TOOL_GATEWAY_MAX_PAYLOAD_BYTES,
};

function configureRuntime(overrides: Partial<typeof originalRuntimeEnv> = {}) {
  Object.assign(env, {
    ...originalRuntimeEnv,
    RUNTIME_PROVIDER: 'local',
    RUNTIME_ADAPTER_ENABLED: true,
    AGNO_RUNTIME_HTTP_ENABLED: false,
    AGNO_RUNTIME_HTTP_BASE_URL: undefined,
    AGNO_RUNTIME_HTTP_SECURITY_KEY: undefined,
    AGNO_RUNTIME_HTTP_REQUIRE_SECURITY_KEY: false,
    AGNO_RUNTIME_HTTP_RAG_CONTEXT_ENABLED: false,
    AGNO_RUNTIME_HTTP_MAX_RAG_SOURCES: 5,
    AGNO_RUNTIME_HTTP_MAX_RAG_EXCERPT_CHARS: 1200,
    AGNO_RUNTIME_HTTP_MAX_RAG_CONTEXT_CHARS: 6000,
    AGNO_RUNTIME_HTTP_TOOLS_ENABLED: false,
    AGNO_RUNTIME_HTTP_MAX_TOOL_DESCRIPTORS: 8,
    AGNO_RUNTIME_HTTP_MAX_TOOL_CALLS: 0,
    AGNO_RUNTIME_HTTP_MAX_TOOL_SCHEMA_CHARS: 6000,
    AGNO_RUNTIME_HTTP_TOOL_GATEWAY_ENABLED: false,
    AGNO_RUNTIME_HTTP_TOOL_GATEWAY_MAX_PAYLOAD_BYTES: 32768,
    ...overrides,
  });
}

const agentRunPermissions = [
  'assistants.read',
  'agent_runs.read',
  'agent_runs.create',
  'agent_runs.cancel',
  'agent_runs.audit',
  'execution.precheck',
  'execution.run_sandbox',
  'execution.run_published',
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
  permissions: agentRunPermissions,
};

function sessionCookie(user: AuthenticatedUser = testUser) {
  const token = signSession({ sub: user.id, user });
  return `${env.COOKIE_NAME}=${token}`;
}

function assistantFixture(status = 'draft') {
  return {
    id: assistantId,
    tenantId,
    workspaceId,
    name: 'Runtime Governed Assistant',
    description: 'Assistant under runtime governance tests.',
    status,
    createdById: userId,
    createdAt: new Date('2026-06-11T10:00:00.000Z'),
    updatedAt: new Date('2026-06-11T10:00:00.000Z'),
    deletedAt: null,
    versions: [versionFixture(status === 'published' ? 'published' : 'draft')],
    publications: status === 'published' ? [publicationFixture()] : [],
    executionPolicy: null,
  };
}

function versionFixture(status = 'draft') {
  return {
    id: versionId,
    assistantId,
    version: '0.3.0',
    status,
    displayName: 'Runtime governed version',
    description: null,
    instructions: 'Controlled test instructions.',
    modelProvider: 'none',
    modelName: 'not-configured',
    temperature: { toNumber: () => 0.2, toString: () => '0.2' },
    configuration: null,
    createdById: userId,
    createdAt: new Date('2026-06-11T10:00:00.000Z'),
    publishedAt: status === 'published' ? new Date('2026-06-11T10:10:00.000Z') : null,
    archivedAt: null,
  };
}

function publicationFixture() {
  return {
    id: publicationId,
    tenantId,
    workspaceId,
    assistantId,
    assistantVersionId: versionId,
    status: 'active',
    publishedById: userId,
    publishedAt: new Date('2026-06-11T10:10:00.000Z'),
    unpublishedById: null,
    unpublishedAt: null,
    rollbackFromPublicationId: null,
    rollbackReason: null,
    createdAt: new Date('2026-06-11T10:10:00.000Z'),
    updatedAt: new Date('2026-06-11T10:10:00.000Z'),
  };
}

function executionPolicyFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: '00000000-0000-0000-0000-000000000701',
    tenantId,
    workspaceId,
    assistantId,
    executionMode: 'sandbox',
    requiresApprovalToPublish: false,
    sandboxEnabled: true,
    sandboxRequiresAuth: true,
    sandboxAllowedForRoles: ['admin_platform'],
    sandboxBlocksExternalTools: true,
    sandboxBlocksRealProviders: true,
    sandboxLogsRequired: true,
    sandboxCostLimitPlaceholder: null,
    allowExternalLlmProviders: false,
    allowedLlmProviders: [],
    defaultLlmProvider: null,
    allowDraftTesting: true,
    allowPublishedExecution: true,
    isExecutionEnabled: true,
    updatedById: userId,
    createdAt: new Date('2026-06-11T10:40:00.000Z'),
    updatedAt: new Date('2026-06-11T10:40:00.000Z'),
    ...overrides,
  };
}

function usageLimitEvaluationFixture(input: {
  mode?: 'monitor_only' | 'enforce';
  exceeded?: boolean;
  applied?: boolean;
} = {}) {
  const mode = input.mode ?? 'monitor_only';
  const exceeded = input.exceeded ?? false;
  const applied = input.applied ?? true;
  const blocked = mode === 'enforce' && exceeded;
  return {
    allowed: !blocked,
    status: blocked ? 'blocked' : exceeded ? 'warn' : 'allowed',
    mode,
    decisions: applied ? [{
      policyId: '00000000-0000-0000-0000-00000000016a',
      scopeType: 'assistant',
      metric: 'run_count',
      period: 'day',
      mode,
      status: blocked ? 'blocked' : exceeded ? 'warn' : 'allowed',
      limitValue: 10n,
      warnThresholdValue: null,
      currentValue: exceeded ? 10n : 5n,
      projectedValue: 1n,
      remainingValue: exceeded ? 0n : 4n,
      wouldExceed: exceeded,
      wouldWarn: exceeded,
      reason: exceeded ? 'limit_exceeded' : 'within_limit',
      windowStart: new Date('2026-07-17T00:00:00.000Z'),
      windowEnd: new Date('2026-07-18T00:00:00.000Z'),
    }] : [],
  };
}

function eventFixture(type = 'run.completed', sequence = 1, status = 'completed') {
  return {
    id: `00000000-0000-0000-0000-00000000050${sequence}`,
    agentRunId: runId,
    tenantId,
    workspaceId,
    type,
    sequence,
    status,
    message: 'Event recorded.',
    metadata: { traceId: 'trace_test' },
    createdAt: new Date('2026-06-11T11:00:00.000Z'),
  };
}

function runFixture(overrides: Record<string, unknown> = {}) {
  const createdAt = new Date('2026-06-11T11:00:00.000Z');
  return {
    id: runId,
    tenantId,
    workspaceId,
    assistantId,
    assistantVersionId: versionId,
    assistantPublicationId: null,
    conversationId: null,
    requestedById: userId,
    status: 'completed',
    mode: 'sandbox',
    source: 'api',
    inputSummary: 'Execute a controlled test.',
    requestId: 'req_test',
    traceId: 'trace_test',
    startedAt: createdAt,
    completedAt: createdAt,
    failedAt: null,
    cancelledAt: null,
    blockedAt: null,
    errorCode: null,
    errorMessage: null,
    precheckSnapshot: { canExecute: true, mode: 'sandbox', reasons: [], requestId: 'req_test' },
    metadata: null,
    createdAt,
    updatedAt: createdAt,
    events: [eventFixture('run.completed', 1, 'completed')],
    ...overrides,
  };
}

function eventInputsToFixtures(events: Array<{ type: string; status?: string; message?: string; metadata?: unknown }>) {
  return events.map((event, index) => ({
    ...eventFixture(event.type, index + 1, event.status ?? 'queued'),
    message: event.message ?? null,
    metadata: event.metadata ?? null,
  }));
}

describe('agent run governance endpoints', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    configureRuntime();
    mocks.recordAuditEvent.mockResolvedValue(undefined);
    mocks.recordAiUsageEvent.mockResolvedValue(undefined);
    mocks.evaluateAiUsageLimits.mockResolvedValue(usageLimitEvaluationFixture({ applied: false }));
    mocks.mcpExecutionApprovalService.claimForAgentRun.mockResolvedValue(null);
    mocks.knowledgeService.queryRag.mockResolvedValue({
      queryId: '00000000-0000-0000-0000-000000000950',
      status: 'no_results',
      resultCount: 0,
      sources: [],
      retrievalMode: 'local_keyword',
    });
    mocks.knowledgeService.linkRagQueryToAgentRun.mockResolvedValue({
      id: '00000000-0000-0000-0000-000000000950',
      agentRunId: runId,
    });
    mocks.agentRunsRepository.findAssistantForRun.mockResolvedValue(assistantFixture('draft'));
    mocks.agentRunsRepository.getExecutionPolicy.mockResolvedValue(executionPolicyFixture());
    mocks.agentRunsRepository.countPendingApprovals.mockResolvedValue(0);
    mocks.agentRunsRepository.getRuntimeContextSummary.mockResolvedValue({
      knowledgeBindingsCount: 1,
      chunkCount: 2,
      sourceReferenceCount: 2,
      lastRagQuery: { id: '00000000-0000-0000-0000-000000000931', status: 'completed', resultCount: 1 },
      sourceReferences: [
        {
          id: '00000000-0000-0000-0000-000000000932',
          label: 'Fonte 1',
          sourceUri: 'manual://runtime-test',
          documentId: '00000000-0000-0000-0000-000000000942',
          chunkId: '00000000-0000-0000-0000-000000000943',
          document: { title: 'Runtime test document' },
          chunk: { content: 'Runtime test governed excerpt.' },
        },
      ],
      mcpBindings: [
        {
          id: '00000000-0000-0000-0000-000000000933',
          isEnabled: true,
          mode: 'sandbox_only',
          tool: {
            id: '00000000-0000-0000-0000-000000000934',
            name: 'runtime.lookup',
            description: 'Consulta governada no catalogo MCP.',
            inputSchema: {
              type: 'object',
              properties: { query: { type: 'string' } },
            },
            riskLevel: 'low',
            requiresApproval: false,
            isEnabled: true,
            deletedAt: null,
          },
          server: {
            id: '00000000-0000-0000-0000-000000000935',
            name: 'Runtime MCP',
            status: 'active',
            deletedAt: null,
          },
        },
      ],
      lastToolCallIds: ['00000000-0000-0000-0000-000000000936'],
    });
    mocks.agentRunsRepository.createRun.mockImplementation(async (input) =>
      runFixture({
        id: input.id ?? runId,
        status: input.status,
        mode: input.mode,
        source: input.source,
        assistantVersionId: input.assistantVersionId ?? null,
        assistantPublicationId: input.assistantPublicationId ?? null,
        requestedById: input.requestedById,
        inputSummary: input.inputSummary,
        requestId: input.requestId,
        traceId: input.traceId,
        startedAt: input.startedAt ?? null,
        completedAt: input.completedAt ?? null,
        failedAt: input.failedAt ?? null,
        cancelledAt: input.cancelledAt ?? null,
        blockedAt: input.blockedAt ?? null,
        errorCode: input.errorCode ?? null,
        errorMessage: input.errorMessage ?? null,
        precheckSnapshot: input.precheckSnapshot,
        metadata: input.metadata ?? null,
        events: eventInputsToFixtures(input.events),
      }),
    );
    mocks.agentRunsRepository.finalizeRun.mockImplementation(async (id, data, events) =>
      runFixture({
        id,
        status: data.status,
        completedAt: data.completedAt ?? null,
        failedAt: data.failedAt ?? null,
        blockedAt: data.blockedAt ?? null,
        errorCode: data.errorCode ?? null,
        errorMessage: data.errorMessage ?? null,
        metadata: data.metadata ?? null,
        events: eventInputsToFixtures(events),
      }),
    );
    mocks.agentRunsRepository.listByAssistant.mockResolvedValue({ data: [runFixture()], total: 1 });
    mocks.agentRunsRepository.list.mockResolvedValue({ data: [runFixture()], total: 1 });
    mocks.agentRunsRepository.findById.mockResolvedValue(runFixture());
    mocks.agentRunsRepository.listEvents.mockResolvedValue([eventFixture('run.requested', 1, 'queued'), eventFixture('run.completed', 2, 'completed')]);
    mocks.agentRunsRepository.updateRun.mockResolvedValue(runFixture({ status: 'cancelled', cancelledAt: new Date('2026-06-11T11:05:00.000Z') }));
    mocks.agentRunsRepository.appendEvents.mockResolvedValue([eventFixture('run.cancelled', 2, 'cancelled')]);
  });

  afterAll(() => {
    configureRuntime(originalRuntimeEnv);
    vi.unstubAllGlobals();
  });

  it('creates a sandbox run through the local runtime adapter boundary', async () => {
    configureRuntime({ AGNO_RUNTIME_HTTP_RAG_CONTEXT_ENABLED: true });
    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/runs`)
      .set('Cookie', [sessionCookie()])
      .send({
        mode: 'sandbox',
        input: 'Execute a controlled test.',
        source: 'api-test',
        metadata: {
          prompt: 'do not store',
          ui: { token: 'secret', label: 'detail' },
          toolArgs: { query: 'do not store' },
          toolOutput: { records: ['do not store'] },
          inputSchema: { type: 'object' },
          descriptors: [{ name: 'do not store' }],
          toolDescriptorCount: 2,
        },
      })
      .expect(201);

    expect(response.body.data.status).toBe('completed');
    expect(response.body.data.events.map((event: { type: string }) => event.type)).toContain('runtime.run_completed');
    expect(response.body.data.metadata.runtime.provider).toBe('local');
    expect(response.body.data.metadata.runtime.rag.chunkCount).toBe(2);
    expect(response.body.data.metadata.runtime.adapterMetadata).toEqual(expect.objectContaining({
      llmProvider: 'local_deterministic',
      externalProviderCalled: false,
      llmSelectionReason: 'sandbox_blocks_real_providers',
    }));
    expect(response.body.data.events).toEqual(expect.arrayContaining([
      expect.objectContaining({
        type: 'llm.provider_selected',
        metadata: expect.objectContaining({
          llmProvider: 'local_deterministic',
          externalProviderCalled: false,
          reason: 'sandbox_blocks_real_providers',
        }),
      }),
    ]));
    expect(mocks.agentRunsRepository.createRun).toHaveBeenCalledWith(expect.objectContaining({
      metadata: expect.objectContaining({
        prompt: '[redacted]',
        toolArgs: '[redacted]',
        toolOutput: '[redacted]',
        inputSchema: '[redacted]',
        descriptors: '[redacted]',
        toolDescriptorCount: 2,
        ui: expect.objectContaining({ token: '[redacted]', label: 'detail' }),
        runtime: expect.objectContaining({
          provider: 'local',
          status: 'completed',
        }),
      }),
    }));
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'runtime_adapter_resolved' }));
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'runtime_execution_completed' }));
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'agent_run_completed' }));
    expect(mocks.evaluateAiUsageLimits).toHaveBeenCalledWith(expect.objectContaining({
      tenantId,
      workspaceId,
      assistantId,
      userId,
      source: 'runtime_adapter',
      operation: 'agent_run.runtime_execute',
      projectedUsage: { runCount: 1n },
    }));
    expect(response.body.data.metadata.runtime).toEqual(expect.objectContaining({
      usageLimitEvaluationApplied: false,
      usageLimitBlocked: false,
      usageLimitReason: 'not_applicable',
    }));
    expect(mocks.recordAiUsageEvent).toHaveBeenCalledWith(expect.objectContaining({
      costCurrency: undefined,
      estimatedCostMinorUnits: undefined,
    }));
    expect(mocks.knowledgeService.queryRag).not.toHaveBeenCalled();
  });

  it('persists a blocked published AgentRun when the MCP approval claim fails', async () => {
    mocks.agentRunsRepository.findAssistantForRun.mockResolvedValue(assistantFixture('published'));
    const executeSpy = vi.spyOn(runtimeService, 'execute');

    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/runs`)
      .set('Cookie', [sessionCookie()])
      .send({
        mode: 'published',
        input: 'Read corporate status once.',
        mcpExecutionApprovalId: executionApprovalId,
      })
      .expect(201);

    expect(response.body.data.status).toBe('blocked');
    expect(response.body.data.errorCode).toBe('MCP_EXECUTION_APPROVAL_INVALID');
    expect(mocks.mcpExecutionApprovalService.claimForAgentRun).toHaveBeenCalledWith(expect.objectContaining({
      approvalId: executionApprovalId,
      assistantId,
      assistantVersionId: versionId,
    }));
    expect(mocks.agentRunsRepository.createRun).toHaveBeenCalledWith(expect.objectContaining({
      status: 'blocked',
      errorCode: 'MCP_EXECUTION_APPROVAL_INVALID',
    }));
    expect(executeSpy).not.toHaveBeenCalled();
  });

  it('does not claim or open remote MCP for a sandbox run carrying an approval id', async () => {
    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/runs`)
      .set('Cookie', [sessionCookie()])
      .send({
        mode: 'sandbox',
        input: 'Keep this run sandboxed.',
        mcpExecutionApprovalId: executionApprovalId,
      })
      .expect(201);

    expect(response.body.data.status).toBe('completed');
    expect(mocks.mcpExecutionApprovalService.claimForAgentRun).not.toHaveBeenCalled();
  });

  it.each([
    ['monitor_only', false],
    ['enforce', false],
  ] as const)('allows an AgentRun below an active %s usage limit', async (mode, exceeded) => {
    mocks.evaluateAiUsageLimits.mockResolvedValueOnce(usageLimitEvaluationFixture({ mode, exceeded }));

    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/runs`)
      .set('Cookie', [sessionCookie()])
      .send({ mode: 'sandbox', input: 'Safe below-limit execution.' })
      .expect(201);

    expect(response.body.data.status).toBe('completed');
    expect(response.body.data.metadata.runtime).toEqual(expect.objectContaining({
      usageLimitEvaluationApplied: true,
      usageLimitMode: mode,
      usageLimitExceeded: false,
      usageLimitEnforced: mode === 'enforce',
      usageLimitBlocked: false,
      usageLimitMetric: 'run_count',
      usageLimitScope: 'assistant',
      usageLimitWindow: 'day',
      usageLimitCurrentValue: '5',
      usageLimitThreshold: '10',
    }));
  });

  it('allows and audits an exceeded monitor_only usage limit', async () => {
    mocks.evaluateAiUsageLimits.mockResolvedValueOnce(usageLimitEvaluationFixture({
      mode: 'monitor_only',
      exceeded: true,
    }));

    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/runs`)
      .set('Cookie', [sessionCookie()])
      .send({ mode: 'sandbox', input: 'Monitor-only execution remains allowed.' })
      .expect(201);

    expect(response.body.data.status).toBe('completed');
    expect(response.body.data.metadata.runtime).toEqual(expect.objectContaining({
      usageLimitMode: 'monitor_only',
      usageLimitExceeded: true,
      usageLimitEnforced: false,
      usageLimitBlocked: false,
      usageLimitReason: 'limit_exceeded',
    }));
    expect(response.body.data.events).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'run.usage_limit_violation' }),
    ]));
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({
      action: 'agent_run_usage_limit_monitor_violation',
    }));
    expect(mocks.recordAuditEvent).not.toHaveBeenCalledWith(expect.objectContaining({
      action: 'agent_run_usage_limit_blocked',
    }));
  });

  it('blocks an exceeded enforce usage limit before RAG, runtime, provider or tools', async () => {
    configureRuntime({
      RUNTIME_PROVIDER: 'agno_http',
      AGNO_RUNTIME_HTTP_ENABLED: true,
      AGNO_RUNTIME_HTTP_BASE_URL: 'http://127.0.0.1:8091',
      AGNO_RUNTIME_HTTP_RAG_CONTEXT_ENABLED: true,
      AGNO_RUNTIME_HTTP_TOOL_GATEWAY_ENABLED: true,
    });
    mocks.evaluateAiUsageLimits.mockResolvedValueOnce(usageLimitEvaluationFixture({
      mode: 'enforce',
      exceeded: true,
    }));
    const executeSpy = vi.spyOn(runtimeService, 'execute');
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const rawInput = 'RAW_INPUT_16N_MUST_NOT_LEAK';
    const rawContext = 'RAW_CONTEXT_16N_MUST_NOT_LEAK';
    const rawProviderPayload = 'RAW_PROVIDER_PAYLOAD_16N_MUST_NOT_LEAK';

    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/runs`)
      .set('Cookie', [sessionCookie()])
      .send({
        mode: 'sandbox',
        input: rawInput,
        metadata: { context: rawContext, providerPayload: rawProviderPayload },
      })
      .expect(201);

    expect(response.body.data.status).toBe('blocked');
    expect(response.body.data.errorCode).toBe('AI_USAGE_LIMIT_EXCEEDED');
    expect(response.body.data.metadata.runtime).toEqual(expect.objectContaining({
      usageLimitMode: 'enforce',
      usageLimitExceeded: true,
      usageLimitEnforced: true,
      usageLimitBlocked: true,
      usageLimitPolicyId: '00000000-0000-0000-0000-00000000016a',
    }));
    expect(response.body.data.events).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'run.usage_limit_blocked', status: 'blocked' }),
    ]));
    expect(executeSpy).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(mocks.agentRunsRepository.getRuntimeContextSummary).not.toHaveBeenCalled();
    expect(mocks.knowledgeService.queryRag).not.toHaveBeenCalled();
    expect(mocks.recordAiUsageEvent).toHaveBeenCalledWith(expect.objectContaining({
      status: 'blocked',
      blockedReason: 'AI_USAGE_LIMIT_EXCEEDED',
    }));
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({
      action: 'agent_run_usage_limit_blocked',
    }));
    const persistedAndReturned = JSON.stringify({
      response: response.body,
      run: mocks.agentRunsRepository.createRun.mock.calls.at(-1),
      usage: mocks.recordAiUsageEvent.mock.calls.at(-1),
      audit: mocks.recordAuditEvent.mock.calls,
    });
    expect(persistedAndReturned).not.toContain(rawInput);
    expect(persistedAndReturned).not.toContain(rawContext);
    expect(persistedAndReturned).not.toContain(rawProviderPayload);
    executeSpy.mockRestore();
  });

  it('routes a governed published AgentRun through fake agno_http real-LLM execution', async () => {
    configureRuntime({
      RUNTIME_PROVIDER: 'agno_http',
      AGNO_RUNTIME_HTTP_ENABLED: true,
      AGNO_RUNTIME_HTTP_BASE_URL: 'http://127.0.0.1:8091',
      AGNO_RUNTIME_HTTP_SECURITY_KEY: 'runtime-test-security-key',
    });
    const assistant = assistantFixture('published');
    assistant.versions[0].modelProvider = 'openai';
    assistant.versions[0].modelName = 'gpt-test-agno';
    mocks.agentRunsRepository.findAssistantForRun.mockResolvedValueOnce(assistant);
    mocks.agentRunsRepository.getExecutionPolicy.mockResolvedValueOnce(executionPolicyFixture({
      executionMode: 'published',
      allowExternalLlmProviders: true,
      allowedLlmProviders: ['openai'],
      defaultLlmProvider: 'openai',
      allowPublishedExecution: true,
    }));
    const calls: Array<{ url: string; init?: RequestInit; body?: unknown }> = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) as unknown : undefined;
      calls.push({ url, init, body });
      if (url.endsWith('/health')) {
        return new Response(JSON.stringify(runtimeHealthResponse()), { status: 200 });
      }
      return new Response(JSON.stringify(runtimeExecuteResponse(body, 'succeeded', {
        provider: 'openai',
        model: 'gpt-test-agno',
        providerStatus: 'healthy',
        externalProviderCalled: true,
        simulated: false,
      }, {
        estimatedCostMinorUnits: '37',
        costCurrency: 'USD',
      })), { status: 200 });
    }));

    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/runs`)
      .set('Cookie', [sessionCookie()])
      .send({ mode: 'published', input: 'Use the governed HTTP runtime.', source: 'chat-conversation' })
      .expect(201);

    const executeCall = calls.find((call) => call.url.endsWith('/execute'));
    expect(executeCall).toBeDefined();
    const parsedRequest = runtimeExecuteRequestV1Schema.parse(executeCall?.body);
    expect(parsedRequest.assistantRuntimeSpec.model).toEqual(expect.objectContaining({
      provider: 'openai',
      model: 'gpt-test-agno',
    }));
    expect(parsedRequest.assistantRuntimeSpec.rag).toEqual({ enabled: false, mode: 'none', sources: [] });
    expect(parsedRequest.assistantRuntimeSpec.tools).toEqual({ enabled: false, mode: 'none', descriptors: [] });
    expect(executeCall?.init?.headers).toEqual(expect.objectContaining({
      Authorization: 'Bearer runtime-test-security-key',
    }));
    expect(JSON.stringify(executeCall?.body)).not.toMatch(/runtime-test-security-key|Authorization|baseUrl|headers/i);
    expect(response.body.data.status).toBe('completed');
    expect(response.body.data.metadata.runtime).toEqual(expect.objectContaining({
      provider: 'agno_http',
      status: 'completed',
      traceId: response.body.data.traceId,
      runId: response.body.data.id,
      requestId: response.body.data.requestId,
      protocolVersion: assistantRuntimeSpecVersionV1,
      specVersion: assistantRuntimeSpecVersionV1,
      usage: expect.objectContaining({ inputTokens: 3, outputTokens: 7, totalTokens: 10, latencyMs: 2 }),
      latencyMs: expect.any(Number),
      ragSourceCount: 0,
      toolDescriptorCount: 0,
      toolCallsExecuted: 0,
      externalMcpCalled: false,
      externalProviderCalled: true,
      policy: expect.objectContaining({ maxToolCalls: 0 }),
    }));
    expect(response.body.data.metadata.runtime).not.toHaveProperty('outputPreview');
    expect(response.body.data.metadata.runtime).not.toHaveProperty('adapterMetadata');
    expect(mocks.recordAiUsageEvent).toHaveBeenCalledWith(expect.objectContaining({
      source: 'runtime_adapter',
      operation: 'agent_run.runtime_execute',
      provider: 'agno_http',
      status: 'succeeded',
      inputTokens: 3,
      outputTokens: 7,
      totalTokens: 10,
      latencyMs: 2,
      estimatedCostMinorUnits: '37',
      costCurrency: 'USD',
    }));
    expect(response.body.data.events).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'agno.request_completed' }),
      expect.objectContaining({
        type: 'runtime.run_completed',
        metadata: expect.objectContaining({
          llmProvider: 'openai',
          model: 'gpt-test-agno',
          externalProviderCalled: true,
          simulated: false,
        }),
      }),
    ]));
    expect(JSON.stringify(response.body)).not.toMatch(/Runtime HTTP response through|runtime-test-security-key|127\.0\.0\.1:8091|Authorization|baseUrl|headers/i);
  });

  it('persists an authenticated gateway run as running before execute and finalizes the same run', async () => {
    configureRuntime({
      RUNTIME_PROVIDER: 'agno_http',
      AGNO_RUNTIME_HTTP_ENABLED: true,
      AGNO_RUNTIME_HTTP_BASE_URL: 'http://127.0.0.1:8091',
      AGNO_RUNTIME_HTTP_SECURITY_KEY: 'runtime-test-security-key',
      AGNO_RUNTIME_HTTP_REQUIRE_SECURITY_KEY: true,
      AGNO_RUNTIME_HTTP_TOOL_GATEWAY_ENABLED: true,
      AGNO_RUNTIME_HTTP_TOOLS_ENABLED: true,
      AGNO_RUNTIME_HTTP_MAX_TOOL_CALLS: 1,
    });
    const assistant = assistantFixture('published');
    mocks.agentRunsRepository.findAssistantForRun.mockResolvedValueOnce(assistant);
    mocks.agentRunsRepository.getExecutionPolicy.mockResolvedValueOnce(executionPolicyFixture({
      executionMode: 'published',
      allowPublishedExecution: true,
    }));
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) as unknown : undefined;
      if (url.endsWith('/health')) {
        return new Response(JSON.stringify(runtimeHealthResponse()), { status: 200 });
      }
      return new Response(JSON.stringify(runtimeExecuteResponse(body)), { status: 200 });
    }));

    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/runs`)
      .set('Cookie', [sessionCookie()])
      .send({ mode: 'published', input: 'Use the controlled gateway lifecycle.', source: 'chat-conversation' })
      .expect(201);

    expect(response.body.data.status).toBe('completed');
    expect(mocks.agentRunsRepository.createRun).toHaveBeenCalledTimes(1);
    expect(mocks.agentRunsRepository.createRun).toHaveBeenCalledWith(expect.objectContaining({
      status: 'running',
      id: expect.any(String),
      metadata: expect.objectContaining({
        runtime: expect.objectContaining({
          provider: 'agno_http',
          status: 'running',
          toolDescriptorCount: 1,
          policy: expect.objectContaining({ maxToolCalls: 1 }),
        }),
      }),
    }));
    expect(mocks.agentRunsRepository.finalizeRun).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ status: 'completed' }),
      expect.any(Array),
    );
    expect(JSON.stringify(mocks.agentRunsRepository.createRun.mock.calls[0][0])).not.toMatch(
      /runtime-test-security-key|Authorization|inputSchema|descriptors|toolArgs|toolOutput|baseUrl|headers/i,
    );
  });

  it('finalizes an active gateway run fail-closed when runtime execution throws unexpectedly', async () => {
    configureRuntime({
      RUNTIME_PROVIDER: 'agno_http',
      AGNO_RUNTIME_HTTP_ENABLED: true,
      AGNO_RUNTIME_HTTP_BASE_URL: 'http://127.0.0.1:8091',
      AGNO_RUNTIME_HTTP_SECURITY_KEY: 'runtime-test-security-key',
      AGNO_RUNTIME_HTTP_REQUIRE_SECURITY_KEY: true,
      AGNO_RUNTIME_HTTP_TOOL_GATEWAY_ENABLED: true,
      AGNO_RUNTIME_HTTP_TOOLS_ENABLED: true,
      AGNO_RUNTIME_HTTP_MAX_TOOL_CALLS: 1,
    });
    mocks.agentRunsRepository.findAssistantForRun.mockResolvedValueOnce(assistantFixture('published'));
    mocks.agentRunsRepository.getExecutionPolicy.mockResolvedValueOnce(executionPolicyFixture({
      executionMode: 'published',
      allowPublishedExecution: true,
    }));
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(runtimeHealthResponse()), { status: 200 })));
    const executeSpy = vi.spyOn(runtimeService, 'execute').mockRejectedValueOnce(
      new Error('private transport detail must not escape'),
    );

    try {
      const response = await request(createApp())
        .post(`/api/v1/assistants/${assistantId}/runs`)
        .set('Cookie', [sessionCookie()])
        .send({ mode: 'published', input: 'Exercise unexpected gateway failure.', source: 'api-test' })
        .expect(201);

      expect(response.body.data).toEqual(expect.objectContaining({
        status: 'failed',
        errorCode: 'RUNTIME_UNKNOWN_ERROR',
        errorMessage: 'Runtime execution failed closed.',
      }));
      expect(mocks.agentRunsRepository.createRun).toHaveBeenCalledWith(expect.objectContaining({ status: 'running' }));
      expect(mocks.agentRunsRepository.finalizeRun).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ status: 'failed', errorCode: 'RUNTIME_UNKNOWN_ERROR' }),
        expect.any(Array),
      );
      expect(JSON.stringify(response.body)).not.toContain('private transport detail');
    } finally {
      executeSpy.mockRestore();
    }
  });

  it('16K matrix: knowledge_first with a knowledge-base question sends RAG resolved_context', async () => {
    configureRuntime({
      RUNTIME_PROVIDER: 'agno_http',
      AGNO_RUNTIME_HTTP_ENABLED: true,
      AGNO_RUNTIME_HTTP_BASE_URL: 'http://127.0.0.1:8091',
      AGNO_RUNTIME_HTTP_SECURITY_KEY: 'runtime-test-security-key',
      AGNO_RUNTIME_HTTP_RAG_CONTEXT_ENABLED: true,
      AGNO_RUNTIME_HTTP_MAX_RAG_SOURCES: 2,
      AGNO_RUNTIME_HTTP_MAX_RAG_EXCERPT_CHARS: 24,
      AGNO_RUNTIME_HTTP_MAX_RAG_CONTEXT_CHARS: 48,
    });
    mocks.agentRunsRepository.getExecutionPolicy.mockResolvedValueOnce(executionPolicyFixture({
      metadata: { responseScopeMode: 'knowledge_first' },
    }));
    mocks.knowledgeService.queryRag.mockResolvedValueOnce({
      queryId: '00000000-0000-0000-0000-000000000951',
      status: 'completed',
      resultCount: 2,
      retrievalMode: 'semantic_vector',
      sources: [
        {
          id: '00000000-0000-0000-0000-000000000952',
          sourceReferenceId: '00000000-0000-0000-0000-000000000952',
          citationLabel: '[1]',
          rank: 1,
          score: 0.91,
          sourceUri: 'internal://must-not-leak',
          documentId: '00000000-0000-0000-0000-000000000953',
          chunkId: '00000000-0000-0000-0000-000000000954',
          documentTitle: 'Governed Runtime Policy',
          excerpt: 'Resolved governed context excerpt with more than twenty four chars.',
          matchType: 'content',
          metadata: { secret: 'must-not-leak' },
        },
        {
          id: '00000000-0000-0000-0000-000000000955',
          sourceReferenceId: '00000000-0000-0000-0000-000000000955',
          citationLabel: '[2]',
          rank: 2,
          score: 0.4,
          sourceUri: 'internal://must-not-leak-unsafe',
          documentId: '00000000-0000-0000-0000-000000000956',
          chunkId: '00000000-0000-0000-0000-000000000957',
          documentTitle: 'Unsafe Runtime Policy',
          excerpt: 'Bearer must-not-leak',
          matchType: 'semantic_vector',
          metadata: { rawDocument: 'must-not-leak' },
        },
      ],
    });
    const calls: Array<{ url: string; init?: RequestInit; body?: unknown }> = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) as unknown : undefined;
      calls.push({ url, init, body });
      if (url.endsWith('/health')) {
        return new Response(JSON.stringify(runtimeHealthResponse()), { status: 200 });
      }
      return new Response(JSON.stringify(runtimeExecuteResponse(body)), { status: 200 });
    }));

    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/runs`)
      .set('Cookie', [sessionCookie()])
      .send({ mode: 'sandbox', input: 'Segundo o documento de runtime, use governed RAG context.', source: 'api-test' })
      .expect(201);

    const executeCall = calls.find((call) => call.url.endsWith('/execute'));
    const parsedRequest = runtimeExecuteRequestV1Schema.parse(executeCall?.body);
    expect(mocks.knowledgeService.queryRag).toHaveBeenCalledWith(
      assistantId,
      expect.objectContaining({
        query: 'Segundo o documento de runtime, use governed RAG context.',
        limit: 2,
        includeArchived: false,
        assistantVersionId: versionId,
        traceId: expect.any(String),
      }),
      expect.objectContaining({ id: userId }),
      expect.objectContaining({ requestId: expect.any(String) }),
    );
    expect(parsedRequest.assistantRuntimeSpec.rag.mode).toBe('resolved_context');
    expect(parsedRequest.assistantRuntimeSpec.metadata).toEqual(expect.objectContaining({
      responseScopeMode: 'knowledge_first',
      ragIntentDetected: true,
      ragSkippedReason: null,
      fallbackOutsideKnowledgeUsed: false,
      rawContentLogged: false,
    }));
    expect(parsedRequest.assistantRuntimeSpec.rag.sources).toEqual([
      expect.objectContaining({
        sourceId: '00000000-0000-0000-0000-000000000952',
        documentId: '00000000-0000-0000-0000-000000000953',
        chunkId: '00000000-0000-0000-0000-000000000954',
        title: 'Governed Runtime Policy',
        excerpt: 'Resolved governed contex',
      }),
    ]);
    expect(parsedRequest.assistantRuntimeSpec.rag.sources[0].metadata).toEqual(expect.objectContaining({
      ragQueryId: '00000000-0000-0000-0000-000000000951',
      retrievalMode: 'semantic_vector',
      matchType: 'content',
      rank: 1,
      sourceName: 'Governed Runtime Policy',
    }));
    expect(parsedRequest.assistantRuntimeSpec.instructions.system).toContain('Se a resposta estiver no contexto RAG, responda diretamente.');
    expect(parsedRequest.assistantRuntimeSpec.tools).toEqual({ enabled: false, mode: 'none', descriptors: [] });
    expect(executeCall?.init?.headers).toEqual(expect.objectContaining({
      Authorization: 'Bearer runtime-test-security-key',
    }));
    expect(response.body.data.status).toBe('completed');
    expect(response.body.data.events).toEqual(expect.arrayContaining([
      expect.objectContaining({
        type: 'runtime.rag_context_attached',
        metadata: expect.objectContaining({
          ragMode: 'resolved_context',
          ragQueryId: '00000000-0000-0000-0000-000000000951',
          retrievalMode: 'semantic_vector',
          ragSourceCount: 1,
          selectedSourceCount: 1,
          ragContextChars: 24,
          maxRagResults: 2,
          matchTypes: ['content'],
          ranks: [1],
        }),
      }),
    ]));
    expect(mocks.knowledgeService.linkRagQueryToAgentRun).toHaveBeenCalledWith(
      '00000000-0000-0000-0000-000000000951',
      response.body.data.id,
      expect.objectContaining({ id: userId }),
      expect.objectContaining({ requestId: expect.any(String) }),
    );
    expect(JSON.stringify(executeCall?.body)).not.toMatch(/must-not-leak|internal:\/\/|rawDocuments|rawPrompt|rawResponse|rawProviderResponse|headers|apiKey|token|secret|baseUrl|providerApiKey/i);
    expect(JSON.stringify(response.body)).not.toMatch(/runtime-test-security-key|must-not-leak|internal:\/\/|Authorization|headers|baseUrl|rawDocuments|rawPrompt|rawResponse|rawProviderResponse/i);
    expect(JSON.stringify(response.body)).toContain('00000000-0000-0000-0000-000000000951');
    expect(JSON.stringify(response.body)).not.toContain('00000000-0000-0000-0000-000000000952');
  });

  it('keeps rag disabled when governed retrieval is not ready', async () => {
    configureRuntime({
      RUNTIME_PROVIDER: 'agno_http',
      AGNO_RUNTIME_HTTP_ENABLED: true,
      AGNO_RUNTIME_HTTP_BASE_URL: 'http://127.0.0.1:8091',
      AGNO_RUNTIME_HTTP_RAG_CONTEXT_ENABLED: true,
    });
    mocks.knowledgeService.queryRag.mockResolvedValueOnce({
      queryId: '00000000-0000-0000-0000-000000000958',
      status: 'blocked',
      resultCount: 0,
      sources: [],
      retrievalMode: 'local_readiness',
    });
    const calls: Array<{ url: string; body?: unknown }> = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) as unknown : undefined;
      calls.push({ url, body });
      if (url.endsWith('/health')) return new Response(JSON.stringify(runtimeHealthResponse()), { status: 200 });
      return new Response(JSON.stringify(runtimeExecuteResponse(body)), { status: 200 });
    }));

    await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/runs`)
      .set('Cookie', [sessionCookie()])
      .send({ mode: 'sandbox', input: 'Question without ready RAG.', source: 'api-test' })
      .expect(201);

    const executeCall = calls.find((call) => call.url.endsWith('/execute'));
    const parsedRequest = runtimeExecuteRequestV1Schema.parse(executeCall?.body);
    expect(parsedRequest.assistantRuntimeSpec.rag).toEqual({ enabled: false, mode: 'none', sources: [] });
  });

  it('16K matrix: knowledge_first with a general Brazil states question skips RAG and marks fallback; skips governed RAG for a general question in knowledge_first', async () => {
    configureRuntime({
      RUNTIME_PROVIDER: 'agno_http',
      AGNO_RUNTIME_HTTP_ENABLED: true,
      AGNO_RUNTIME_HTTP_BASE_URL: 'http://127.0.0.1:8091',
      AGNO_RUNTIME_HTTP_RAG_CONTEXT_ENABLED: true,
    });
    mocks.agentRunsRepository.getExecutionPolicy.mockResolvedValueOnce(executionPolicyFixture({
      metadata: { responseScopeMode: 'knowledge_first' },
    }));
    const calls: Array<{ url: string; body?: unknown }> = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) as unknown : undefined;
      calls.push({ url, body });
      if (url.endsWith('/health')) return new Response(JSON.stringify(runtimeHealthResponse()), { status: 200 });
      return new Response(JSON.stringify(runtimeExecuteResponse(body)), { status: 200 });
    }));

    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/runs`)
      .set('Cookie', [sessionCookie()])
      .send({ mode: 'sandbox', input: 'Liste todos os estados do Brasil.', source: 'api-test' })
      .expect(201);

    const executeCall = calls.find((call) => call.url.endsWith('/execute'));
    const parsedRequest = runtimeExecuteRequestV1Schema.parse(executeCall?.body);
    expect(mocks.knowledgeService.queryRag).not.toHaveBeenCalled();
    expect(parsedRequest.assistantRuntimeSpec.rag).toEqual({ enabled: false, mode: 'none', sources: [] });
    expect(parsedRequest.assistantRuntimeSpec.metadata).toEqual(expect.objectContaining({
      responseScopeMode: 'knowledge_first',
      ragIntentDetected: false,
      ragSkippedReason: 'general_question_no_knowledge_signal',
      fallbackOutsideKnowledgeUsed: true,
      rawContentLogged: false,
    }));
    expect(parsedRequest.assistantRuntimeSpec.instructions.system).toContain('Pelo conhecimento geral do modelo');
    expect(response.body.data.metadata.runtime).toEqual(expect.objectContaining({
      responseScopeMode: 'knowledge_first',
      ragIntentDetected: false,
      ragSkippedReason: 'general_question_no_knowledge_signal',
      fallbackOutsideKnowledgeUsed: true,
      rawContentLogged: false,
    }));
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({
      action: 'runtime_rag_retrieval_skipped',
      metadata: expect.objectContaining({
        responseScopeMode: 'knowledge_first',
        ragIntentDetected: false,
        ragSkippedReason: 'general_question_no_knowledge_signal',
        fallbackOutsideKnowledgeUsed: true,
        rawContentLogged: false,
      }),
    }));
  });

  it('16K matrix: general_allowed with a general Brazil states question skips RAG without fallback', async () => {
    configureRuntime({
      RUNTIME_PROVIDER: 'agno_http',
      AGNO_RUNTIME_HTTP_ENABLED: true,
      AGNO_RUNTIME_HTTP_BASE_URL: 'http://127.0.0.1:8091',
      AGNO_RUNTIME_HTTP_RAG_CONTEXT_ENABLED: true,
    });
    mocks.agentRunsRepository.getExecutionPolicy.mockResolvedValueOnce(executionPolicyFixture({
      metadata: { responseScopeMode: 'general_allowed' },
    }));
    const calls: Array<{ url: string; body?: unknown }> = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) as unknown : undefined;
      calls.push({ url, body });
      if (url.endsWith('/health')) return new Response(JSON.stringify(runtimeHealthResponse()), { status: 200 });
      return new Response(JSON.stringify(runtimeExecuteResponse(body)), { status: 200 });
    }));

    await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/runs`)
      .set('Cookie', [sessionCookie()])
      .send({ mode: 'sandbox', input: 'Quantos estados existem no Brasil?', source: 'api-test' })
      .expect(201);

    const executeCall = calls.find((call) => call.url.endsWith('/execute'));
    const parsedRequest = runtimeExecuteRequestV1Schema.parse(executeCall?.body);
    expect(mocks.knowledgeService.queryRag).not.toHaveBeenCalled();
    expect(parsedRequest.assistantRuntimeSpec.rag).toEqual({ enabled: false, mode: 'none', sources: [] });
    expect(parsedRequest.assistantRuntimeSpec.metadata).toEqual(expect.objectContaining({
      responseScopeMode: 'general_allowed',
      ragIntentDetected: false,
      ragSkippedReason: 'general_question_no_knowledge_signal',
      fallbackOutsideKnowledgeUsed: false,
      rawContentLogged: false,
    }));
    expect(parsedRequest.assistantRuntimeSpec.instructions.system).toContain('perguntas gerais normalmente');
  });

  it('16K matrix: general_allowed with troca de notebook sends RAG resolved_context', async () => {
    configureRuntime({
      RUNTIME_PROVIDER: 'agno_http',
      AGNO_RUNTIME_HTTP_ENABLED: true,
      AGNO_RUNTIME_HTTP_BASE_URL: 'http://127.0.0.1:8091',
      AGNO_RUNTIME_HTTP_RAG_CONTEXT_ENABLED: true,
    });
    mocks.agentRunsRepository.getExecutionPolicy.mockResolvedValueOnce(executionPolicyFixture({
      metadata: { responseScopeMode: 'general_allowed' },
    }));
    mocks.knowledgeService.queryRag.mockResolvedValueOnce({
      queryId: '00000000-0000-0000-0000-000000000961',
      status: 'completed',
      resultCount: 1,
      retrievalMode: 'hybrid_stub_keyword_priority',
      sources: [
        {
          id: '00000000-0000-0000-0000-000000000962',
          sourceReferenceId: '00000000-0000-0000-0000-000000000963',
          documentId: '00000000-0000-0000-0000-000000000964',
          chunkId: '00000000-0000-0000-0000-000000000965',
          documentTitle: 'faq-ti-16i.txt',
          sourceUri: 'upload://faq-ti-16i.txt',
          sourceType: 'upload',
          excerpt: 'A troca de notebook corporativo depende de avaliacao tecnica e autorizacao da lideranca de TI.',
          citationLabel: 'FAQ TI 16I',
          score: 0.94,
          rank: 1,
          matchType: 'mixed',
          metadata: { sourceName: 'faq-ti-16i.txt' },
        },
      ],
    });
    const calls: Array<{ url: string; body?: unknown }> = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) as unknown : undefined;
      calls.push({ url, body });
      if (url.endsWith('/health')) return new Response(JSON.stringify(runtimeHealthResponse()), { status: 200 });
      return new Response(JSON.stringify(runtimeExecuteResponse(body)), { status: 200 });
    }));

    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/runs`)
      .set('Cookie', [sessionCookie()])
      .send({ mode: 'sandbox', input: 'me fale sobre troca de notebook', source: 'api-test' })
      .expect(201);

    const executeCall = calls.find((call) => call.url.endsWith('/execute'));
    const parsedRequest = runtimeExecuteRequestV1Schema.parse(executeCall?.body);
    expect(mocks.knowledgeService.queryRag).toHaveBeenCalledWith(
      assistantId,
      expect.objectContaining({ query: 'me fale sobre troca de notebook' }),
      expect.objectContaining({ id: userId }),
      expect.objectContaining({ requestId: expect.any(String) }),
    );
    expect(parsedRequest.assistantRuntimeSpec.metadata).toEqual(expect.objectContaining({
      responseScopeMode: 'general_allowed',
      ragIntentDetected: true,
      fallbackOutsideKnowledgeUsed: false,
      rawContentLogged: false,
    }));
    expect(parsedRequest.assistantRuntimeSpec.rag).toEqual(expect.objectContaining({
      enabled: true,
      mode: 'resolved_context',
      sources: [expect.objectContaining({ title: 'faq-ti-16i.txt' })],
    }));
    expect(response.body.data.events).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'runtime.rag_context_attached' }),
    ]));
  });

  it('16R combines governed RAG and safe real MCP metadata on one AgentRun', async () => {
    configureRuntime({
      RUNTIME_PROVIDER: 'agno_http',
      AGNO_RUNTIME_HTTP_ENABLED: true,
      AGNO_RUNTIME_HTTP_BASE_URL: 'http://127.0.0.1:8091',
      AGNO_RUNTIME_HTTP_SECURITY_KEY: 'runtime-test-security-key',
      AGNO_RUNTIME_HTTP_RAG_CONTEXT_ENABLED: true,
      AGNO_RUNTIME_HTTP_MAX_RAG_SOURCES: 2,
      AGNO_RUNTIME_HTTP_TOOLS_ENABLED: true,
      AGNO_RUNTIME_HTTP_MAX_TOOL_DESCRIPTORS: 1,
      AGNO_RUNTIME_HTTP_MAX_TOOL_CALLS: 1,
    });
    mocks.agentRunsRepository.findAssistantForRun.mockResolvedValueOnce(assistantFixture('published'));
    mocks.agentRunsRepository.getExecutionPolicy.mockResolvedValueOnce(executionPolicyFixture({
      executionMode: 'published',
      allowPublishedExecution: true,
      metadata: { responseScopeMode: 'general_allowed' },
    }));
    mocks.knowledgeService.queryRag.mockResolvedValueOnce({
      queryId: '00000000-0000-0000-0000-00000000016f',
      status: 'completed',
      resultCount: 1,
      retrievalMode: 'hybrid_stub_keyword_priority',
      sources: [{
        id: '00000000-0000-0000-0000-000000000170',
        sourceReferenceId: '00000000-0000-0000-0000-000000000171',
        documentId: '00000000-0000-0000-0000-000000000172',
        chunkId: '00000000-0000-0000-0000-000000000173',
        documentTitle: 'Catalogo ficticio 16R',
        sourceUri: 'manual://phase16r',
        sourceType: 'manual',
        excerpt: 'O catalogo ficticio permite somente consultas read-only.',
        citationLabel: 'Catalogo 16R',
        score: 0.97,
        rank: 1,
        matchType: 'mixed',
        metadata: { sourceName: 'Catalogo ficticio 16R' },
      }],
    });
    const calls: Array<{ url: string; body?: unknown }> = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) as unknown : undefined;
      calls.push({ url, body });
      if (url.endsWith('/health')) return new Response(JSON.stringify(runtimeHealthResponse()), { status: 200 });
      return new Response(JSON.stringify(runtimeExecuteResponse(body, 'succeeded', {
        externalProviderCalled: false,
        externalMcpCalled: true,
        simulated: false,
        toolCallsExecuted: 1,
        mcpRemoteEvaluationApplied: true,
        mcpRemoteAllowed: true,
        mcpRemoteBlocked: false,
        mcpRemoteReadOnly: true,
        mcpRemoteToolId: '00000000-0000-0000-0000-000000000934',
        mcpRemoteRiskLevel: 'low',
        responseBytes: 42,
      })), { status: 200 });
    }));

    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/runs`)
      .set('Cookie', [sessionCookie()])
      .send({
        mode: 'published',
        input: 'Segundo o catalogo ficticio 16R, consulte o status do servico.',
        source: 'phase16r-test',
        metadata: { fixturePhase: '16R', rawContentLogged: false },
      })
      .expect(201);

    const executeCall = calls.find((call) => call.url.endsWith('/execute'));
    const parsedRequest = runtimeExecuteRequestV1Schema.parse(executeCall?.body);
    expect(parsedRequest.assistantRuntimeSpec.rag).toEqual(expect.objectContaining({
      enabled: true,
      mode: 'resolved_context',
      sources: [expect.objectContaining({ title: 'Catalogo ficticio 16R' })],
    }));
    expect(parsedRequest.assistantRuntimeSpec.tools).toEqual(expect.objectContaining({
      enabled: true,
      mode: 'gateway',
      descriptors: [expect.objectContaining({ riskLevel: 'low', approvalRequired: false })],
    }));
    expect(response.body.data.status).toBe('completed');
    expect(response.body.data.metadata.runtime).toEqual(expect.objectContaining({
      ragMode: 'resolved_context',
      ragSourceCount: 1,
      responseScopeMode: 'general_allowed',
      ragIntentDetected: true,
      rawContentLogged: false,
      externalProviderCalled: false,
      externalMcpCalled: true,
      simulated: false,
      toolCallsExecuted: 1,
      mcpRemoteAllowed: true,
      mcpRemoteBlocked: false,
      mcpRemoteReadOnly: true,
    }));
    expect(JSON.stringify(response.body)).not.toMatch(
      /runtime-test-security-key|manual:\/\/phase16r|toolArgs|toolOutput|secretRef|Authorization|rawPrompt|rawContext/i,
    );
  });

  it('16K matrix: knowledge_first with an outside-base question skips RAG as response_scope_question', async () => {
    configureRuntime({
      RUNTIME_PROVIDER: 'agno_http',
      AGNO_RUNTIME_HTTP_ENABLED: true,
      AGNO_RUNTIME_HTTP_BASE_URL: 'http://127.0.0.1:8091',
      AGNO_RUNTIME_HTTP_RAG_CONTEXT_ENABLED: true,
    });
    mocks.agentRunsRepository.getExecutionPolicy.mockResolvedValueOnce(executionPolicyFixture({
      metadata: { responseScopeMode: 'knowledge_first' },
    }));
    const calls: Array<{ url: string; body?: unknown }> = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) as unknown : undefined;
      calls.push({ url, body });
      if (url.endsWith('/health')) return new Response(JSON.stringify(runtimeHealthResponse()), { status: 200 });
      return new Response(JSON.stringify(runtimeExecuteResponse(body)), { status: 200 });
    }));

    await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/runs`)
      .set('Cookie', [sessionCookie()])
      .send({ mode: 'sandbox', input: 'pode procurar fora da base?', source: 'api-test' })
      .expect(201);

    const executeCall = calls.find((call) => call.url.endsWith('/execute'));
    const parsedRequest = runtimeExecuteRequestV1Schema.parse(executeCall?.body);
    expect(mocks.knowledgeService.queryRag).not.toHaveBeenCalled();
    expect(parsedRequest.assistantRuntimeSpec.rag).toEqual({ enabled: false, mode: 'none', sources: [] });
    expect(parsedRequest.assistantRuntimeSpec.metadata).toEqual(expect.objectContaining({
      responseScopeMode: 'knowledge_first',
      ragIntentDetected: false,
      ragSkippedReason: 'response_scope_question',
      fallbackOutsideKnowledgeUsed: true,
      rawContentLogged: false,
    }));
  });

  it('16K matrix: general_allowed with explicit FAQ intent sends RAG resolved_context; triggers governed RAG for FAQ intent even when general_allowed is configured', async () => {
    configureRuntime({
      RUNTIME_PROVIDER: 'agno_http',
      AGNO_RUNTIME_HTTP_ENABLED: true,
      AGNO_RUNTIME_HTTP_BASE_URL: 'http://127.0.0.1:8091',
      AGNO_RUNTIME_HTTP_RAG_CONTEXT_ENABLED: true,
    });
    mocks.agentRunsRepository.getExecutionPolicy.mockResolvedValueOnce(executionPolicyFixture({
      metadata: { responseScopeMode: 'general_allowed' },
    }));
    mocks.knowledgeService.queryRag.mockResolvedValueOnce({
      queryId: '00000000-0000-0000-0000-000000000951',
      status: 'completed',
      resultCount: 1,
      retrievalMode: 'hybrid_stub_keyword_priority',
      sources: [
        {
          id: '00000000-0000-0000-0000-000000000952',
          sourceReferenceId: '00000000-0000-0000-0000-000000000953',
          documentId: '00000000-0000-0000-0000-000000000954',
          chunkId: '00000000-0000-0000-0000-000000000955',
          documentTitle: 'faq-ti-16i.txt',
          sourceUri: 'upload://faq-ti-16i.txt',
          sourceType: 'upload',
          excerpt: 'Para instalar software externo, o colaborador deve abrir chamado para TI.',
          citationLabel: 'FAQ TI 16I',
          score: 0.93,
          rank: 1,
          matchType: 'mixed',
          metadata: { sourceName: 'faq-ti-16i.txt' },
        },
      ],
    });
    const calls: Array<{ url: string; body?: unknown }> = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) as unknown : undefined;
      calls.push({ url, body });
      if (url.endsWith('/health')) return new Response(JSON.stringify(runtimeHealthResponse()), { status: 200 });
      return new Response(JSON.stringify(runtimeExecuteResponse(body)), { status: 200 });
    }));

    await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/runs`)
      .set('Cookie', [sessionCookie()])
      .send({ mode: 'sandbox', input: 'Segundo o FAQ TI 16I, o que fazer para instalar software externo?', source: 'api-test' })
      .expect(201);

    const executeCall = calls.find((call) => call.url.endsWith('/execute'));
    const parsedRequest = runtimeExecuteRequestV1Schema.parse(executeCall?.body);
    expect(mocks.knowledgeService.queryRag).toHaveBeenCalledWith(
      assistantId,
      expect.objectContaining({ query: 'Segundo o FAQ TI 16I, o que fazer para instalar software externo?' }),
      expect.objectContaining({ id: userId }),
      expect.objectContaining({ requestId: expect.any(String) }),
    );
    expect(parsedRequest.assistantRuntimeSpec.metadata).toEqual(expect.objectContaining({
      responseScopeMode: 'general_allowed',
      ragIntentDetected: true,
      fallbackOutsideKnowledgeUsed: false,
      rawContentLogged: false,
    }));
    expect(parsedRequest.assistantRuntimeSpec.rag).toEqual(expect.objectContaining({
      enabled: true,
      mode: 'resolved_context',
      sources: [expect.objectContaining({ title: 'faq-ti-16i.txt' })],
    }));
  });

  it('16K matrix: knowledge_only with a general Brazil states question stays limited to the base', async () => {
    configureRuntime({
      RUNTIME_PROVIDER: 'agno_http',
      AGNO_RUNTIME_HTTP_ENABLED: true,
      AGNO_RUNTIME_HTTP_BASE_URL: 'http://127.0.0.1:8091',
      AGNO_RUNTIME_HTTP_RAG_CONTEXT_ENABLED: true,
    });
    mocks.agentRunsRepository.getExecutionPolicy.mockResolvedValueOnce(executionPolicyFixture({
      metadata: { responseScopeMode: 'knowledge_only' },
    }));
    const calls: Array<{ url: string; body?: unknown }> = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) as unknown : undefined;
      calls.push({ url, body });
      if (url.endsWith('/health')) return new Response(JSON.stringify(runtimeHealthResponse()), { status: 200 });
      return new Response(JSON.stringify(runtimeExecuteResponse(body)), { status: 200 });
    }));

    await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/runs`)
      .set('Cookie', [sessionCookie()])
      .send({ mode: 'sandbox', input: 'Quantos estados existem no Brasil?', source: 'api-test' })
      .expect(201);

    const executeCall = calls.find((call) => call.url.endsWith('/execute'));
    const parsedRequest = runtimeExecuteRequestV1Schema.parse(executeCall?.body);
    expect(mocks.knowledgeService.queryRag).toHaveBeenCalled();
    expect(parsedRequest.assistantRuntimeSpec.rag).toEqual({ enabled: false, mode: 'none', sources: [] });
    expect(parsedRequest.assistantRuntimeSpec.metadata).toEqual(expect.objectContaining({
      responseScopeMode: 'knowledge_only',
      ragIntentDetected: true,
      ragSkippedReason: null,
      fallbackOutsideKnowledgeUsed: false,
      rawContentLogged: false,
    }));
    expect(parsedRequest.assistantRuntimeSpec.instructions.system).toContain('Escopo de resposta: knowledge_only.');
    expect(parsedRequest.assistantRuntimeSpec.instructions.system).toContain('Não encontrei essa informação na base de conhecimento vinculada.');
    expect(parsedRequest.assistantRuntimeSpec.instructions.system).toContain('Nao use conhecimento geral');
  });

  it('16K matrix: knowledge_only with an outside-base question stays limited and skips RAG', async () => {
    configureRuntime({
      RUNTIME_PROVIDER: 'agno_http',
      AGNO_RUNTIME_HTTP_ENABLED: true,
      AGNO_RUNTIME_HTTP_BASE_URL: 'http://127.0.0.1:8091',
      AGNO_RUNTIME_HTTP_RAG_CONTEXT_ENABLED: true,
    });
    mocks.agentRunsRepository.getExecutionPolicy.mockResolvedValueOnce(executionPolicyFixture({
      metadata: { responseScopeMode: 'knowledge_only' },
    }));
    const calls: Array<{ url: string; body?: unknown }> = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) as unknown : undefined;
      calls.push({ url, body });
      if (url.endsWith('/health')) return new Response(JSON.stringify(runtimeHealthResponse()), { status: 200 });
      return new Response(JSON.stringify(runtimeExecuteResponse(body)), { status: 200 });
    }));

    await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/runs`)
      .set('Cookie', [sessionCookie()])
      .send({ mode: 'sandbox', input: 'pode procurar fora da base?', source: 'api-test' })
      .expect(201);

    const executeCall = calls.find((call) => call.url.endsWith('/execute'));
    const parsedRequest = runtimeExecuteRequestV1Schema.parse(executeCall?.body);
    expect(mocks.knowledgeService.queryRag).not.toHaveBeenCalled();
    expect(parsedRequest.assistantRuntimeSpec.rag).toEqual({ enabled: false, mode: 'none', sources: [] });
    expect(parsedRequest.assistantRuntimeSpec.metadata).toEqual(expect.objectContaining({
      responseScopeMode: 'knowledge_only',
      ragIntentDetected: false,
      ragSkippedReason: 'response_scope_question',
      fallbackOutsideKnowledgeUsed: false,
      rawContentLogged: false,
    }));
    expect(parsedRequest.assistantRuntimeSpec.instructions.system).toContain('Escopo de resposta: knowledge_only.');
    expect(parsedRequest.assistantRuntimeSpec.instructions.system).toContain('Nao use conhecimento geral');
  });

  it('fails closed before Agno HTTP when governed retrieval throws', async () => {
    configureRuntime({
      RUNTIME_PROVIDER: 'agno_http',
      AGNO_RUNTIME_HTTP_ENABLED: true,
      AGNO_RUNTIME_HTTP_BASE_URL: 'http://127.0.0.1:8091',
      AGNO_RUNTIME_HTTP_RAG_CONTEXT_ENABLED: true,
    });
    mocks.knowledgeService.queryRag.mockRejectedValueOnce(new Error(
      'internal retrieval stack Authorization token secret AGNO_RUNTIME_HTTP_BASE_URL',
    ));
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/runs`)
      .set('Cookie', [sessionCookie()])
      .send({ mode: 'sandbox', input: 'Segundo a base, question that triggers retrieval.', source: 'api-test' })
      .expect(201);
    const serialized = JSON.stringify(response.body);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(response.body.data.status).toBe('failed');
    expect(response.body.data.errorCode).toBe('RUNTIME_RAG_RETRIEVAL_FAILED');
    expect(response.body.data.metadata.runtime).toEqual(expect.objectContaining({
      status: 'failed',
      ragMode: 'none',
      ragSourceCount: 0,
      ragContextChars: 0,
      requestSent: false,
      failedClosed: true,
    }));
    expect(response.body.data.events).toEqual(expect.arrayContaining([
      expect.objectContaining({
        type: 'runtime.run_failed',
        metadata: expect.objectContaining({ requestSent: false, failedClosed: true }),
      }),
    ]));
    expect(serialized).not.toMatch(/internal retrieval stack|Authorization|token|secret|AGNO_RUNTIME_HTTP_BASE_URL|stack/i);
  });


  it('sends governed MCP tool descriptors through AgentRun when explicitly enabled', async () => {
    configureRuntime({
      RUNTIME_PROVIDER: 'agno_http',
      AGNO_RUNTIME_HTTP_ENABLED: true,
      AGNO_RUNTIME_HTTP_BASE_URL: 'http://127.0.0.1:8091',
      AGNO_RUNTIME_HTTP_SECURITY_KEY: 'runtime-test-security-key',
      AGNO_RUNTIME_HTTP_TOOLS_ENABLED: true,
      AGNO_RUNTIME_HTTP_MAX_TOOL_DESCRIPTORS: 2,
      AGNO_RUNTIME_HTTP_MAX_TOOL_CALLS: 0,
      AGNO_RUNTIME_HTTP_MAX_TOOL_SCHEMA_CHARS: 6000,
    });
    const assistant = assistantFixture('published');
    assistant.versions[0].modelProvider = 'openai';
    assistant.versions[0].modelName = 'gpt-test-agno';
    mocks.agentRunsRepository.findAssistantForRun.mockResolvedValueOnce(assistant);
    mocks.agentRunsRepository.getExecutionPolicy.mockResolvedValueOnce(executionPolicyFixture({
      executionMode: 'published',
      allowExternalLlmProviders: true,
      allowedLlmProviders: ['openai'],
      defaultLlmProvider: 'openai',
      allowPublishedExecution: true,
    }));
    const calls: Array<{ url: string; init?: RequestInit; body?: unknown }> = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) as unknown : undefined;
      calls.push({ url, init, body });
      if (url.endsWith('/health')) {
        return new Response(JSON.stringify(runtimeHealthResponse()), { status: 200 });
      }
      return new Response(JSON.stringify(runtimeExecuteResponse(body, 'succeeded', {
        provider: 'openai',
        model: 'gpt-test-agno',
        providerStatus: 'healthy',
        externalProviderCalled: true,
        simulated: false,
      })), { status: 200 });
    }));

    const response = await request(createApp())
      .post('/api/v1/assistants/' + assistantId + '/runs')
      .set('Cookie', [sessionCookie()])
      .send({ mode: 'published', input: 'Use governed MCP descriptors.', source: 'chat-conversation' })
      .expect(201);

    const executeCall = calls.find((call) => call.url.endsWith('/execute'));
    const parsedRequest = runtimeExecuteRequestV1Schema.parse(executeCall?.body);
    expect(parsedRequest.assistantRuntimeSpec.tools.mode).toBe('gateway');
    expect(parsedRequest.assistantRuntimeSpec.policy.maxToolCalls).toBe(0);
    expect(parsedRequest.assistantRuntimeSpec.tools.descriptors).toEqual([
      expect.objectContaining({
        toolId: '00000000-0000-0000-0000-000000000934',
        name: 'runtime.lookup',
        inputSchema: expect.objectContaining({ type: 'object' }),
        gatewayRef: { type: 'orchestra_tool_gateway', action: 'mcp.tool.execute' },
      }),
    ]);
    expect(executeCall?.init?.headers).toEqual(expect.objectContaining({
      Authorization: 'Bearer runtime-test-security-key',
    }));
    expect(response.body.data.status).toBe('completed');
    expect(response.body.data.events).toEqual(expect.arrayContaining([
      expect.objectContaining({
        type: 'runtime.mcp_tools_attached',
        metadata: expect.objectContaining({
          toolMode: 'gateway',
          toolDescriptorCount: 1,
          maxToolCalls: 0,
        }),
      }),
    ]));
    expect(JSON.stringify(executeCall?.body)).not.toMatch(/runtime-test-security-key|rawToolManifest|rawMcpServerConfig|Authorization|headers|credentials|apiKey|token|secret|baseUrl|endpoint|providerApiKey|secretRef/i);
    expect(JSON.stringify(response.body)).not.toMatch(
      /runtime-test-security-key|127\.0\.0\.1:8091|rawToolManifest|rawMcpServerConfig|Authorization|"headers"|"credentials"|"apiKey"|"token"|"secret"|"baseUrl"|"endpoint"|"providerApiKey"|"secretRef"/i,
    );
  });

  it('fails closed without an HTTP call when agno_http is selected but disabled', async () => {
    configureRuntime({
      RUNTIME_PROVIDER: 'agno_http',
      AGNO_RUNTIME_HTTP_ENABLED: false,
      AGNO_RUNTIME_HTTP_BASE_URL: 'http://127.0.0.1:8091',
    });
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/runs`)
      .set('Cookie', [sessionCookie()])
      .send({ mode: 'sandbox', input: 'Do not fall back to another runtime.' })
      .expect(201);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(response.body.data.status).toBe('failed');
    expect(response.body.data.errorCode).toBe('RUNTIME_UNAVAILABLE');
    expect(response.body.data.metadata.runtime.provider).toBe('agno_http');
  });

  it('persists a safe failure when the selected HTTP runtime is unavailable', async () => {
    configureRuntime({
      RUNTIME_PROVIDER: 'agno_http',
      AGNO_RUNTIME_HTTP_ENABLED: true,
      AGNO_RUNTIME_HTTP_BASE_URL: 'http://127.0.0.1:8091',
    });
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new TypeError('connection details must not escape');
    }));

    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/runs`)
      .set('Cookie', [sessionCookie()])
      .send({ mode: 'sandbox', input: 'Fail closed on network errors.' })
      .expect(201);

    expect(response.body.data.status).toBe('failed');
    expect(response.body.data.errorCode).toBe('RUNTIME_UNAVAILABLE');
    expect(response.body.data.errorMessage).toBe('Agno HTTP runtime is unavailable.');
    expect(JSON.stringify(response.body)).not.toMatch(/connection details|127\.0\.0\.1:8091|baseUrl|stack/i);
  });

  it('fails closed when the HTTP runtime returns an invalid response', async () => {
    configureRuntime({
      RUNTIME_PROVIDER: 'agno_http',
      AGNO_RUNTIME_HTTP_ENABLED: true,
      AGNO_RUNTIME_HTTP_BASE_URL: 'http://127.0.0.1:8091',
    });
    vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(
      url.endsWith('/health') ? runtimeHealthResponse() : { rawResponse: 'must not be persisted' },
    ), { status: 200 })));

    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/runs`)
      .set('Cookie', [sessionCookie()])
      .send({ mode: 'sandbox', input: 'Reject an invalid runtime response.' })
      .expect(201);

    expect(response.body.data.status).toBe('failed');
    expect(response.body.data.errorCode).toBe('RUNTIME_INVALID_RESPONSE');
    expect(JSON.stringify(response.body)).not.toContain('must not be persisted');
  });

  it('maps a runtime policy block to a controlled blocked AgentRun', async () => {
    configureRuntime({
      RUNTIME_PROVIDER: 'agno_http',
      AGNO_RUNTIME_HTTP_ENABLED: true,
      AGNO_RUNTIME_HTTP_BASE_URL: 'http://127.0.0.1:8091',
    });
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/health')) {
        return new Response(JSON.stringify(runtimeHealthResponse()), { status: 200 });
      }
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) as unknown : undefined;
      return new Response(JSON.stringify(runtimeExecuteResponse(body, 'blocked')), { status: 403 });
    }));

    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/runs`)
      .set('Cookie', [sessionCookie()])
      .send({ mode: 'sandbox', input: 'Respect runtime policy.' })
      .expect(201);

    expect(response.body.data.status).toBe('blocked');
    expect(response.body.data.blockedAt).toBeTruthy();
    expect(response.body.data.errorCode).toBe('RUNTIME_POLICY_BLOCKED');
    expect(response.body.data.events).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'agno.request_failed', status: 'blocked' }),
      expect.objectContaining({ type: 'runtime.run_failed', status: 'blocked' }),
    ]));
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'runtime_execution_blocked' }));
  });
  it('fails closed without an external call when OpenAI is allowed by policy but disabled globally', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    vi.spyOn(llmService, 'generateForRuntime').mockResolvedValueOnce({
      provider: 'openai',
      status: 'blocked',
      message: 'OpenAI provider is disabled by configuration.',
      model: 'gpt-4o-mini',
      inputHash: 'a'.repeat(64),
      latencyMs: 0,
      errorCode: 'LLM_PROVIDER_EXECUTION_BLOCKED',
      errorMessage: 'OpenAI provider is disabled by configuration.',
      metadata: {
        provider: 'openai',
        providerStatus: 'disabled',
        externalProviderCalled: false,
        failedClosed: true,
      },
    });
    mocks.agentRunsRepository.getExecutionPolicy.mockResolvedValueOnce(executionPolicyFixture({
      executionMode: 'draft_test',
      allowExternalLlmProviders: true,
      allowedLlmProviders: ['openai'],
      defaultLlmProvider: 'openai',
      allowDraftTesting: true,
    }));

    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/runs`)
      .set('Cookie', [sessionCookie()])
      .send({
        mode: 'draft_test',
        input: 'Validate governed OpenAI fail-closed behavior.',
        source: 'api-test',
      })
      .expect(201);

    expect(response.body.data.status).toBe('blocked');
    expect(response.body.data.completedAt).toBeNull();
    expect(response.body.data.blockedAt).toBeTruthy();
    expect(response.body.data.metadata.runtime.adapterMetadata).toEqual(expect.objectContaining({
      llmProvider: 'openai',
      externalProviderCalled: false,
      llmSelectionReason: 'assistant_policy_opt_in',
      llm: expect.objectContaining({
        provider: 'openai',
        externalProviderCalled: false,
        failedClosed: true,
      }),
    }));
    expect(response.body.data.events).toEqual(expect.arrayContaining([
      expect.objectContaining({
        type: 'llm.generation_blocked',
        status: 'blocked',
        metadata: expect.objectContaining({
          llmProvider: 'openai',
          externalProviderCalled: false,
          reason: 'assistant_policy_opt_in',
        }),
      }),
    ]));
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'runtime_execution_blocked' }));
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'agent_run_blocked' }));
    expect(mocks.recordAuditEvent).not.toHaveBeenCalledWith(expect.objectContaining({ action: 'agent_run_completed' }));
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('creates a blocked run when precheck rejects execution', async () => {
    mocks.agentRunsRepository.getExecutionPolicy.mockResolvedValueOnce(executionPolicyFixture({ sandboxEnabled: false }));

    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/runs`)
      .set('Cookie', [sessionCookie()])
      .send({ mode: 'sandbox', input: 'Try to run while sandbox is disabled.' })
      .expect(201);

    expect(response.body.data.status).toBe('blocked');
    expect(response.body.data.errorCode).toBe('SANDBOX_DISABLED');
    expect(response.body.data.precheckSnapshot.canExecute).toBe(false);
    expect(mocks.agentRunsRepository.getRuntimeContextSummary).not.toHaveBeenCalled();
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'runtime_execution_blocked' }));
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'agent_run_blocked' }));
  });

  it('records published mode as blocked when there is no active publication', async () => {
    mocks.agentRunsRepository.findAssistantForRun.mockResolvedValueOnce(assistantFixture('draft'));

    const response = await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/runs`)
      .set('Cookie', [sessionCookie()])
      .send({ mode: 'published', input: 'Run the published version.' })
      .expect(201);

    expect(response.body.data.status).toBe('blocked');
    expect(response.body.data.precheckSnapshot.reasons.map((reason: { code: string }) => reason.code)).toContain('ASSISTANT_NOT_PUBLISHED');
  });

  it('lists runs for an assistant with pagination metadata', async () => {
    const response = await request(createApp())
      .get(`/api/v1/assistants/${assistantId}/runs?page=1&perPage=10`)
      .set('Cookie', [sessionCookie()])
      .expect(200);

    expect(response.body.data).toHaveLength(1);
    expect(response.body.pagination.total).toBe(1);
    expect(mocks.agentRunsRepository.listByAssistant).toHaveBeenCalled();
  });

  it('lists runs across accessible workspaces', async () => {
    const response = await request(createApp())
      .get('/api/v1/agent-runs?status=completed')
      .set('Cookie', [sessionCookie()])
      .expect(200);

    expect(response.body.data).toHaveLength(1);
    expect(response.body.data[0].status).toBe('completed');
    expect(mocks.agentRunsRepository.list).toHaveBeenCalled();
  });

  it('returns run detail and events', async () => {
    const detailResponse = await request(createApp())
      .get(`/api/v1/agent-runs/${runId}`)
      .set('Cookie', [sessionCookie()])
      .expect(200);

    const eventsResponse = await request(createApp())
      .get(`/api/v1/agent-runs/${runId}/events`)
      .set('Cookie', [sessionCookie()])
      .expect(200);

    expect(detailResponse.body.data.id).toBe(runId);
    expect(eventsResponse.body.data.map((event: { type: string }) => event.type)).toEqual(['run.requested', 'run.completed']);
  });

  it('cancels a cancellable run', async () => {
    mocks.agentRunsRepository.findById
      .mockResolvedValueOnce(runFixture({ status: 'running', completedAt: null }))
      .mockResolvedValueOnce(runFixture({ status: 'cancelled', completedAt: null, cancelledAt: new Date('2026-06-11T11:05:00.000Z') }));

    const response = await request(createApp())
      .post(`/api/v1/agent-runs/${runId}/cancel`)
      .set('Cookie', [sessionCookie()])
      .expect(200);

    expect(response.body.data.status).toBe('cancelled');
    expect(mocks.agentRunsRepository.updateRun).toHaveBeenCalledWith(runId, expect.objectContaining({ status: 'cancelled' }));
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'agent_run_cancelled' }));
  });

  it('rejects cancellation once the run is terminal', async () => {
    mocks.agentRunsRepository.findById.mockResolvedValueOnce(runFixture({ status: 'completed' }));

    const response = await request(createApp())
      .post(`/api/v1/agent-runs/${runId}/cancel`)
      .set('Cookie', [sessionCookie()])
      .expect(409);

    expect(response.body.code).toBe('RUN_NOT_CANCELLABLE');
  });

  it('protects create, validates payloads and returns structured 404', async () => {
    await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/runs`)
      .send({ mode: 'sandbox', input: 'No session.' })
      .expect(401);

    await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/runs`)
      .set('Cookie', [sessionCookie({ ...testUser, permissions: ['assistants.read'] })])
      .send({ mode: 'sandbox', input: 'No permission.' })
      .expect(403);

    await request(createApp())
      .post(`/api/v1/assistants/${assistantId}/runs`)
      .set('Cookie', [sessionCookie()])
      .send({ mode: 'sandbox', input: '' })
      .expect(422);

    mocks.agentRunsRepository.findById.mockResolvedValueOnce(null);
    const response = await request(createApp())
      .get(`/api/v1/agent-runs/${runId}`)
      .set('Cookie', [sessionCookie()])
      .expect(404);

    expect(response.body.code).toBe('AGENT_RUN_NOT_FOUND');
  });
});

function runtimeHealthResponse() {
  return {
    provider: 'agno',
    protocolVersion: assistantRuntimeSpecVersionV1,
    status: 'healthy',
    checkedAt: '2026-07-01T12:00:00.000Z',
    message: 'Runtime ready.',
  };
}

function runtimeExecuteResponse(
  requestBody: unknown,
  status: 'succeeded' | 'blocked' = 'succeeded',
  outputMetadata: Record<string, unknown> = {},
  usageMetadata: Record<string, unknown> = {},
) {
  const request = runtimeExecuteRequestV1Schema.parse(requestBody);
  const trace = request.assistantRuntimeSpec.trace;
  return {
    specVersion: runtimeExecuteResponseSpecVersionV1,
    trace: {
      traceId: trace.traceId,
      runId: trace.runId,
    },
    status,
    output: status === 'succeeded'
      ? {
        text: 'Runtime HTTP response through the Orchestra control plane.',
        format: 'text',
        metadata: { mode: 'sandbox', externalProviderCalled: false, ...outputMetadata },
      }
      : undefined,
    usage: status === 'succeeded'
      ? { inputTokens: 3, outputTokens: 7, totalTokens: 10, latencyMs: 2, ...usageMetadata }
      : undefined,
    events: [
      ...(request.assistantRuntimeSpec.rag.sources.length > 0
        ? [{
          eventId: 'runtime-event-rag-1',
          traceId: trace.traceId,
          runId: trace.runId,
          type: 'rag.context.attached' as const,
          timestamp: '2026-07-01T12:00:00.000Z',
          status: 'completed' as const,
          metadata: {
            ragMode: request.assistantRuntimeSpec.rag.mode,
            ragSourceCount: request.assistantRuntimeSpec.rag.sources.length,
          },
        }]
        : []),
      ...(request.assistantRuntimeSpec.tools.descriptors.length > 0
        ? [{
          eventId: 'runtime-event-tools-1',
          traceId: trace.traceId,
          runId: trace.runId,
          type: 'tool.descriptors.attached' as const,
          timestamp: '2026-07-01T12:00:00.000Z',
          status: 'completed' as const,
          metadata: {
            toolMode: request.assistantRuntimeSpec.tools.mode,
            toolDescriptorCount: request.assistantRuntimeSpec.tools.descriptors.length,
            maxToolCalls: request.assistantRuntimeSpec.policy.maxToolCalls,
          },
        }]
        : []),
      {
        eventId: 'runtime-event-1',
        traceId: trace.traceId,
        runId: trace.runId,
        type: status === 'succeeded' ? 'run.completed' : 'run.failed',
        timestamp: '2026-07-01T12:00:00.000Z',
        status: status === 'succeeded' ? 'completed' : 'blocked',
        metadata: { mode: 'sandbox' },
      },
    ],
    error: status === 'blocked'
      ? {
        code: 'RUNTIME_POLICY_BLOCKED',
        message: 'Runtime policy blocked this execution.',
        retryable: false,
        httpStatus: 403,
      }
      : undefined,
  };
}
