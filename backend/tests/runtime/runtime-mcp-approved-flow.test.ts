import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../../src/config/env';
import { prisma } from '../../src/infrastructure/prisma/prisma.service';
import { agentRunsRepository } from '../../src/modules/agent-runs/agent-runs.repository';
import { agentRunsService } from '../../src/modules/agent-runs/agent-runs.service';
import { mcpExecutionApprovalService as approvals } from '../../src/modules/mcp/mcp-execution-approval.service';
import { mcpExecutionApprovalRepository } from '../../src/modules/mcp/mcp-execution-approval.repository';
import { mcpRepository } from '../../src/modules/mcp/mcp.repository';
import { mcpService } from '../../src/modules/mcp/mcp.service';
import { McpRemoteClient } from '../../src/modules/mcp/remote/mcp-remote.client';
import { corporateReadonlyInputSchema, corporateReadonlyOutputSchema } from '../../src/modules/mcp/remote/corporate-readonly/corporate-readonly.transport';
import { buildRuntimeExecutionContext } from '../../src/modules/runtime/runtime.context';
import { buildAssistantRuntimeSpecV1 } from '../../src/modules/runtime/runtime.assistant-spec.builder';
import { createRuntimeToolGatewayService, runtimeToolGatewayService } from '../../src/modules/runtime/runtime.tool-gateway.service';
import type { RuntimeExecutionContext, RuntimeExecutionResult } from '../../src/modules/runtime/runtime.types';
import type { AssistantRuntimeSpecV1, RuntimeToolGatewayResponse } from '../../src/modules/runtime/runtime-contract.types';
import { runtimeToolGatewayRequestSchema } from '../../src/modules/runtime/runtime-contract.schema';

// Opt-in PostgreSQL integration. Use only an empty disposable database initialized
// with the repository schema. No MCP/Agno/LLM network is used by this suite.
const mocks = vi.hoisted(() => ({ executeRuntime: vi.fn(), transport: vi.fn(), resolveHost: vi.fn() }));
vi.mock('../../src/infrastructure/prisma/prisma.service', async () => {
  const { PrismaClient: Client } = await import('@prisma/client');
  return { prisma: new Client({ datasourceUrl: process.env.MCP_APPROVAL_TEST_DATABASE_URL }) };
});
vi.mock('../../src/modules/runtime/runtime.service', () => ({
  runtimeService: { health: vi.fn(async () => ({ status: 'healthy' })), execute: mocks.executeRuntime },
}));
vi.mock('../../src/modules/mcp/remote/mcp-remote-transport.factory', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../src/modules/mcp/remote/mcp-remote-transport.factory')>(),
  createGovernedMcpRemoteTransport: () => ({ executeReadonlyTool: mocks.transport }),
}));
vi.mock('node:dns/promises', () => ({ lookup: mocks.resolveHost }));

const originalEnv = { ...env };
const requestContext = { requestId: 'req-approved-flow' };
const inputSchema = { type: 'object', properties: { query: { type: 'string', maxLength: 120 } }, required: ['query'] };
const closedBinding = { isEnabled: false, mode: 'disabled', requiresApprovalOverride: true } as const;
const databaseUrl = process.env.MCP_APPROVAL_TEST_DATABASE_URL;
const secondConnection = new PrismaClient({ datasourceUrl: databaseUrl });
const activeRunIds: string[] = [];
let scope: { tenantId: string; workspaceId: string; assistantId: string; assistantVersionId: string; mcpServerId: string; mcpToolId: string; assistantMcpBindingId: string; actorUserId: string };
let publicationId: string;
let approverId: string;
let testTenantId: string | undefined;
let user: Parameters<typeof agentRunsService.createForAssistant>[2];
let lastSpec: AssistantRuntimeSpecV1;
let lastResponse: RuntimeToolGatewayResponse | undefined;

async function approve() {
  const pending = await approvals.create(scope.assistantId, { mcpToolId: scope.mcpToolId }, user, requestContext);
  await approvals.approve(scope.assistantId, pending.id, {}, { ...user, id: approverId }, requestContext);
  return pending.id;
}

async function start(approvalId?: string, agentRunId = randomUUID()) {
  const grant = approvalId ? await approvals.claimForAgentRun({ ...scope, approvalId, agentRunId, context: requestContext }) : null;
  const assistant = (await agentRunsRepository.findAssistantForRun(scope.assistantId, scope.tenantId, [scope.workspaceId]))!;
  const run = await agentRunsRepository.createRun({
    id: agentRunId, ...scope, assistantPublicationId: publicationId,
    requestedById: user.id, mode: 'published', status: 'running', source: 'manual',
    traceId: `trace_${agentRunId}`, requestId: requestContext.requestId, events: [],
  });
  const context = await buildRuntimeExecutionContext({
    ...scope, assistant, userId: user.id, runId: run.id, traceId: run.traceId,
    requestId: requestContext.requestId, assistantPublicationId: publicationId,
    executionMode: 'published', provider: 'agno_http', input: 'Read status.',
    executionPolicy: assistant.executionPolicy!,
    precheckSnapshot: { canExecute: true, mode: 'published', reasons: [], requestId: requestContext.requestId },
    mcpExecutionApproval: grant ? { ...grant, status: 'claimed', claimedByAgentRunId: run.id, expiresAt: grant.expiresAt! } : undefined,
  });
  const spec = buildAssistantRuntimeSpecV1({ context, timeoutMs: 15_000 });
  activeRunIds.push(run.id);
  return { run, grant, context, spec };
}

function activate(spec: AssistantRuntimeSpecV1, service = runtimeToolGatewayService) {
  service.activateRun(spec, { provider: 'agno_http', assistantPublicationId: publicationId });
}

function call(spec: AssistantRuntimeSpecV1, sequence = 1, service = runtimeToolGatewayService, args = { query: 'status' }) {
  return service.execute({
    agentRunId: spec.trace.runId, runtimeTraceId: spec.trace.traceId, assistantId: scope.assistantId,
    toolId: scope.mcpToolId, toolCallId: `call-${sequence}`, sequence, arguments: args,
  }, requestContext);
}

function forgeDescriptor(spec: AssistantRuntimeSpecV1) {
  spec.tools = {
    enabled: true, mode: 'gateway', descriptors: [{
      toolId: scope.mcpToolId, name: 'status.read', riskLevel: 'low', approvalRequired: false,
      inputSchema, metadata: { bindingId: scope.assistantMcpBindingId, source: 'orchestra_mcp_catalog' },
      gatewayRef: { type: 'orchestra_tool_gateway', action: 'mcp.tool.execute' },
    }],
  };
  spec.policy.maxToolCalls = 2;
}

describe.runIf(Boolean(databaseUrl))('approved MCP flow with PostgreSQL and simulated transport', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    Object.assign(env, originalEnv, {
      RUNTIME_PROVIDER: 'agno_http', AGNO_RUNTIME_HTTP_ENABLED: true,
      AGNO_RUNTIME_HTTP_BASE_URL: 'http://127.0.0.1:1', AGNO_RUNTIME_HTTP_REQUIRE_SECURITY_KEY: false,
      AGNO_RUNTIME_HTTP_TOOLS_ENABLED: true, AGNO_RUNTIME_HTTP_TOOL_GATEWAY_ENABLED: true,
      AGNO_RUNTIME_HTTP_MAX_TOOL_CALLS: 2, AGNO_RUNTIME_HTTP_RAG_CONTEXT_ENABLED: false,
      MCP_REMOTE_ENABLED: true, MCP_REMOTE_EXECUTION_ENABLED: true, MCP_REMOTE_READONLY_ENABLED: true,
      MCP_REMOTE_ALLOW_WRITE_TOOLS: false, MCP_REMOTE_EGRESS_ALLOWLIST: 'https://mcp.example.test',
    });
    const tenant = await prisma.tenant.create({ data: { name: 'MCP test', slug: randomUUID() } });
    testTenantId = tenant.id;
    const workspace = await prisma.workspace.create({ data: { tenantId: tenant.id, name: 'Test', slug: 'test' } });
    const actor = await prisma.user.create({ data: { tenantId: tenant.id, name: 'Executor', email: `${randomUUID()}@example.test` } });
    const approver = await prisma.user.create({ data: { tenantId: tenant.id, name: 'Approver', email: `${randomUUID()}@example.test` } });
    approverId = approver.id;
    user = { id: actor.id, name: actor.name, email: actor.email, tenant, workspaces: [workspace], roles: [],
      permissions: ['agent_runs.create', 'execution.precheck', 'execution.run_published', 'execution.run_sandbox'] };
    const assistant = await prisma.assistant.create({ data: {
      tenantId: tenant.id, workspaceId: workspace.id, name: 'Test', status: 'published', createdById: actor.id,
    } });
    const version = await prisma.assistantVersion.create({ data: {
      assistantId: assistant.id, version: '1', displayName: 'Test', createdById: actor.id,
    } });
    const common = { tenantId: tenant.id, workspaceId: workspace.id };
    const publication = await prisma.assistantPublication.create({ data: {
      ...common, assistantId: assistant.id, assistantVersionId: version.id, publishedById: actor.id,
    } });
    publicationId = publication.id;
    await prisma.assistantExecutionPolicy.create({ data: {
      ...common, assistantId: assistant.id, allowPublishedExecution: true, isExecutionEnabled: true,
    } });
    const server = await prisma.mcpServer.create({ data: {
      ...common, name: 'Test remote', serverType: 'remote', status: 'active', trustLevel: 'trusted', riskLevel: 'low',
      baseUrl: 'https://mcp.example.test',
    } });
    const entry = await prisma.mcpRemoteCatalogEntry.create({ data: {
      ...common, mcpServerId: server.id, externalName: 'status.read', displayName: 'Status read',
      lifecycleStatus: 'approved_for_catalog', riskLevel: 'low', approvedAt: new Date(), approvedByUserId: approver.id,
      inputSchema, specHash: 'a'.repeat(64), catalogHash: 'b'.repeat(64), snapshotHash: 'c'.repeat(64),
      snapshotId: 'snapshot-test', lastPlanId: 'plan-test', lastPlanHash: 'd'.repeat(64),
      lastApplyId: 'apply-test', lastApplyHash: 'e'.repeat(64),
    } });
    const materialized = await mcpService.materializeRemoteCatalogEntry(entry.id, user, requestContext);
    const toolId = materialized.mcpTool.id;
    const binding = await mcpService.createBinding(assistant.id, {
      mcpServerId: server.id, mcpToolId: toolId, ...closedBinding,
    }, user, requestContext);
    expect(binding).toMatchObject(closedBinding);
    await mcpService.updateBinding(assistant.id, binding.id, {}, user, requestContext);
    // Explicit fixture-only tool/policy opt-in. The run grant only exempts the
    // binding; it must never override a disabled tool or a closed tool policy.
    await prisma.mcpTool.update({ where: { id: toolId }, data: { isEnabled: true } });
    await prisma.mcpToolPolicy.updateMany({ where: { mcpToolId: toolId }, data: {
      allowRuntimeExecution: true, sandboxOnly: false, blockedByDefault: false,
    } });
    scope = { ...common, assistantId: assistant.id, assistantVersionId: version.id, mcpServerId: server.id,
      mcpToolId: toolId, assistantMcpBindingId: binding.id, actorUserId: actor.id };
    mocks.resolveHost.mockResolvedValue([{ address: '203.0.113.10', family: 4 }]);
    mocks.transport.mockImplementation(async (input) => {
      // A separate database connection observes committed consumption before
      // the external boundary is entered, including its tool-call correlation.
      const consumed = await secondConnection.mcpExecutionApproval.findFirstOrThrow({
        where: { consumedByToolCallId: input.executionId },
      });
      expect(consumed.status).toBe('consumed');
      expect(consumed.consumedAt).not.toBeNull();
      return { content: '{"status":"ok"}', responseBytes: 15, simulated: true };
    });
    lastResponse = undefined;
    mocks.executeRuntime.mockImplementation(async (context: RuntimeExecutionContext): Promise<RuntimeExecutionResult> => {
      lastSpec = buildAssistantRuntimeSpecV1({ context, timeoutMs: 15_000 });
      if (lastSpec.tools.enabled) lastResponse = await call(lastSpec);
      return { provider: 'agno_http', status: lastResponse?.status === 'blocked' ? 'blocked' : 'completed',
        message: 'Simulated runtime completed.', events: [] };
    });
  }, 30_000);

  afterEach(async () => {
    for (const id of activeRunIds.splice(0)) runtimeToolGatewayService.deactivateRun(id);
    Object.assign(env, originalEnv);
    // Delete only this test's generated tenant; never truncate a shared database.
    if (testTenantId) {
      await prisma.assistant.deleteMany({ where: { tenantId: testTenantId } });
      await prisma.tenant.delete({ where: { id: testTenantId } });
      testTenantId = undefined;
    }
  });
  afterAll(async () => { await Promise.all([prisma.$disconnect(), secondConnection.$disconnect()]); });

  it.each([false, true])('runs materialized binding -> AgentRun -> descriptor -> gateway -> transport (cached summary=%s)', async (ragEnabled) => {
    env.AGNO_RUNTIME_HTTP_RAG_CONTEXT_ENABLED = ragEnabled;
    const approvalId = await approve();
    const run = await agentRunsService.createForAssistant(scope.assistantId, {
      mode: 'published', source: 'manual', input: 'Quantos estados tem o Brasil?', mcpExecutionApprovalId: approvalId,
    }, user, requestContext);
    expect(run.status).toBe('completed');
    expect(lastResponse?.status).toBe('succeeded');
    expect(lastSpec.tools.descriptors).toHaveLength(1);
    expect(JSON.stringify(lastSpec)).not.toContain(approvalId);
    expect(JSON.stringify(lastSpec)).not.toContain(approverId);
    expect(JSON.stringify(lastSpec)).not.toMatch(/requestedById|decidedBy|expiresAt|claimedBy/);
    const consumed = await prisma.mcpExecutionApproval.findUniqueOrThrow({ where: { id: approvalId } });
    const callRecord = await prisma.mcpToolCall.findUniqueOrThrow({ where: { id: consumed.consumedByToolCallId! } });
    expect(callRecord).toMatchObject({ agentRunId: run.id, status: 'completed', assistantMcpBindingId: scope.assistantMcpBindingId });
    expect(await prisma.assistantMcpBinding.findUnique({ where: { id: scope.assistantMcpBindingId } })).toMatchObject(closedBinding);
    const audits = await prisma.auditLog.findMany({ where: { entityId: approvalId } });
    expect(audits.map((a) => a.action)).toEqual(expect.arrayContaining([
      'mcp_execution_approval_requested', 'mcp_execution_approval_approved', 'mcp_execution_approval_claimed', 'mcp_execution_approval_consumed',
    ]));
    expect(mocks.transport).toHaveBeenCalledOnce();
  });

  it('keeps generic execution and descriptors closed without a grant, even with forged approval flags', async () => {
    const { spec } = await start();
    expect(spec.tools.descriptors).toEqual([]);
    const precheck = await mcpService.precheckSandboxExecution(scope.assistantId, { mcpToolId: scope.mcpToolId, mode: 'sandbox' }, user, requestContext);
    expect(precheck.canExecute).toBe(false);
    expect(runtimeToolGatewayRequestSchema.safeParse({
      agentRunId: spec.trace.runId, runtimeTraceId: spec.trace.traceId, assistantId: scope.assistantId,
      toolId: scope.mcpToolId, toolCallId: 'forged', sequence: 1, arguments: { query: 'status' },
      approvalRequired: false, metadata: { approvalSatisfiedForRun: true },
    }).success).toBe(false);
    forgeDescriptor(spec);
    activate(spec);
    expect((await call(spec)).status).toBe('blocked');
    expect(mocks.transport).not.toHaveBeenCalled();
  });

  it.each(['pending', 'expired', 'cancelled', 'rejected', 'consumed'] as const)('rejects %s approvals at claim', async (status) => {
    const id = await approve();
    await prisma.mcpExecutionApproval.update({ where: { id }, data: { status } });
    const result = await approvals.claimForAgentRun({ ...scope, approvalId: id, agentRunId: randomUUID(), context: requestContext });
    expect(result).toBeNull();
  });

  it('rejects a nonexistent approval', async () => {
    expect(await approvals.claimForAgentRun({ ...scope, approvalId: randomUUID(), agentRunId: randomUUID(), context: requestContext })).toBeNull();
  });

  it.each(['tenantId', 'workspaceId', 'assistantId', 'assistantVersionId', 'mcpServerId', 'mcpToolId', 'assistantMcpBindingId', 'actorUserId'] as const)(
    'enforces %s in atomic claim, gateway lookup and consumption', async (field) => {
      const approvalId = await approve();
      const approval = await prisma.mcpExecutionApproval.findUniqueOrThrow({ where: { id: approvalId } });
      const agentRunId = randomUUID();
      const mismatch = { ...scope, [field]: randomUUID(), approvalId, agentRunId, bindingValidAt: approval.createdAt, now: new Date() };
      expect(await mcpExecutionApprovalRepository.claim(mismatch)).toBeNull();
      expect(await approvals.claimForAgentRun({ ...scope, approvalId, agentRunId, context: requestContext })).not.toBeNull();
      expect(await approvals.validateClaimedForGateway({ ...mismatch, context: requestContext })).toBeNull();
      expect(await mcpExecutionApprovalRepository.consume({ ...mismatch, toolCallId: randomUUID() })).toBeNull();
    },
  );

  it('lets exactly one concurrent run claim a grant in PostgreSQL', async () => {
    const approvalId = await approve();
    const results = await Promise.all(Array.from({ length: 8 }, () => approvals.claimForAgentRun({
      ...scope, approvalId, agentRunId: randomUUID(), context: requestContext,
    })));
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await approvals.claimForAgentRun({ ...scope, approvalId, agentRunId: randomUUID(), context: requestContext })).toBeNull();
  });

  it('lets exactly one concurrent consumption commit in PostgreSQL', async () => {
    const { run } = await start(await approve());
    const results = await Promise.all(Array.from({ length: 8 }, () => approvals.consumeForGateway({
      ...scope, agentRunId: run.id, toolCallId: randomUUID(), context: requestContext,
    })));
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it('rejects a grant from another run and consumes only once for distinct callbacks', async () => {
    const approvalId = await approve();
    const first = await start(approvalId);
    const other = await start();
    forgeDescriptor(other.spec);
    activate(other.spec);
    expect((await call(other.spec)).status).toBe('blocked');
    activate(first.spec);
    const [one, replay] = await Promise.all([call(first.spec), call(first.spec)]);
    expect(one.status).toBe('succeeded');
    expect(replay).toEqual(one);
    expect((await call(first.spec, 2)).status).toBe('blocked');
    expect(mocks.transport).toHaveBeenCalledOnce();
  });

  it.each(['expiry', 'cancel', 'binding removal', 'tool policy', 'run cancellation', 'executor'] as const)(
    'revalidates %s after asynchronous egress resolution and before transport', async (change) => {
      const approvalId = await approve();
      const { spec, run } = await start(approvalId);
      mocks.resolveHost.mockImplementation(async () => {
        if (change === 'expiry') await prisma.mcpExecutionApproval.update({ where: { id: approvalId }, data: { expiresAt: new Date(Date.now() - 1) } });
        if (change === 'cancel') await prisma.mcpExecutionApproval.update({ where: { id: approvalId }, data: { status: 'cancelled' } });
        if (change === 'binding removal') await mcpService.removeBinding(scope.assistantId, scope.assistantMcpBindingId, user, requestContext);
        if (change === 'tool policy') await prisma.mcpToolPolicy.updateMany({ where: { mcpToolId: scope.mcpToolId }, data: { blockedByDefault: true } });
        if (change === 'run cancellation') await prisma.agentRun.update({ where: { id: run.id }, data: { status: 'cancelled' } });
        if (change === 'executor') await prisma.agentRun.update({ where: { id: run.id }, data: { requestedById: approverId } });
        return [{ address: '203.0.113.10', family: 4 }];
      });
      activate(spec);
      expect((await call(spec)).status).toBe('blocked');
      expect(mocks.transport).not.toHaveBeenCalled();
      expect(await prisma.mcpExecutionApproval.findUnique({ where: { id: approvalId } })).toMatchObject({ consumedAt: null });
    },
  );

  it.each(['tool disabled', 'policy', 'risk', 'readOnly', 'untrusted', 'archived', 'invalid binding', 'schema', 'allowlist', 'configuration', 'secret'] as const)(
    'blocks %s with a valid grant', async (change) => {
      const approvalId = await approve();
      const { spec } = await start(approvalId);
      if (change === 'tool disabled') await prisma.mcpTool.update({ where: { id: scope.mcpToolId }, data: { isEnabled: false } });
      if (change === 'policy') await prisma.mcpToolPolicy.updateMany({ where: { mcpToolId: scope.mcpToolId }, data: { allowRuntimeExecution: false } });
      if (change === 'risk') await prisma.mcpTool.update({ where: { id: scope.mcpToolId }, data: { riskLevel: 'high' } });
      if (change === 'readOnly') await prisma.mcpTool.update({ where: { id: scope.mcpToolId }, data: { metadata: { readOnly: false } } });
      if (change === 'untrusted') await prisma.mcpServer.update({ where: { id: scope.mcpServerId }, data: { trustLevel: 'restricted' } });
      if (change === 'archived') await prisma.mcpServer.update({ where: { id: scope.mcpServerId }, data: { status: 'archived' } });
      if (change === 'invalid binding') await prisma.assistantMcpBinding.update({ where: { id: scope.assistantMcpBindingId }, data: { mode: 'enabled_placeholder' } });
      if (change === 'allowlist') env.MCP_REMOTE_EGRESS_ALLOWLIST = '';
      if (change === 'configuration') env.MCP_REMOTE_EXECUTION_ENABLED = false;
      if (change === 'secret') await prisma.mcpServer.update({ where: { id: scope.mcpServerId }, data: { authType: 'bearer', secretRef: null } });
      activate(spec);
      expect((await call(spec, 1, runtimeToolGatewayService, { query: change === 'schema' ? 'x'.repeat(121) : 'status' })).status).toBe('blocked');
      expect(mocks.transport).not.toHaveBeenCalled();
    },
  );

  it('keeps materialized tool and closed policy blocked at claim despite approval', async () => {
    await prisma.mcpTool.update({ where: { id: scope.mcpToolId }, data: { isEnabled: false } });
    await prisma.mcpToolPolicy.updateMany({ where: { mcpToolId: scope.mcpToolId }, data: { allowRuntimeExecution: false, sandboxOnly: true, blockedByDefault: true } });
    const approvalId = await approve();
    expect(await approvals.claimForAgentRun({ ...scope, approvalId, agentRunId: randomUUID(), context: requestContext })).toBeNull();
    expect(mocks.transport).not.toHaveBeenCalled();
  });

  it('fails closed with the default unconfigured transport and never restores consumption', async () => {
    const { spec, grant } = await start(await approve());
    const service = createRuntimeToolGatewayService({ createRemoteClient: (options, config) => new McpRemoteClient(options, config) });
    activate(spec, service);
    expect((await call(spec, 1, service)).status).toBe('blocked');
    expect(await prisma.mcpExecutionApproval.findUnique({ where: { id: grant!.id } })).toMatchObject({ status: 'consumed' });
    expect((await call(spec, 2, service)).status).toBe('blocked');
    expect(mocks.transport).not.toHaveBeenCalled();
  });

  function revocationInput(target: 'server' | 'tool', id: string) {
    return { target, id, tenantId: scope.tenantId, workspaceIds: [scope.workspaceId],
      actorUserId: user.id, requestId: requestContext.requestId, reasonHash: 'f'.repeat(64), reasonLength: 24 };
  }

  it('revokes a tool atomically, cancels pending and approved grants, and expires claimed grants', async () => {
    const pending = await approvals.create(scope.assistantId, { mcpToolId: scope.mcpToolId }, user, requestContext);
    const approved = await approve();
    const claimed = await approve();
    const { spec } = await start(claimed);
    const result = await mcpRepository.revokeRemoteGovernance(revocationInput('tool', scope.mcpToolId));
    expect(result).toMatchObject({ status: 'revoked', counts: { tools: 1, policies: 1, bindings: 1, cancelledApprovals: 2, expiredClaims: 1 } });
    expect(await secondConnection.mcpTool.findUnique({ where: { id: scope.mcpToolId } })).toMatchObject({ isEnabled: false, requiresApproval: true });
    expect(await secondConnection.mcpToolPolicy.findFirst({ where: { mcpToolId: scope.mcpToolId } })).toMatchObject({ allowRuntimeExecution: false, sandboxOnly: true, blockedByDefault: true });
    expect(await secondConnection.assistantMcpBinding.findUnique({ where: { id: scope.assistantMcpBindingId } })).toMatchObject(closedBinding);
    for (const [id, status] of [[pending.id, 'cancelled'], [approved, 'cancelled'], [claimed, 'expired']]) {
      expect(await secondConnection.mcpExecutionApproval.findUnique({ where: { id } })).toMatchObject({ status });
      expect(await secondConnection.auditLog.count({ where: { entityId: id, action: 'mcp_execution_approval_invalidated_by_governance' } })).toBe(1);
    }
    activate(spec);
    expect((await call(spec)).status).toBe('blocked');
    expect(mocks.transport).not.toHaveBeenCalled();
  });

  it('revokes server classification without changing its destination and closes its tools', async () => {
    const approvalId = await approve();
    const result = await mcpRepository.revokeRemoteGovernance(revocationInput('server', scope.mcpServerId));
    expect(result).toMatchObject({ status: 'revoked', counts: { tools: 1, cancelledApprovals: 1 } });
    expect(await secondConnection.mcpServer.findUnique({ where: { id: scope.mcpServerId } })).toMatchObject({
      trustLevel: 'restricted', riskLevel: 'medium', baseUrl: 'https://mcp.example.test', status: 'active',
    });
    expect(await approvals.claimForAgentRun({ ...scope, approvalId, agentRunId: randomUUID(), context: requestContext })).toBeNull();
  });

  it.each(['tool', 'policy', 'server'])('rejects an approval after a newer %s governance revision', async (resource) => {
    const approvalId = await approve();
    const updatedAt = new Date(Date.now() + 1000);
    if (resource === 'tool') await prisma.mcpTool.update({ where: { id: scope.mcpToolId }, data: { updatedAt } });
    if (resource === 'policy') await prisma.mcpToolPolicy.updateMany({ where: { mcpToolId: scope.mcpToolId }, data: { updatedAt } });
    if (resource === 'server') await prisma.mcpServer.update({ where: { id: scope.mcpServerId }, data: { updatedAt } });
    expect(await approvals.claimForAgentRun({ ...scope, approvalId, agentRunId: randomUUID(), context: requestContext })).toBeNull();
    expect(mocks.transport).not.toHaveBeenCalled();
  });

  it('rolls back a real revocation if its audit actor is invalid', async () => {
    const approvalId = await approve();
    await expect(mcpRepository.revokeRemoteGovernance({ ...revocationInput('tool', scope.mcpToolId), actorUserId: randomUUID() })).rejects.toThrow();
    expect(await secondConnection.mcpTool.findUnique({ where: { id: scope.mcpToolId } })).toMatchObject({ isEnabled: true });
    expect(await secondConnection.mcpToolPolicy.findFirst({ where: { mcpToolId: scope.mcpToolId } })).toMatchObject({ allowRuntimeExecution: true });
    expect(await secondConnection.mcpExecutionApproval.findUnique({ where: { id: approvalId } })).toMatchObject({ status: 'approved' });
  });

  it('classifies and grants the corporate contract through real administrative services, then revokes it', async () => {
    // The generic test fixture is closed before the corporate test is configured.
    await mcpRepository.revokeRemoteGovernance(revocationInput('server', scope.mcpServerId));
    const admin = { ...user, permissions: [...user.permissions, 'mcp.policies.manage', 'mcp.update', 'mcp.tools.manage'] };
    const common = { tenantId: scope.tenantId, workspaceId: scope.workspaceId, mcpServerId: scope.mcpServerId };
    const key = 'ORCHESTRA_CORPORATE_READONLY_STATUS_TOKEN';
    const previous = process.env[key];
    process.env[key] = 'synthetic-corporate-test-value';
    try {
      env.MCP_CORPORATE_READONLY_ENABLED = true;
      env.MCP_CORPORATE_READONLY_ALLOWED_ORIGIN = 'https://mcp.example.test';
      env.MCP_REMOTE_REQUIRE_SECRET_REF = true;
      env.MCP_REMOTE_ALLOW_INSECURE_LOCAL_DEMO = false;
      await prisma.mcpServer.update({ where: { id: scope.mcpServerId }, data: { authType: 'bearer', secretRef: `env://${key}` } });
      await prisma.mcpToolPolicy.create({ data: { ...common, mcpToolId: null } });
      const entry = await prisma.mcpRemoteCatalogEntry.create({ data: {
        ...common, externalName: 'corporate.status.read', displayName: 'Corporate Status Read',
        description: 'Read a non-sensitive corporate homologation status summary.',
        lifecycleStatus: 'approved_for_catalog', riskLevel: 'low', approvedAt: new Date(), approvedByUserId: approverId,
        inputSchema: corporateReadonlyInputSchema, outputSchema: corporateReadonlyOutputSchema,
        specHash: 'a'.repeat(64), catalogHash: 'b'.repeat(64), snapshotHash: 'c'.repeat(64),
        snapshotId: 'corporate-snapshot', lastPlanId: 'corporate-plan', lastPlanHash: 'd'.repeat(64),
        lastApplyId: 'corporate-apply', lastApplyHash: 'e'.repeat(64),
      } });
      const materialized = await mcpService.materializeRemoteCatalogEntry(entry.id, admin, requestContext);
      const toolId = materialized.mcpTool.id;
      const binding = await mcpService.createBinding(scope.assistantId, { mcpServerId: scope.mcpServerId, mcpToolId: toolId, ...closedBinding }, admin, requestContext);
      const assessment = await mcpService.getServerGovernanceAssessment(scope.mcpServerId, admin, requestContext);
      expect(assessment.status).toBe('candidate');
      await mcpService.classifyRemoteServer(scope.mcpServerId, { expectedUpdatedAt: assessment.expectedUpdatedAt, confirmClassification: true, reason: 'Synthetic corporate review' }, admin, requestContext);
      const eligibility = await mcpService.getToolGovernanceAssessment(toolId, admin, requestContext);
      expect(eligibility.status).toBe('candidate');
      const grantInput = { expectedRevision: eligibility.expectedRevision, confirmEligibility: true as const, reason: 'Synthetic corporate eligibility' };
      const results = await Promise.allSettled([mcpService.grantToolEligibility(toolId, grantInput, admin, requestContext), mcpService.grantToolEligibility(toolId, grantInput, admin, requestContext)]);
      expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
      expect(await secondConnection.mcpTool.findUnique({ where: { id: toolId } })).toMatchObject({ isEnabled: true, requiresApproval: true });
      expect(await secondConnection.mcpToolPolicy.findFirst({ where: { mcpToolId: toolId } })).toMatchObject({ allowRuntimeExecution: true, sandboxOnly: false, blockedByDefault: false, requiresApproval: true });
      expect(await secondConnection.assistantMcpBinding.findUnique({ where: { id: binding.id } })).toMatchObject(closedBinding);
      expect(await secondConnection.mcpRemoteCatalogEntry.findUnique({ where: { id: entry.id } })).toMatchObject({ runtimeEnabled: false, remoteExecutionEnabled: false, allowRuntimeExecution: false });
      const pending = await approvals.create(scope.assistantId, { mcpToolId: toolId }, user, requestContext);
      await approvals.approve(scope.assistantId, pending.id, {}, { ...user, id: approverId }, requestContext);
      const agentRunId = randomUUID();
      const claimed = await approvals.claimForAgentRun({
        tenantId: scope.tenantId,
        workspaceId: scope.workspaceId,
        assistantId: scope.assistantId,
        assistantVersionId: scope.assistantVersionId,
        actorUserId: scope.actorUserId,
        approvalId: pending.id,
        agentRunId,
        context: requestContext,
      });
      expect(claimed?.status).toBe('claimed');
      expect(await secondConnection.mcpExecutionApproval.findUnique({ where: { id: pending.id } })).toMatchObject({
        status: 'claimed', mcpServerId: scope.mcpServerId, mcpToolId: toolId,
        assistantMcpBindingId: binding.id, claimedByAgentRunId: agentRunId,
      });
      await mcpService.revokeRemoteGovernance('tool', toolId, { confirmRevocation: true, reason: 'Synthetic corporate revocation' }, admin, requestContext);
      expect(await secondConnection.mcpExecutionApproval.findUnique({ where: { id: pending.id } })).toMatchObject({ status: 'expired' });
      expect(await secondConnection.auditLog.count({ where: { entityId: toolId, action: 'mcp_tool_governance_eligibility_granted' } })).toBe(1);
      expect(mocks.transport).not.toHaveBeenCalled();
    } finally {
      if (previous === undefined) delete process.env[key]; else process.env[key] = previous;
    }
  }, 30000);

  it('does not renew or reuse a grant after persistence failure', async () => {
    const { spec, grant } = await start(await approve());
    const persist = vi.spyOn(mcpRepository, 'createMcpToolCallWithEvents').mockRejectedValueOnce(new Error('Test persistence failure'));
    try {
      activate(spec);
      expect((await call(spec)).status).toBe('blocked');
      expect(await prisma.mcpExecutionApproval.findUnique({ where: { id: grant!.id } })).toMatchObject({ status: 'consumed', consumedByToolCallId: expect.any(String) });
      expect((await call(spec, 2)).status).toBe('blocked');
      expect(mocks.transport).toHaveBeenCalledOnce();
    } finally { persist.mockRestore(); }
  });
});
