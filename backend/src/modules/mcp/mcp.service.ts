import { createHash, randomUUID } from 'node:crypto';
import { AppError } from '../../shared/errors/app-error';
import type { Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../../shared/types/auth';
import { paginationMeta } from '../../shared/validation/pagination';
import { recordAuditEvent } from '../audit/audit.service';
import {
  mapAssistantMcpBinding,
  mapMcpToolCall,
  mapMcpToolCallEvent,
  mapMcpPrompt,
  mapMcpResource,
  mapMcpServer,
  mapMcpTool,
} from './mcp.mapper';
import { mcpRepository } from './mcp.repository';
import { McpRemoteClient } from './remote/mcp-remote.client';
import { getMcpRemoteConfig } from './remote/mcp-remote.config';
import { getCorporateReadonlyConfig } from './remote/corporate-readonly/corporate-readonly.config';
import { assessCorporateReadonlyServer } from './remote/mcp-remote-server-assessment';
import { assessCorporateReadonlyToolEligibility, toolEligibilityRevision } from './remote/mcp-remote-tool-eligibility';
import { mcpRemoteDiscoveryService } from './remote/mcp-remote-discovery.service';
import { mcpRemoteDiscoveryApprovalService } from './remote/mcp-remote-discovery-approval.service';
import { mcpRemoteCatalogImportPlanService } from './remote/mcp-remote-catalog-import-plan.service';
import { mcpRemoteCatalogImportPlanPersistenceRepository } from './remote/mcp-remote-catalog-import-plan.repository';
import { mcpRemoteCatalogMaterializationRepository } from './remote/mcp-remote-catalog-materialization.repository';
import { McpRemoteCatalogImportApplyService } from './remote/mcp-remote-catalog-import-apply.service';
import { McpRemoteCatalogImportApplyPersistenceRepository } from './remote/mcp-remote-catalog-import-apply.repository';
import { mcpRemoteCatalogAdminRepository } from './remote/mcp-remote-catalog-admin.repository';
import { mcpRemoteReadinessService } from './remote/mcp-remote-readiness.service';
import { createGovernedMcpRemoteTransport } from './remote/mcp-remote-transport.factory';
import {
  getMcpLocalDemoPrecheck,
  isMcpLocalDemoMetadata,
} from './local-demo/mcp-local-demo.catalog';
import type {
  AssistantMcpBindingCreateInput,
  AssistantMcpBindingUpdateInput,
  McpExecutionRequestInput,
  McpRemoteImportApplyInput,
  McpToolCallsQuery,
  McpPromptCreateInput,
  McpResourceCreateInput,
  McpServerCreateInput,
  McpServerGovernanceClassificationInput,
  McpServersQuery,
  McpServerUpdateInput,
  McpToolCreateInput,
  McpToolGovernanceEligibilityInput,
  McpGovernanceRevocationInput,
  McpToolUpdateInput,
} from './mcp.schema';

interface RequestContext {
  requestId: string;
  ipAddress?: string;
  userAgent?: string;
}

type AssistantForMcpExecution = NonNullable<Awaited<ReturnType<typeof mcpRepository.findAssistantForExecution>>>;
type ToolForMcpExecution = NonNullable<Awaited<ReturnType<typeof mcpRepository.findToolForExecution>>>;
type MatchingMcpBinding = Awaited<ReturnType<typeof mcpRepository.listMatchingBindings>>[number];
type AgentRunForMcp = NonNullable<Awaited<ReturnType<typeof mcpRepository.findAgentRunForMcp>>>;
type McpExecutionStatus = 'allowed' | 'blocked' | 'approval_required';

interface McpPrecheckResult {
  canExecute: boolean;
  status: McpExecutionStatus;
  mode: 'sandbox';
  reasons: string[];
  warnings: Array<{ code: string; message: string }>;
  policy: {
    requiresApproval: boolean;
    riskLevel: string;
    bindingMode?: string;
    sandboxOnly: boolean;
    allowRuntimeExecution: boolean;
    blockedByDefault: boolean;
    executionMode?: string;
  };
  assistant: AssistantForMcpExecution;
  tool: ToolForMcpExecution;
  binding: MatchingMcpBinding | null;
  agentRun: AgentRunForMcp | null;
  traceId: string;
  requestId: string;
}

const unsafeMetadataKeys = new Set(['instructions', 'prompt', 'content', 'secret', 'token', 'password', 'apiKey', 'authorization']);
const userWorkspaceIds = (user: AuthenticatedUser) => user.workspaces.map((workspace) => workspace.id);
const finalAgentRunStatuses = new Set(['completed', 'failed', 'cancelled', 'blocked']);

function sanitizeMetadata(value: unknown, depth = 0): unknown {
  if (value == null || typeof value === 'boolean' || typeof value === 'number') return value;
  if (typeof value === 'string') return value.slice(0, 300);
  if (depth >= 3) return '[truncated]';
  if (Array.isArray(value)) return value.slice(0, 20).map((item) => sanitizeMetadata(item, depth + 1));
  if (typeof value !== 'object') return undefined;

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .slice(0, 30)
      .map(([key, item]) => [
        key,
        unsafeMetadataKeys.has(key) || unsafeMetadataKeys.has(key.toLowerCase()) ? '[redacted]' : sanitizeMetadata(item, depth + 1),
      ]),
  );
}

async function audit(input: {
  user: AuthenticatedUser;
  context: RequestContext;
  action: string;
  entity: string;
  entityId?: string;
  workspaceId?: string;
  metadata?: Record<string, unknown>;
}) {
  await recordAuditEvent({
    tenantId: input.user.tenant.id,
    workspaceId: input.workspaceId,
    actorUserId: input.user.id,
    action: input.action,
    entity: input.entity,
    entityId: input.entityId,
    metadata: input.metadata ? (sanitizeMetadata(input.metadata) as Prisma.InputJsonValue) : undefined,
    requestId: input.context.requestId,
    ipAddress: input.context.ipAddress,
    userAgent: input.context.userAgent,
  });
}

async function recordDenied(user: AuthenticatedUser, context: RequestContext, workspaceId: string | undefined, policy: string) {
  await audit({
    user,
    context,
    action: 'permission_denied',
    entity: 'mcp',
    workspaceId,
    metadata: { policy },
  });
}

async function requireMcpPolicyGovernance(
  user: AuthenticatedUser,
  context: RequestContext,
  workspaceId: string,
) {
  if (user.permissions.includes('mcp.policies.manage')) return;

  await recordDenied(user, context, workspaceId, 'mcp.policies.manage');
  throw new AppError(
    403,
    'FORBIDDEN',
    'A classificacao de governanca MCP exige permissao administrativa.',
  );
}

async function assertWorkspace(user: AuthenticatedUser, workspaceId: string | undefined, context: RequestContext, policy: string) {
  if (workspaceId && userWorkspaceIds(user).includes(workspaceId)) return workspaceId;
  await recordDenied(user, context, workspaceId, policy);
  throw new AppError(403, 'WORKSPACE_FORBIDDEN', 'Workspace fora do escopo do usuario.');
}

async function resolveWorkspace(user: AuthenticatedUser, inputWorkspaceId: string | undefined, context: RequestContext, policy: string) {
  const workspaceId = inputWorkspaceId ?? user.workspaces[0]?.id;
  return assertWorkspace(user, workspaceId, context, policy);
}

function requiresApprovalForRisk(riskLevel: string) {
  return riskLevel === 'high' || riskLevel === 'critical';
}

type BindableMcpTool = NonNullable<
  Awaited<ReturnType<typeof mcpRepository.findTool>>
>;

function isGovernedRemoteMaterializedToolBindable(tool: BindableMcpTool) {
  const catalogEntry = tool.remoteCatalogEntry;
  const toolPolicy = tool.policies?.[0];

  return Boolean(
    catalogEntry
      && catalogEntry.deletedAt === null
      && catalogEntry.materializedMcpToolId === tool.id
      && catalogEntry.lifecycleStatus === 'approved_for_catalog'
      && catalogEntry.approvedAt
      && catalogEntry.requiresApproval === true
      && catalogEntry.allowRuntimeExecution === false
      && catalogEntry.sandboxOnly === true
      && catalogEntry.blockedByDefault === true
      && catalogEntry.approvalMode === 'manual'
      && catalogEntry.runtimeEnabled === false
      && catalogEntry.remoteExecutionEnabled === false
      && (tool.server.serverType === 'remote' || tool.server.serverType === 'external')
      && tool.requiresApproval === true
      && toolPolicy
      && toolPolicy.requiresApproval === true
      && (
        (tool.isEnabled === false && toolPolicy.allowRuntimeExecution === false
          && toolPolicy.sandboxOnly === true && toolPolicy.blockedByDefault === true)
        || (tool.isEnabled === true && toolPolicy.allowRuntimeExecution === true
          && toolPolicy.sandboxOnly === false && toolPolicy.blockedByDefault === false)
      )
  );
}

function assertClosedGovernedRemoteBindingCreate(
  input: AssistantMcpBindingCreateInput,
) {
  if (
    input.isEnabled !== false
    || input.mode !== 'disabled'
    || input.requiresApprovalOverride === false
  ) {
    throw new AppError(
      422,
      'MCP_REMOTE_BINDING_GOVERNANCE_REQUIRED',
      'Tools MCP remotas materializadas só podem ser vinculadas desabilitadas, em modo disabled e com aprovação preservada.',
    );
  }
}

function assertClosedGovernedRemoteBindingUpdate(
  input: AssistantMcpBindingUpdateInput,
) {
  if (
    input.isEnabled === true
    || (input.mode !== undefined && input.mode !== 'disabled')
    || input.requiresApprovalOverride === false
  ) {
    throw new AppError(
      422,
      'MCP_REMOTE_BINDING_GOVERNANCE_REQUIRED',
      'O vínculo MCP remoto materializado deve permanecer desabilitado até a abertura governada da execução.',
    );
  }
}

function truncate(value: string, max = 600) {
  return value.length > max ? `${value.slice(0, max - 15)}...[truncated]` : value;
}

function stableJson(value: unknown) {
  if (value === undefined) return '';
  return JSON.stringify(value);
}

function previewInput(value: unknown) {
  const sanitized = sanitizeMetadata(value);
  if (sanitized === undefined) return undefined;
  return truncate(typeof sanitized === 'string' ? sanitized : JSON.stringify(sanitized), 600);
}

function inputHash(value: unknown) {
  if (value === undefined) return undefined;
  return createHash('sha256').update(stableJson(value)).digest('hex');
}

function selectVersionId(assistant: AssistantForMcpExecution, agentRun: AgentRunForMcp | null) {
  return agentRun?.assistantVersionId ?? assistant.versions[0]?.id ?? null;
}

function isRemoteMcpServerType(serverType: string) {
  return serverType === 'remote' || serverType === 'external';
}

function selectBinding(
  bindings: MatchingMcpBinding[],
  toolId: string,
  allowServerWideBinding = true,
) {
  const enabled = bindings.filter(
    (binding) => binding.isEnabled && binding.mode !== 'disabled',
  );

  return (
    enabled.find((binding) => binding.mcpToolId === toolId)
    ?? (allowServerWideBinding
      ? enabled.find((binding) => binding.mcpToolId === null)
      : undefined)
    ?? null
  );
}

function policySnapshot(precheck: McpPrecheckResult) {
  return {
    status: precheck.status,
    canExecute: precheck.canExecute,
    reasons: precheck.reasons,
    warnings: precheck.warnings,
    policy: precheck.policy,
    mcpServerId: precheck.tool.mcpServerId,
    mcpToolId: precheck.tool.id,
    assistantMcpBindingId: precheck.binding?.id ?? null,
  } satisfies Prisma.InputJsonValue;
}

function publicPrecheck(precheck: McpPrecheckResult) {
  return {
    canExecute: precheck.canExecute,
    status: precheck.status,
    mode: precheck.mode,
    reasons: precheck.reasons,
    warnings: precheck.warnings,
    policy: precheck.policy,
  };
}

function sandboxOutput(tool: ToolForMcpExecution, inputPreview?: string) {
  const suffix = inputPreview ? ` Input preview: ${inputPreview}` : '';
  return truncate(`Sandbox execution completed for tool "${tool.name}". No external MCP server was called.${suffix}`, 1000);
}

function agentRunEvents(input: {
  toolCallId?: string;
  tool: ToolForMcpExecution;
  traceId: string;
  status: 'completed' | 'blocked' | 'approval_required' | 'failed';
  reasons?: string[];
}) {
  const baseMetadata: Record<string, unknown> = {
    mcpToolId: input.tool.id,
    mcpServerId: input.tool.mcpServerId,
    traceId: input.traceId,
  };
  if (input.toolCallId) baseMetadata.toolCallId = input.toolCallId;
  const metadata = baseMetadata as Prisma.InputJsonValue;
  const metadataWithReasons = { ...baseMetadata, reasons: input.reasons ?? [] } as Prisma.InputJsonValue;

  if (input.status === 'approval_required') {
    return [
      { type: 'tool.precheck.started', status: 'running', message: 'MCP sandbox precheck iniciado.', metadata },
      { type: 'tool.approval_required', status: 'blocked', message: 'Tool MCP exige approval.', metadata: metadataWithReasons },
    ];
  }
  if (input.status === 'blocked') {
    return [
      { type: 'tool.precheck.started', status: 'running', message: 'MCP sandbox precheck iniciado.', metadata },
      { type: 'tool.precheck.blocked', status: 'blocked', message: 'Tool MCP bloqueada por policy.', metadata: metadataWithReasons },
    ];
  }
  if (input.status === 'failed') {
    return [
      { type: 'tool.precheck.started', status: 'running', message: 'MCP sandbox precheck iniciado.', metadata },
      { type: 'tool.execution.failed', status: 'failed', message: 'Tool MCP falhou no sandbox.', metadata: metadataWithReasons },
    ];
  }
  return [
    { type: 'tool.precheck.started', status: 'running', message: 'MCP sandbox precheck iniciado.', metadata },
    { type: 'tool.execution.started', status: 'running', message: 'Execucao sandbox da tool MCP iniciada.', metadata },
    { type: 'tool.execution.completed', status: 'completed', message: 'Execucao sandbox da tool MCP concluida.', metadata },
  ];
}

async function getServerOrThrow(id: string, user: AuthenticatedUser) {
  const server = await mcpRepository.findServer(id, user.tenant.id, userWorkspaceIds(user));
  if (!server) {
    throw new AppError(404, 'MCP_SERVER_NOT_FOUND', 'MCP server nao encontrado.');
  }
  return server;
}

function assertRemoteServer(server: Awaited<ReturnType<typeof getServerOrThrow>>) {
  if (server.serverType !== 'remote' && server.serverType !== 'external') {
    throw new AppError(409, 'MCP_REMOTE_SERVER_REQUIRED', 'MCP remote readiness is available only for remote servers.');
  }
}

function assertLocalDemoCatalogMutable(metadata: unknown) {
  if (isMcpLocalDemoMetadata(metadata)) {
    throw new AppError(
      409,
      'MCP_LOCAL_DEMO_READ_ONLY',
      'O catálogo MCP demo local da Fase 18D é imutável e deve ser restaurado somente pelo seed governado.',
    );
  }
}

function governedRemotePolicy(server: Awaited<ReturnType<typeof getServerOrThrow>>) {
  const policy = server.policies[0];
  return {
    allowDiscovery: true,
    allowRuntimeExecution: policy?.allowRuntimeExecution === true,
    sandboxOnly: policy?.sandboxOnly !== false,
    blockedByDefault: policy?.blockedByDefault !== false,
    requiresApproval: policy?.requiresApproval !== false,
  };
}

async function getAssistantOrThrow(id: string, user: AuthenticatedUser) {
  const assistant = await mcpRepository.findAssistant(id, user.tenant.id, userWorkspaceIds(user));
  if (!assistant) {
    throw new AppError(404, 'ASSISTANT_NOT_FOUND', 'Assistente nao encontrado.');
  }
  return assistant;
}

async function getAssistantForExecutionOrThrow(id: string, user: AuthenticatedUser) {
  const assistant = await mcpRepository.findAssistantForExecution(id, user.tenant.id, userWorkspaceIds(user));
  if (!assistant) {
    throw new AppError(404, 'ASSISTANT_NOT_FOUND', 'Assistente nao encontrado.');
  }
  return assistant;
}

async function getToolForExecutionOrThrow(id: string, user: AuthenticatedUser) {
  const tool = await mcpRepository.findToolForExecution(id, user.tenant.id, userWorkspaceIds(user));
  if (!tool) {
    throw new AppError(404, 'MCP_TOOL_NOT_FOUND', 'MCP tool nao encontrada.');
  }
  return tool;
}

async function buildMcpExecutionPrecheck(
  assistantId: string,
  input: McpExecutionRequestInput,
  user: AuthenticatedUser,
  context: RequestContext,
): Promise<McpPrecheckResult> {
  const assistant = await getAssistantForExecutionOrThrow(assistantId, user);
  const tool = await getToolForExecutionOrThrow(input.mcpToolId, user);
  const policy = assistant.executionPolicy ?? (await mcpRepository.getExecutionPolicy(assistant));
  const bindings = await mcpRepository.listMatchingBindings(assistant.id, tool.mcpServerId, tool.id, user.tenant.id, userWorkspaceIds(user));
  const explicitToolBindingRequired = isRemoteMcpServerType(tool.server.serverType);
  const binding = selectBinding(
    bindings,
    tool.id,
    !explicitToolBindingRequired,
  );
  const exactToolBinding =
    bindings.find((item) => item.mcpToolId === tool.id) ?? null;
  const toolPolicy = tool.policies?.[0] ?? null;
  const reasons: string[] = [];
  const warnings: Array<{ code: string; message: string }> = [];
  let agentRun: AgentRunForMcp | null = null;

  if (assistant.workspaceId !== tool.workspaceId) reasons.push('workspace_scope_denied');
  if (assistant.status === 'archived') reasons.push('execution_policy_blocks_sandbox');
  if (tool.server.status === 'archived' || tool.server.deletedAt) reasons.push('server_archived');
  else if (tool.server.status !== 'active') reasons.push('server_disabled');
  if (tool.deletedAt) reasons.push('tool_archived');
  else if (!tool.isEnabled) reasons.push('tool_disabled');

  if (!binding) {
    if (
      exactToolBinding
      && (!exactToolBinding.isEnabled || exactToolBinding.mode === 'disabled')
    ) {
      reasons.push('binding_disabled');
    } else if (
      explicitToolBindingRequired
      && bindings.some((item) => item.mcpToolId === null)
    ) {
      reasons.push('remote_tool_requires_explicit_binding');
    } else {
      reasons.push(
        bindings.length > 0
          ? 'binding_disabled'
          : 'tool_not_bound_to_assistant',
      );
    }
  } else if (!['sandbox_only', 'enabled_placeholder'].includes(binding.mode)) {
    reasons.push('sandbox_not_allowed');
  }

  if (!policy.sandboxEnabled || policy.executionMode === 'blocked' || policy.executionMode === 'archived') {
    reasons.push('execution_policy_blocks_sandbox');
  }
  if (!policy.sandboxBlocksExternalTools || !policy.sandboxBlocksRealProviders || !policy.sandboxLogsRequired) {
    reasons.push('execution_policy_blocks_sandbox');
  }

  if (input.agentRunId) {
    const foundRun = await mcpRepository.findAgentRunForMcp(input.agentRunId, user.tenant.id, userWorkspaceIds(user));
    if (!foundRun) {
      throw new AppError(404, 'AGENT_RUN_NOT_FOUND', 'Run de agente nao encontrado.');
    }
    agentRun = foundRun;
    if (foundRun.assistantId !== assistant.id || foundRun.workspaceId !== assistant.workspaceId) {
      reasons.push('invalid_input');
    }
    if (finalAgentRunStatuses.has(foundRun.status)) {
      reasons.push('execution_policy_blocks_sandbox');
    }
  }

  if (tool.server.trustLevel !== 'trusted') {
    warnings.push({
      code: 'server_trust_not_trusted',
      message: `MCP server esta marcado como ${tool.server.trustLevel}.`,
    });
  }

  const riskRequiresApproval = requiresApprovalForRisk(tool.riskLevel);
  const bindingRequiresApproval = binding?.requiresApprovalOverride;
  const requiresApproval = riskRequiresApproval || bindingRequiresApproval === true || (bindingRequiresApproval !== false && tool.requiresApproval);
  const uniqueReasons = [...new Set(reasons)];
  const status: McpExecutionStatus = uniqueReasons.length > 0 ? 'blocked' : requiresApproval ? 'approval_required' : 'allowed';

  return {
    canExecute: status === 'allowed',
    status,
    mode: 'sandbox',
    reasons: status === 'approval_required' ? ['tool_requires_approval'] : uniqueReasons,
    warnings,
    policy: {
      requiresApproval,
      riskLevel: tool.riskLevel,
      bindingMode: binding?.mode,
      sandboxOnly: toolPolicy?.sandboxOnly ?? true,
      allowRuntimeExecution: toolPolicy?.allowRuntimeExecution ?? false,
      blockedByDefault: toolPolicy?.blockedByDefault ?? true,
      executionMode: policy.executionMode,
    },
    assistant,
    tool,
    binding,
    agentRun,
    traceId: agentRun?.traceId ?? `trace_${randomUUID()}`,
    requestId: context.requestId,
  };
}


const mcpRemoteCatalogImportApplyService =
  new McpRemoteCatalogImportApplyService(
    new McpRemoteCatalogImportApplyPersistenceRepository(),
  );

const conservativeRemoteReviewPolicy = {
  allowAutoApproveLowRisk: false,
  allowAutoApproveMediumRisk: false,
  requireHumanReviewForHighRisk: true,
  requireHumanReviewForCriticalRisk: true,
  requireHumanReviewForChangedTools: true,
  requireHumanReviewForRemovedTools: true,
  blockedByDefault: true,
} as const;

const conservativeRemoteImportPolicy = {
  allowPlanForPendingReview: true,
  allowPlanForApprovedFutureImport: true,
  allowHighRiskPlan: false,
  allowCriticalRiskPlan: false,
  blockedByDefault: true,
} as const;

async function runRemoteDiscoveryWithCatalog(
  id: string,
  user: AuthenticatedUser,
  context: RequestContext,
) {
  const server = await getServerOrThrow(id, user);
  assertRemoteServer(server);

  const existingTools = await mcpRemoteCatalogAdminRepository.listDiscoverySpecs(
    user.tenant.id,
    server.workspaceId,
    server.id,
  );

  const discovery = await mcpRemoteDiscoveryService.runGovernedDiscovery({
    tenantId: user.tenant.id,
    workspaceId: server.workspaceId,
    server,
    policy: governedRemotePolicy(server),
    credentialsConfigured: Boolean(server.secretRef),
    requestedByUserId: user.id,
    requestId: context.requestId,
    existingTools,
  });

  return {
    server,
    existingTools,
    discovery,
  };
}

export const mcpService = {
  async listServers(user: AuthenticatedUser, query: McpServersQuery, context: RequestContext) {
    if (query.workspaceId) {
      await assertWorkspace(user, query.workspaceId, context, 'listMcpServers');
    }
    const result = await mcpRepository.listServers(user.tenant.id, userWorkspaceIds(user), query);
    return {
      data: result.data.map(mapMcpServer),
      pagination: paginationMeta(query, result.total),
    };
  },

  async getServer(id: string, user: AuthenticatedUser, context: RequestContext) {
    const server = await getServerOrThrow(id, user);
    await audit({
      user,
      context,
      action: 'mcp.server.viewed',
      entity: 'mcp_server',
      entityId: server.id,
      workspaceId: server.workspaceId,
      metadata: { serverType: server.serverType, localDemo: isMcpLocalDemoMetadata(server.metadata) },
    });
    return mapMcpServer(server);
  },

  async getLocalDemoPrecheck(id: string, user: AuthenticatedUser, context: RequestContext) {
    const server = await getServerOrThrow(id, user);
    const precheck = getMcpLocalDemoPrecheck(server);
    if (!precheck) {
      throw new AppError(409, 'MCP_LOCAL_DEMO_REQUIRED', 'Precheck local disponível somente para o catálogo demo governado da Fase 18D.');
    }
    await audit({
      user,
      context,
      action: 'mcp.precheck.demo_checked',
      entity: 'mcp_server',
      entityId: server.id,
      workspaceId: server.workspaceId,
      metadata: {
        status: precheck.status,
        allowed: precheck.allowed,
        failClosed: precheck.failClosed,
        remoteExecution: precheck.policy.remoteExecution,
        externalNetworkAllowed: precheck.policy.externalNetworkAllowed,
        writeToolsAllowed: precheck.policy.writeToolsAllowed,
      },
    });
    return precheck;
  },

  async getRemoteReadiness(id: string, user: AuthenticatedUser) {
    const server = await getServerOrThrow(id, user);
    assertRemoteServer(server);
    const config = getMcpRemoteConfig();
    const readiness = mcpRemoteReadinessService.getReadiness({
      server,
      policy: governedRemotePolicy(server),
      credentialsConfigured: Boolean(server.secretRef),
      purpose: 'discovery',
      config,
    });
    if (readiness.status !== 'ready') return readiness;

    const client = new McpRemoteClient({
      serverId: server.id,
      baseUrl: server.baseUrl,
      authType: server.authType,
      secretRef: server.secretRef,
      credentialsConfigured: Boolean(server.secretRef),
      timeoutMs: config.defaultTimeoutMs,
    }, config, { transport: createGovernedMcpRemoteTransport({ baseUrl: server.baseUrl }, config) });
    return client.checkHealth(readiness);
  },

  async discoverRemoteTools(id: string, user: AuthenticatedUser, context: RequestContext) {
    const {
      server,
      existingTools,
      discovery: result,
    } = await runRemoteDiscoveryWithCatalog(id, user, context);
    await audit({
      user,
      context,
      action: 'mcp_remote_readonly_discovery_checked',
      entity: 'mcp_server',
      entityId: server.id,
      workspaceId: server.workspaceId,
      metadata: {
        status: result.status,
        toolCount: result.tools.length,
        existingToolCount: existingTools.length,
        addedCount: result.diff.added.length,
        changedCount: result.diff.changed.length,
        removedCount: result.diff.removed.length,
        transportCalled: result.sanitizedMetadata.transportCalled === true,
        ...(typeof result.sanitizedMetadata.mcpRemoteHost === 'string'
          ? { mcpRemoteHost: result.sanitizedMetadata.mcpRemoteHost }
          : {}),
      },
    });
    return result;
  },

  async createRemoteReviewPackage(id: string, user: AuthenticatedUser, context: RequestContext) {
    const {
      server,
      existingTools,
      discovery,
    } = await runRemoteDiscoveryWithCatalog(id, user, context);

    const reviewPackage = mcpRemoteDiscoveryApprovalService.createReviewPackage({
      tenantId: user.tenant.id,
      workspaceId: server.workspaceId,
      requestedByUserId: user.id,
      requestId: context.requestId,
      discovery,
      existingTools,
      approvalPolicy: conservativeRemoteReviewPolicy,
    });

    await audit({
      user,
      context,
      action: 'mcp_remote_discovery_review_package_created',
      entity: 'mcp_server',
      entityId: server.id,
      workspaceId: server.workspaceId,
      metadata: {
        snapshotHash: reviewPackage.snapshotHash,
        decisionStatus: reviewPackage.decision.status,
        requiresHumanReview: reviewPackage.humanReview.required,
        totalTools: reviewPackage.summary.totalTools,
        addedCount: reviewPackage.summary.added,
        changedCount: reviewPackage.summary.changed,
        removedCount: reviewPackage.summary.removed,
        warningCount: reviewPackage.summary.warnings,
        lowRiskCount: reviewPackage.riskSummary.low,
        mediumRiskCount: reviewPackage.riskSummary.medium,
        highRiskCount: reviewPackage.riskSummary.high,
        criticalRiskCount: reviewPackage.riskSummary.critical,
        transportCalled: discovery.sanitizedMetadata.transportCalled === true,
        noCatalogImport: true,
        noRuntimePublish: true,
        noToolExecution: true,
      },
    });

    return reviewPackage;
  },

  async createRemoteImportPlan(id: string, user: AuthenticatedUser, context: RequestContext) {
    const {
      server,
      existingTools,
      discovery,
    } = await runRemoteDiscoveryWithCatalog(id, user, context);

    const reviewPackage = mcpRemoteDiscoveryApprovalService.createReviewPackage({
      tenantId: user.tenant.id,
      workspaceId: server.workspaceId,
      requestedByUserId: user.id,
      requestId: context.requestId,
      discovery,
      existingTools,
      approvalPolicy: conservativeRemoteReviewPolicy,
    });

    const plan = mcpRemoteCatalogImportPlanService.createImportPlan({
      reviewPackage,
      importPolicy: conservativeRemoteImportPolicy,
      existingCatalogTools: existingTools,
    });

    await mcpRemoteCatalogImportPlanPersistenceRepository.persistImmutable({
      reviewPackage,
      plan,
    });

    await audit({
      user,
      context,
      action: 'mcp_remote_catalog_import_plan_created',
      entity: 'mcp_server',
      entityId: server.id,
      workspaceId: server.workspaceId,
      metadata: {
        snapshotHash: plan.snapshotHash,
        planHash: plan.planHash,
        status: plan.status,
        sourceDecisionStatus: plan.sourceDecisionStatus,
        totalOperations: plan.summary.totalOperations,
        createCount: plan.summary.create,
        updateCount: plan.summary.update,
        deprecateCount: plan.summary.deprecate,
        noopCount: plan.summary.noop,
        blockedCount: plan.summary.blocked,
        requiresManualApproval: plan.preflight.requiresManualApproval,
        canApply: plan.preflight.canApply,
        canApplyAutomatically: plan.preflight.canApplyAutomatically,
        planPersisted: true,
        planPersistenceMode: 'server_side_immutable',
        noCatalogMutation: true,
        noRuntimePublish: true,
        noToolExecution: true,
      },
    });

    return {
      reviewPackage,
      plan,
    };
  },

  async applyRemoteImportPlan(
    id: string,
    input: McpRemoteImportApplyInput,
    user: AuthenticatedUser,
    context: RequestContext,
  ) {
    const server = await getServerOrThrow(id, user);
    assertRemoteServer(server);

    let loadedPlan;

    try {
      loadedPlan =
        await mcpRemoteCatalogImportPlanPersistenceRepository.findForApply({
          tenantId: user.tenant.id,
          workspaceId: server.workspaceId,
          serverId: server.id,
          planId: input.planId,
        });
    } catch (error) {
      const code =
        typeof error === 'object' &&
        error !== null &&
        'code' in error
          ? String((error as { code?: unknown }).code)
          : '';

      if (code === 'MCP_REMOTE_IMPORT_PLAN_PERSISTENCE_CONFLICT') {
        throw new AppError(
          409,
          'MCP_REMOTE_IMPORT_PLAN_INTEGRITY_FAILED',
          'Plano MCP remoto persistido falhou na verificacao de integridade.',
        );
      }

      throw error;
    }

    if (!loadedPlan) {
      throw new AppError(
        404,
        'MCP_REMOTE_IMPORT_PLAN_NOT_FOUND',
        'Plano MCP remoto persistido nao encontrado.',
      );
    }

    if (loadedPlan.record.planHash !== input.planHash) {
      throw new AppError(
        409,
        'MCP_REMOTE_IMPORT_PLAN_HASH_MISMATCH',
        'O hash informado nao corresponde ao plano MCP remoto persistido.',
      );
    }

    const result =
      await mcpRemoteCatalogImportApplyService.applyImportPlan({
        plan: loadedPlan.plan,
        authorization: {
          approvedByUserId: user.id,
          approvalReason: input.approvalReason,
          confirmManualApply: input.confirmManualApply,
        },
        options: {
          allowPendingApprovalApply: true,
        },
      });

    await audit({
      user,
      context,
      action: 'mcp_remote_catalog_import_manual_apply_requested',
      entity: 'mcp_server',
      entityId: server.id,
      workspaceId: server.workspaceId,
      metadata: {
        planId: loadedPlan.plan.planId,
        planHash: loadedPlan.plan.planHash,
        snapshotHash: loadedPlan.plan.snapshotHash,
        applyId: result.applyId,
        applyHash: result.applyHash,
        status: result.status,
        noRuntimeEnablement: true,
        noRemoteToolExecution: true,
        noToolMaterialization: true,
      },
    });

    if (result.status === 'blocked') {
      throw new AppError(
        409,
        'MCP_REMOTE_CATALOG_IMPORT_APPLY_BLOCKED',
        'O Manual Apply do plano MCP remoto foi bloqueado pela governanca.',
      );
    }

    return result;
  },

  async createServer(input: McpServerCreateInput, user: AuthenticatedUser, context: RequestContext) {
    const workspaceId = await resolveWorkspace(user, input.workspaceId, context, 'createMcpServer');

    // Catalog registration is not a governance decision.
    // Non-default classification requires explicit policy authority.
    if (input.trustLevel !== 'restricted' || input.riskLevel !== 'medium') {
      await requireMcpPolicyGovernance(user, context, workspaceId);
    }

    if (
      isRemoteMcpServerType(input.serverType)
      && (input.trustLevel === 'trusted' || input.riskLevel === 'low')
    ) {
      throw new AppError(
        409,
        'MCP_GOVERNANCE_REVIEW_REQUIRED',
        'Servidores remotos exigem classificacao administrativa separada.',
      );
    }

    const server = await mcpRepository.createServer({
      ...input,
      tenantId: user.tenant.id,
      workspaceId,
      createdById: user.id,
    });

    await audit({
      user,
      context,
      action: 'mcp_server_created',
      entity: 'mcp_server',
      entityId: server.id,
      workspaceId,
      metadata: {
        status: server.status,
        serverType: server.serverType,
        trustLevel: server.trustLevel,
        riskLevel: server.riskLevel,
        authType: server.authType,
        hasSecretRef: Boolean(server.secretRef),
      },
    });

    return mapMcpServer(server);
  },

  async updateServer(id: string, input: McpServerUpdateInput, user: AuthenticatedUser, context: RequestContext) {
    const current = await getServerOrThrow(id, user);
    assertLocalDemoCatalogMutable(current.metadata);

    const effectiveInput = { ...input };

    if (!user.permissions.includes('mcp.policies.manage')) {
      const changesClassification =
        (input.trustLevel !== undefined && input.trustLevel !== current.trustLevel)
        || (input.riskLevel !== undefined && input.riskLevel !== current.riskLevel)
        || (input.serverType !== undefined && input.serverType !== current.serverType);

      if (changesClassification) {
        await requireMcpPolicyGovernance(user, context, current.workspaceId);
      }

      // Unchanged classification values must never be written back by a
      // catalog editor using a stale form or concurrent request.
      delete effectiveInput.trustLevel;
      delete effectiveInput.riskLevel;
      delete effectiveInput.serverType;
    }

    const targetType = effectiveInput.serverType ?? current.serverType;
    const targetTrust = effectiveInput.trustLevel ?? current.trustLevel;
    const targetRisk = effectiveInput.riskLevel ?? current.riskLevel;

    const currentClassified =
      isRemoteMcpServerType(current.serverType)
      && (current.trustLevel === 'trusted' || current.riskLevel === 'low');

    const targetClassified =
      isRemoteMcpServerType(targetType)
      && (targetTrust === 'trusted' || targetRisk === 'low');

    const classificationChanged =
      targetType !== current.serverType
      || targetTrust !== current.trustLevel
      || targetRisk !== current.riskLevel;

    if (targetClassified && (!currentClassified || classificationChanged)) {
      throw new AppError(
        409,
        'MCP_GOVERNANCE_REVIEW_REQUIRED',
        'A promocao de servidores remotos exige avaliacao administrativa.',
      );
    }

    const sensitiveConfigurationChanged =
      targetType !== current.serverType
      || (effectiveInput.baseUrl !== undefined && effectiveInput.baseUrl !== current.baseUrl)
      || (effectiveInput.authType !== undefined && effectiveInput.authType !== current.authType)
      || (effectiveInput.secretRef !== undefined && effectiveInput.secretRef !== current.secretRef)
      || effectiveInput.metadata !== undefined
      || (
        effectiveInput.status === 'active'
        && current.status !== 'active'
      );

    if (currentClassified && (sensitiveConfigurationChanged || classificationChanged)) {
      throw new AppError(
        409,
        'MCP_GOVERNANCE_RECLASSIFICATION_REQUIRED',
        'Revogue a classificacao antes de alterar a configuracao sensivel.',
      );
    }

    if (Object.keys(effectiveInput).length === 0) {
      return mapMcpServer(current);
    }

    const server = await mcpRepository.updateServer(
      id,
      user.tenant.id,
      userWorkspaceIds(user),
      effectiveInput,
      current,
    );

    if (!server) {
      throw new AppError(
        409,
        'MCP_SERVER_REVISION_CONFLICT',
        'O servidor foi alterado. Atualize os dados antes de continuar.',
      );
    }

    await audit({
      user,
      context,
      action: 'mcp_server_updated',
      entity: 'mcp_server',
      entityId: server.id,
      workspaceId: current.workspaceId,
      metadata: {
        changedFields: Object.keys(effectiveInput),
        previousTrustLevel: current.trustLevel,
        previousRiskLevel: current.riskLevel,
        previousServerType: current.serverType,
        serverType: server.serverType,
        status: server.status,
        trustLevel: server.trustLevel,
        riskLevel: server.riskLevel,
        hasSecretRef: Boolean(server.secretRef),
      },
    });

    return mapMcpServer(server);
  },

  async getServerGovernanceAssessment(
    id: string,
    user: AuthenticatedUser,
    context: RequestContext,
  ) {
    const current = await getServerOrThrow(id, user);
    await requireMcpPolicyGovernance(user, context, current.workspaceId);

    const assessment = assessCorporateReadonlyServer({
      server: current,
      remoteConfig: getMcpRemoteConfig(),
      corporateConfig: getCorporateReadonlyConfig(),
    });

    return {
      serverId: current.id,
      expectedUpdatedAt: current.updatedAt.toISOString(),
      trustLevel: current.trustLevel,
      riskLevel: current.riskLevel,
      ...assessment,
    };
  },

  async classifyRemoteServer(
    id: string,
    input: McpServerGovernanceClassificationInput,
    user: AuthenticatedUser,
    context: RequestContext,
  ) {
    const current = await getServerOrThrow(id, user);
    assertLocalDemoCatalogMutable(current.metadata);
    await requireMcpPolicyGovernance(user, context, current.workspaceId);

    if (current.updatedAt.toISOString() !== input.expectedUpdatedAt) {
      throw new AppError(
        409,
        'MCP_SERVER_REVISION_CONFLICT',
        'O servidor foi alterado. Realize uma nova avaliacao.',
      );
    }

    if (current.trustLevel === 'trusted' && current.riskLevel === 'low') {
      throw new AppError(
        409,
        'MCP_SERVER_ALREADY_CLASSIFIED',
        'O servidor ja possui esta classificacao.',
      );
    }

    const assessment = assessCorporateReadonlyServer({
      server: current,
      remoteConfig: getMcpRemoteConfig(),
      corporateConfig: getCorporateReadonlyConfig(),
    });

    if (assessment.status !== 'candidate') {
      throw new AppError(
        409,
        'MCP_SERVER_ASSESSMENT_BLOCKED',
        'A avaliacao estrutural do servidor nao foi aprovada.',
      );
    }

    // Store evidence of the justification without logging raw free text.
    const reasonHash = createHash('sha256')
      .update(input.reason)
      .digest('hex');

    const classified = await mcpRepository.classifyRemoteServer(
      current,
      user.tenant.id,
      userWorkspaceIds(user),
      {
        tenantId: user.tenant.id,
        workspaceId: current.workspaceId,
        actorUserId: user.id,
        action: 'mcp_server_governance_classified',
        entity: 'mcp_server',
        entityId: current.id,
        requestId: context.requestId,
        ipAddress: context.ipAddress,
        userAgent: context.userAgent,
        metadata: {
          reasonHash,
          reasonLength: input.reason.length,
          previousTrustLevel: current.trustLevel,
          previousRiskLevel: current.riskLevel,
          trustLevel: 'trusted',
          riskLevel: 'low',
          assessmentStatus: assessment.status,
          dnsChecked: false,
          transportChecked: false,
          executionAuthorized: false,
        },
      },
    );

    if (!classified) {
      throw new AppError(
        409,
        'MCP_SERVER_CLASSIFICATION_CONFLICT',
        'Revisao divergente ou recursos MCP ainda abertos.',
      );
    }

    return mapMcpServer(classified);
  },

  async archiveServer(id: string, user: AuthenticatedUser, context: RequestContext) {
    const current = await getServerOrThrow(id, user);
    assertLocalDemoCatalogMutable(current.metadata);
    const server = await mcpRepository.archiveServer(id, user.tenant.id, userWorkspaceIds(user));
    if (!server) {
      throw new AppError(404, 'MCP_SERVER_NOT_FOUND', 'MCP server nao encontrado.');
    }

    await audit({
      user,
      context,
      action: 'mcp_server_archived',
      entity: 'mcp_server',
      entityId: server.id,
      workspaceId: current.workspaceId,
    });

    return mapMcpServer(server);
  },

  async restoreServer(id: string, user: AuthenticatedUser, context: RequestContext) {
    const current = await getServerOrThrow(id, user);
    assertLocalDemoCatalogMutable(current.metadata);
    const server = await mcpRepository.restoreServer(id, user.tenant.id, userWorkspaceIds(user));
    if (!server) {
      throw new AppError(404, 'MCP_SERVER_NOT_FOUND', 'MCP server nao encontrado.');
    }

    await audit({
      user,
      context,
      action: 'mcp_server_restored',
      entity: 'mcp_server',
      entityId: server.id,
      workspaceId: current.workspaceId,
      metadata: { restoredStatus: server.status },
    });

    return mapMcpServer(server);
  },

  async materializeRemoteCatalogEntry(
    entryId: string,
    user: AuthenticatedUser,
    context: RequestContext,
  ) {
    const result = await mcpRemoteCatalogMaterializationRepository.materialize({
      entryId,
      tenantId: user.tenant.id,
      workspaceIds: userWorkspaceIds(user),
    });

    if (result.status === 'not_found') {
      throw new AppError(
        404,
        'MCP_REMOTE_CATALOG_ENTRY_NOT_FOUND',
        'Entrada do catálogo MCP remoto não encontrada.',
      );
    }

    if (result.status === 'blocked') {
      const messages: Record<string, string> = {
        entry_not_approved:
          'A entrada remota precisa estar aprovada para o catálogo antes da materialização.',
        approval_missing:
          'A entrada remota não possui aprovação humana válida.',
        policy_not_closed:
          'A política da entrada remota não atende aos requisitos fechados de materialização.',
        server_not_remote:
          'A entrada não pertence a um servidor MCP remoto.',
        server_not_active:
          'O servidor MCP remoto precisa estar ativo para materialização.',
        materialization_integrity_failed:
          'O vínculo de materialização existente está inconsistente.',
      };

      throw new AppError(
        409,
        'MCP_REMOTE_CATALOG_MATERIALIZATION_BLOCKED',
        messages[result.reason] ?? 'Materialização MCP remota bloqueada.',
      );
    }

    const policy = result.tool.policies?.[0];

    await audit({
      user,
      context,
      action: result.status === 'materialized'
        ? 'mcp_remote_catalog_entry_materialized'
        : 'mcp_remote_catalog_entry_materialization_replayed',
      entity: 'mcp_remote_catalog_entry',
      entityId: result.entry.id,
      workspaceId: result.entry.workspaceId,
      metadata: {
        mcpServerId: result.entry.mcpServerId,
        mcpToolId: result.tool.id,
        externalName: result.entry.externalName,
        riskLevel: result.tool.riskLevel,
        requiresApproval: result.tool.requiresApproval,
        isEnabled: result.tool.isEnabled,
        materializationStatus: result.status,
        allowRuntimeExecution: policy?.allowRuntimeExecution ?? false,
        sandboxOnly: policy?.sandboxOnly ?? true,
        blockedByDefault: policy?.blockedByDefault ?? true,
        noRemoteExecution: true,
      },
    });

    return {
      status: result.status,
      catalogEntryId: result.entry.id,
      serverId: result.entry.mcpServerId,
      mcpTool: {
        id: result.tool.id,
        externalName: result.entry.externalName,
        displayName: result.entry.displayName,
        riskLevel: result.tool.riskLevel,
        requiresApproval: result.tool.requiresApproval,
        isEnabled: result.tool.isEnabled,
        policy: {
          allowRuntimeExecution: policy?.allowRuntimeExecution ?? false,
          sandboxOnly: policy?.sandboxOnly ?? true,
          requiresApproval: policy?.requiresApproval ?? true,
          blockedByDefault: policy?.blockedByDefault ?? true,
        },
      },
      safeguards: {
        readOnly: true,
        runtimeEnabled: false,
        remoteExecutionEnabled: false,
        toolExecutionPerformed: false,
      },
    };
  },

  async listTools(serverId: string, user: AuthenticatedUser, context: RequestContext) {
    const server = await getServerOrThrow(serverId, user);
    const tools = await mcpRepository.listTools(server.id, user.tenant.id, userWorkspaceIds(user));
    await audit({
      user,
      context,
      action: 'mcp.tool.catalog.viewed',
      entity: 'mcp_server',
      entityId: server.id,
      workspaceId: server.workspaceId,
      metadata: { toolCount: tools.length, localDemo: isMcpLocalDemoMetadata(server.metadata) },
    });
    return tools.map(mapMcpTool);
  },

  async createTool(serverId: string, input: McpToolCreateInput, user: AuthenticatedUser, context: RequestContext) {
    const server = await getServerOrThrow(serverId, user);
    assertLocalDemoCatalogMutable(server.metadata);
    if (server.status === 'archived' || server.deletedAt) {
      throw new AppError(409, 'MCP_SERVER_ARCHIVED', 'MCP server arquivado nao aceita novas tools.');
    }

    const tool = await mcpRepository.createTool({
      ...input,
      tenantId: user.tenant.id,
      workspaceId: server.workspaceId,
      mcpServerId: server.id,
    });

    await audit({
      user,
      context,
      action: 'mcp_tool_created',
      entity: 'mcp_tool',
      entityId: tool.id,
      workspaceId: server.workspaceId,
      metadata: {
        mcpServerId: server.id,
        riskLevel: tool.riskLevel,
        requiresApproval: tool.requiresApproval,
        isEnabled: tool.isEnabled,
      },
    });
    await audit({
      user,
      context,
      action: 'mcp_policy_updated',
      entity: 'mcp_tool_policy',
      entityId: tool.policies?.[0]?.id,
      workspaceId: server.workspaceId,
      metadata: {
        mcpServerId: server.id,
        mcpToolId: tool.id,
        allowRuntimeExecution: false,
        sandboxOnly: true,
      },
    });

    return mapMcpTool(tool);
  },

  async updateTool(toolId: string, input: McpToolUpdateInput, user: AuthenticatedUser, context: RequestContext) {
    const current = await mcpRepository.findTool(toolId, user.tenant.id, userWorkspaceIds(user));
    if (!current) {
      throw new AppError(404, 'MCP_TOOL_NOT_FOUND', 'MCP tool nao encontrada.');
    }
    assertLocalDemoCatalogMutable(current.metadata);
    if (current.remoteCatalogEntry) {
      throw new AppError(409, 'MCP_MATERIALIZED_TOOL_GOVERNANCE_REQUIRED',
        'Ferramenta materializada exige operacao governada; o contrato nao pode ser alterado pelo cadastro comum.');
    }
    if ((input.riskLevel === 'high' || input.riskLevel === 'critical') && input.requiresApproval === false) {
      throw new AppError(422, 'MCP_APPROVAL_REQUIRED', 'Tools high ou critical exigem approval.');
    }

    const tool = await mcpRepository.updateTool(toolId, user.tenant.id, userWorkspaceIds(user), input);
    if (!tool) {
      throw new AppError(404, 'MCP_TOOL_NOT_FOUND', 'MCP tool nao encontrada.');
    }

    await audit({
      user,
      context,
      action: 'mcp_tool_updated',
      entity: 'mcp_tool',
      entityId: tool.id,
      workspaceId: tool.workspaceId,
      metadata: {
        mcpServerId: tool.mcpServerId,
        changedFields: Object.keys(input),
        riskLevel: tool.riskLevel,
        requiresApproval: tool.requiresApproval,
        isEnabled: tool.isEnabled,
      },
    });
    if (Object.keys(input).some((key) => ['riskLevel', 'requiresApproval', 'isEnabled'].includes(key))) {
      await audit({
        user,
        context,
        action: 'mcp_policy_updated',
        entity: 'mcp_tool_policy',
        entityId: tool.policies?.[0]?.id,
        workspaceId: tool.workspaceId,
        metadata: {
          mcpServerId: tool.mcpServerId,
          mcpToolId: tool.id,
          allowRuntimeExecution: false,
          sandboxOnly: true,
          requiresApproval: tool.requiresApproval,
        },
      });
    }

    return mapMcpTool(tool);
  },

  async getToolGovernanceAssessment(toolId: string, user: AuthenticatedUser, context: RequestContext) {
    const tool = await mcpRepository.findToolForEligibility(toolId, user.tenant.id, userWorkspaceIds(user));
    if (!tool) throw new AppError(404, 'MCP_TOOL_NOT_FOUND', 'MCP tool nao encontrada.');
    await requireMcpPolicyGovernance(user, context, tool.workspaceId);
    return {
      toolId: tool.id,
      serverId: tool.mcpServerId,
      expectedRevision: toolEligibilityRevision(tool),
      ...assessCorporateReadonlyToolEligibility(tool, {
        remoteConfig: getMcpRemoteConfig(),
        corporateConfig: getCorporateReadonlyConfig(),
      }),
    };
  },

  async grantToolEligibility(
    toolId: string,
    input: McpToolGovernanceEligibilityInput,
    user: AuthenticatedUser,
    context: RequestContext,
  ) {
    const current = await mcpRepository.findToolForEligibility(toolId, user.tenant.id, userWorkspaceIds(user));
    if (!current) throw new AppError(404, 'MCP_TOOL_NOT_FOUND', 'MCP tool nao encontrada.');
    await requireMcpPolicyGovernance(user, context, current.workspaceId);
    if (toolEligibilityRevision(current) !== input.expectedRevision) {
      throw new AppError(409, 'MCP_TOOL_ELIGIBILITY_CONFLICT', 'A revisao mudou. Realize nova avaliacao.');
    }
    const result = await mcpRepository.grantToolEligibility({
      toolId, tenantId: user.tenant.id, workspaceIds: userWorkspaceIds(user),
      expectedRevision: input.expectedRevision,
      config: { remoteConfig: getMcpRemoteConfig(), corporateConfig: getCorporateReadonlyConfig() },
      actorUserId: user.id, requestId: context.requestId,
      ipAddress: context.ipAddress, userAgent: context.userAgent,
      reasonHash: createHash('sha256').update(input.reason).digest('hex'),
      reasonLength: input.reason.length,
    });
    if (result.status === 'not_found') throw new AppError(404, 'MCP_TOOL_NOT_FOUND', 'MCP tool nao encontrada.');
    if (result.status === 'blocked') {
      throw new AppError(409, 'MCP_TOOL_ELIGIBILITY_BLOCKED', 'A avaliacao de elegibilidade foi bloqueada.');
    }
    if (result.status === 'conflict') {
      throw new AppError(409, 'MCP_TOOL_ELIGIBILITY_CONFLICT', 'A revisao mudou. Realize nova avaliacao.');
    }
    // Do not return raw server credentials or mutate bindings/catalog/grants.
    return { tool: mapMcpTool(result.tool), requiresExecutionApproval: true, executionAuthorized: false };
  },

  async revokeRemoteGovernance(
    target: 'server' | 'tool', id: string, input: McpGovernanceRevocationInput,
    user: AuthenticatedUser, context: RequestContext,
  ) {
    const current = target === 'server'
      ? await mcpRepository.findServer(id, user.tenant.id, userWorkspaceIds(user))
      : await mcpRepository.findTool(id, user.tenant.id, userWorkspaceIds(user));
    if (!current) throw new AppError(404, 'MCP_GOVERNANCE_TARGET_NOT_FOUND', 'Recurso MCP nao encontrado.');
    assertLocalDemoCatalogMutable(current.metadata);
    await requireMcpPolicyGovernance(user, context, current.workspaceId);
    const result = await mcpRepository.revokeRemoteGovernance({
      target, id, tenantId: user.tenant.id, workspaceIds: userWorkspaceIds(user),
      actorUserId: user.id, requestId: context.requestId,
      ipAddress: context.ipAddress, userAgent: context.userAgent,
      reasonHash: createHash('sha256').update(input.reason).digest('hex'), reasonLength: input.reason.length,
    });
    if (result.status === 'not_found') throw new AppError(404, 'MCP_GOVERNANCE_TARGET_NOT_FOUND', 'Recurso MCP nao encontrado.');
    if (result.status !== 'revoked') throw new AppError(409, 'MCP_GOVERNANCE_REVOCATION_BLOCKED', 'Revogacao bloqueada ou concorrente. Atualize e tente novamente.');
    return result;
  },

  async archiveTool(toolId: string, user: AuthenticatedUser, context: RequestContext) {
    const current = await mcpRepository.findTool(toolId, user.tenant.id, userWorkspaceIds(user));
    if (!current) {
      throw new AppError(404, 'MCP_TOOL_NOT_FOUND', 'MCP tool nao encontrada.');
    }
    assertLocalDemoCatalogMutable(current.metadata);
    if (current.remoteCatalogEntry) {
      throw new AppError(409, 'MCP_MATERIALIZED_TOOL_GOVERNANCE_REQUIRED',
        'Ferramenta materializada exige operacao governada; o contrato nao pode ser alterado pelo cadastro comum.');
    }
    const tool = await mcpRepository.archiveTool(toolId, user.tenant.id, userWorkspaceIds(user));
    if (!tool) {
      throw new AppError(404, 'MCP_TOOL_NOT_FOUND', 'MCP tool nao encontrada.');
    }

    await audit({
      user,
      context,
      action: 'mcp_tool_archived',
      entity: 'mcp_tool',
      entityId: tool.id,
      workspaceId: tool.workspaceId,
      metadata: { mcpServerId: current.mcpServerId, riskLevel: current.riskLevel },
    });

    return mapMcpTool(tool);
  },

  async listResources(serverId: string, user: AuthenticatedUser) {
    const server = await getServerOrThrow(serverId, user);
    const resources = await mcpRepository.listResources(server.id, user.tenant.id, userWorkspaceIds(user));
    return resources.map(mapMcpResource);
  },

  async createResource(serverId: string, input: McpResourceCreateInput, user: AuthenticatedUser, context: RequestContext) {
    const server = await getServerOrThrow(serverId, user);
    assertLocalDemoCatalogMutable(server.metadata);
    if (server.status === 'archived' || server.deletedAt) {
      throw new AppError(409, 'MCP_SERVER_ARCHIVED', 'MCP server arquivado nao aceita novos resources.');
    }
    const resource = await mcpRepository.createResource({
      ...input,
      tenantId: user.tenant.id,
      workspaceId: server.workspaceId,
      mcpServerId: server.id,
    });
    await audit({
      user,
      context,
      action: 'mcp_resource_created',
      entity: 'mcp_resource',
      entityId: resource.id,
      workspaceId: server.workspaceId,
      metadata: { mcpServerId: server.id, mimeType: resource.mimeType },
    });
    return mapMcpResource(resource);
  },

  async listPrompts(serverId: string, user: AuthenticatedUser) {
    const server = await getServerOrThrow(serverId, user);
    const prompts = await mcpRepository.listPrompts(server.id, user.tenant.id, userWorkspaceIds(user));
    return prompts.map(mapMcpPrompt);
  },

  async createPrompt(serverId: string, input: McpPromptCreateInput, user: AuthenticatedUser, context: RequestContext) {
    const server = await getServerOrThrow(serverId, user);
    assertLocalDemoCatalogMutable(server.metadata);
    if (server.status === 'archived' || server.deletedAt) {
      throw new AppError(409, 'MCP_SERVER_ARCHIVED', 'MCP server arquivado nao aceita novos prompts.');
    }
    const prompt = await mcpRepository.createPrompt({
      ...input,
      tenantId: user.tenant.id,
      workspaceId: server.workspaceId,
      mcpServerId: server.id,
    });
    await audit({
      user,
      context,
      action: 'mcp_prompt_created',
      entity: 'mcp_prompt',
      entityId: prompt.id,
      workspaceId: server.workspaceId,
      metadata: { mcpServerId: server.id, hasTemplate: Boolean(prompt.template) },
    });
    return mapMcpPrompt(prompt);
  },

  async listBindings(assistantId: string, user: AuthenticatedUser) {
    const assistant = await getAssistantOrThrow(assistantId, user);
    const bindings = await mcpRepository.listBindings(assistant.id, user.tenant.id, userWorkspaceIds(user));
    return bindings.map(mapAssistantMcpBinding);
  },

  async listCatalogBindings(user: AuthenticatedUser) {
    const bindings = await mcpRepository.listCatalogBindings(user.tenant.id, userWorkspaceIds(user));
    return bindings.map(mapAssistantMcpBinding);
  },

  async createBinding(assistantId: string, input: AssistantMcpBindingCreateInput, user: AuthenticatedUser, context: RequestContext) {
    const assistant = await getAssistantOrThrow(assistantId, user);
    const server = await getServerOrThrow(input.mcpServerId, user);
    if (server.status !== 'active' || server.deletedAt) {
      throw new AppError(409, 'MCP_SERVER_NOT_BINDABLE', 'MCP server deve estar ativo para ser vinculado.');
    }
    if (assistant.workspaceId !== server.workspaceId) {
      await recordDenied(user, context, assistant.workspaceId, 'mcpBindingWorkspaceScope');
      throw new AppError(403, 'WORKSPACE_SCOPE_MISMATCH', 'MCP server e assistente devem pertencer ao mesmo workspace.');
    }

    if (isRemoteMcpServerType(server.serverType) && !input.mcpToolId) {
      throw new AppError(
        422,
        'MCP_REMOTE_BINDING_TOOL_REQUIRED',
        'Bindings de servidores MCP remotos exigem uma ferramenta explícita.',
      );
    }

    const tool = input.mcpToolId ? await mcpRepository.findTool(input.mcpToolId, user.tenant.id, userWorkspaceIds(user)) : null;
    if (input.mcpToolId && (!tool || tool.mcpServerId !== server.id)) {
      throw new AppError(404, 'MCP_TOOL_NOT_FOUND', 'MCP tool nao encontrada no server informado.');
    }
    const governedRemoteMaterializedTool = tool ? isGovernedRemoteMaterializedToolBindable(tool) : false;

    if (tool?.deletedAt) {
      throw new AppError(
        409,
        'MCP_TOOL_NOT_BINDABLE',
        'MCP tool arquivada não pode ser vinculada.',
      );
    }

    if (tool && (!tool.isEnabled || tool.remoteCatalogEntry) && !governedRemoteMaterializedTool) {
      throw new AppError(
        409,
        'MCP_TOOL_NOT_BINDABLE',
        'MCP tool deve estar habilitada para ser vinculada.',
      );
    }

    if (governedRemoteMaterializedTool) {
      assertClosedGovernedRemoteBindingCreate(input);
    }
    if (isMcpLocalDemoMetadata(server.metadata)) {
      const toolMetadata = tool?.metadata;
      if (
        !tool
        || !isMcpLocalDemoMetadata(toolMetadata)
        || input.mode !== 'sandbox_only'
        || input.requiresApprovalOverride === false
      ) {
        throw new AppError(
          422,
          'MCP_LOCAL_DEMO_BINDING_GOVERNANCE_REQUIRED',
          'Bindings do demo local exigem tool explícita, modo sandbox_only e approval preservado.',
        );
      }
    }
    if (tool && (tool.requiresApproval || requiresApprovalForRisk(tool.riskLevel)) && input.requiresApprovalOverride === false) {
      throw new AppError(422, 'MCP_APPROVAL_REQUIRED', 'Esta MCP tool exige approval e nao aceita override falso.');
    }

    const binding = await mcpRepository.createBinding({
      ...input,
      mcpToolId: input.mcpToolId ?? null,

      ...(governedRemoteMaterializedTool
        ? {
            isEnabled: false,
            mode: 'disabled' as const,
            requiresApprovalOverride: true,
          }
        : {}),

      tenantId: user.tenant.id,
      workspaceId: assistant.workspaceId,
      assistantId: assistant.id,
      createdById: user.id,
    });

    await audit({
      user,
      context,
      action: 'mcp_binding_created',
      entity: 'assistant_mcp_binding',
      entityId: binding.id,
      workspaceId: assistant.workspaceId,
      metadata: {
        assistantId: assistant.id,
        mcpServerId: input.mcpServerId,
        mcpToolId: input.mcpToolId,
        mode: binding.mode,
        requiresApprovalEffective: tool?.requiresApproval ?? binding.requiresApprovalOverride ?? true,
      },
    });

    return mapAssistantMcpBinding(binding);
  },

  async updateBinding(
    assistantId: string,
    bindingId: string,
    input: AssistantMcpBindingUpdateInput,
    user: AuthenticatedUser,
    context: RequestContext,
  ) {
    const assistant = await getAssistantOrThrow(assistantId, user);
    const current = (await mcpRepository.listBindings(assistant.id, user.tenant.id, userWorkspaceIds(user))).find((binding) => binding.id === bindingId);
    if (!current) {
      throw new AppError(404, 'MCP_BINDING_NOT_FOUND', 'Binding MCP nao encontrado.');
    }
    assertLocalDemoCatalogMutable(current.server?.metadata);

    // Presence of a materialized catalog relationship is sufficient to keep
    // a binding closed, even if the tool has become eligible or inconsistent.
    const governedRemoteMaterializedTool = Boolean(current.tool?.remoteCatalogEntry);

    if (governedRemoteMaterializedTool) {
      assertClosedGovernedRemoteBindingUpdate(input);
    }

    if (
      current.tool
      && (
        current.tool.requiresApproval
        || requiresApprovalForRisk(current.tool.riskLevel)
      )
      && input.requiresApprovalOverride === false
    ) {
      throw new AppError(
        422,
        'MCP_APPROVAL_REQUIRED',
        'Esta MCP tool exige approval e nao aceita override falso.',
      );
    }

    const effectiveInput = governedRemoteMaterializedTool
      ? {
          ...input,
          isEnabled: false,
          mode: 'disabled' as const,
          requiresApprovalOverride: true,
        }
      : input;

    const binding = await mcpRepository.updateBinding(
      assistant.id,
      bindingId,
      user.tenant.id,
      userWorkspaceIds(user),
      effectiveInput,
    );

    if (!binding) {
      throw new AppError(
        404,
        'MCP_BINDING_NOT_FOUND',
        'Binding MCP nao encontrado.',
      );
    }

    await audit({
      user,
      context,
      action: 'mcp_binding_updated',
      entity: 'assistant_mcp_binding',
      entityId: binding.id,
      workspaceId: assistant.workspaceId,
      metadata: {
        assistantId: assistant.id,
        mcpServerId: binding.mcpServerId,
        mcpToolId: binding.mcpToolId,
        changedFields: Object.keys(effectiveInput),
        isEnabled: binding.isEnabled,
      },
    });

    return mapAssistantMcpBinding(binding);
  },

  async removeBinding(assistantId: string, bindingId: string, user: AuthenticatedUser, context: RequestContext) {
    const assistant = await getAssistantOrThrow(assistantId, user);
    const current = (await mcpRepository.listBindings(assistant.id, user.tenant.id, userWorkspaceIds(user))).find((item) => item.id === bindingId);
    if (!current) {
      throw new AppError(404, 'MCP_BINDING_NOT_FOUND', 'Binding MCP nao encontrado.');
    }
    assertLocalDemoCatalogMutable(current.server?.metadata);
    const binding = await mcpRepository.disableBinding(assistant.id, bindingId, user.tenant.id, userWorkspaceIds(user));
    if (!binding) {
      throw new AppError(404, 'MCP_BINDING_NOT_FOUND', 'Binding MCP nao encontrado.');
    }

    await audit({
      user,
      context,
      action: 'mcp_binding_removed',
      entity: 'assistant_mcp_binding',
      entityId: binding.id,
      workspaceId: assistant.workspaceId,
      metadata: {
        assistantId: assistant.id,
        mcpServerId: binding.mcpServerId,
        mcpToolId: binding.mcpToolId,
        removalMode: 'soft_disable',
      },
    });
  },

  async precheckSandboxExecution(assistantId: string, input: McpExecutionRequestInput, user: AuthenticatedUser, context: RequestContext) {
    const precheck = await buildMcpExecutionPrecheck(assistantId, input, user, context);
    await audit({
      user,
      context,
      action: precheck.canExecute ? 'mcp_execution_precheck_allowed' : 'mcp_execution_precheck_blocked',
      entity: 'mcp_execution_precheck',
      entityId: precheck.tool.id,
      workspaceId: precheck.assistant.workspaceId,
      metadata: {
        assistantId: precheck.assistant.id,
        mcpServerId: precheck.tool.mcpServerId,
        mcpToolId: precheck.tool.id,
        agentRunId: input.agentRunId,
        mode: precheck.mode,
        status: precheck.status,
        riskLevel: precheck.policy.riskLevel,
        requiresApproval: precheck.policy.requiresApproval,
        reasons: precheck.reasons,
      },
    });
    return publicPrecheck(precheck);
  },

  async runSandboxToolCall(assistantId: string, input: McpExecutionRequestInput, user: AuthenticatedUser, context: RequestContext) {
    const precheck = await buildMcpExecutionPrecheck(assistantId, input, user, context);
    await audit({
      user,
      context,
      action: precheck.canExecute ? 'mcp_execution_precheck_allowed' : 'mcp_execution_precheck_blocked',
      entity: 'mcp_execution_precheck',
      entityId: precheck.tool.id,
      workspaceId: precheck.assistant.workspaceId,
      metadata: {
        assistantId: precheck.assistant.id,
        mcpServerId: precheck.tool.mcpServerId,
        mcpToolId: precheck.tool.id,
        agentRunId: input.agentRunId,
        mode: precheck.mode,
        status: precheck.status,
        riskLevel: precheck.policy.riskLevel,
        requiresApproval: precheck.policy.requiresApproval,
        reasons: precheck.reasons,
      },
    });

    if (isMcpLocalDemoMetadata(precheck.tool.metadata)) {
      await audit({
        user,
        context,
        action: 'mcp.precheck.blocked',
        entity: 'mcp_tool',
        entityId: precheck.tool.id,
        workspaceId: precheck.assistant.workspaceId,
        metadata: {
          assistantId: precheck.assistant.id,
          mcpServerId: precheck.tool.mcpServerId,
          mode: 'precheck_only',
          remoteExecution: false,
          externalNetworkAllowed: false,
          writeToolsAllowed: false,
        },
      });
      throw new AppError(
        409,
        'MCP_LOCAL_DEMO_PRECHECK_ONLY',
        'O catálogo demo local permite somente precheck determinístico; nenhuma tool é executada.',
      );
    }

    const now = new Date();
    const inputPreview = previewInput(input.input);
    const baseCallInput = {
      tenantId: user.tenant.id,
      workspaceId: precheck.assistant.workspaceId,
      assistantId: precheck.assistant.id,
      assistantVersionId: selectVersionId(precheck.assistant, precheck.agentRun),
      agentRunId: precheck.agentRun?.id ?? input.agentRunId ?? null,
      mcpServerId: precheck.tool.mcpServerId,
      mcpToolId: precheck.tool.id,
      assistantMcpBindingId: precheck.binding?.id ?? null,
      requestedByUserId: user.id,
      mode: precheck.mode,
      riskLevelSnapshot: precheck.tool.riskLevel,
      approvalRequiredSnapshot: precheck.policy.requiresApproval,
      requestId: context.requestId,
      traceId: precheck.traceId,
      inputHash: inputHash(input.input),
      inputPreview,
      policySnapshot: policySnapshot(precheck),
      metadata: {
        sandbox: true,
        externalMcpCall: false,
        toolName: precheck.tool.name,
      } as Prisma.InputJsonValue,
    };

    if (!precheck.canExecute) {
      const status = precheck.status === 'approval_required' ? 'approval_required' : 'blocked';
      const call = await mcpRepository.createMcpToolCallWithEvents({
        ...baseCallInput,
        status,
        errorCode: precheck.reasons[0],
        errorMessage: status === 'approval_required' ? 'Tool MCP exige approval antes da execucao.' : 'Tool MCP bloqueada por policy.',
        startedAt: now,
        completedAt: now,
        durationMs: 0,
        events: [
          {
            type: 'precheck_started',
            message: 'Precheck MCP sandbox iniciado.',
            metadata: { mode: precheck.mode, requestId: context.requestId } as Prisma.InputJsonValue,
          },
          {
            type: status,
            message: status === 'approval_required' ? 'Tool MCP exige approval.' : 'Tool MCP bloqueada por policy.',
            metadata: { reasons: precheck.reasons, riskLevel: precheck.tool.riskLevel } as Prisma.InputJsonValue,
          },
        ],
        agentRunEvents: precheck.agentRun
          ? agentRunEvents({
              tool: precheck.tool,
              traceId: precheck.traceId,
              status,
              reasons: precheck.reasons,
            })
          : undefined,
      });

      await audit({
        user,
        context,
        action: 'mcp_tool_call_created',
        entity: 'mcp_tool_call',
        entityId: call.id,
        workspaceId: precheck.assistant.workspaceId,
        metadata: {
          assistantId: precheck.assistant.id,
          mcpServerId: precheck.tool.mcpServerId,
          mcpToolId: precheck.tool.id,
          agentRunId: precheck.agentRun?.id,
          status,
          riskLevel: precheck.tool.riskLevel,
        },
      });
      await audit({
        user,
        context,
        action: status === 'approval_required' ? 'mcp_tool_call_approval_required' : 'mcp_tool_call_blocked',
        entity: 'mcp_tool_call',
        entityId: call.id,
        workspaceId: precheck.assistant.workspaceId,
        metadata: {
          assistantId: precheck.assistant.id,
          mcpServerId: precheck.tool.mcpServerId,
          mcpToolId: precheck.tool.id,
          agentRunId: precheck.agentRun?.id,
          status,
          reasons: precheck.reasons,
          riskLevel: precheck.tool.riskLevel,
        },
      });
      return mapMcpToolCall(call);
    }

    const startedAt = new Date();
    const outputPreview = sandboxOutput(precheck.tool, inputPreview);
    const completedAt = new Date();
    const durationMs = Math.max(1, completedAt.getTime() - startedAt.getTime());
    const call = await mcpRepository.createMcpToolCallWithEvents({
      ...baseCallInput,
      status: 'completed',
      outputPreview,
      startedAt,
      completedAt,
      durationMs,
      events: [
        {
          type: 'precheck_started',
          message: 'Precheck MCP sandbox iniciado.',
          metadata: { mode: precheck.mode, requestId: context.requestId } as Prisma.InputJsonValue,
        },
        {
          type: 'precheck_passed',
          message: 'Precheck MCP sandbox aprovado.',
          metadata: { riskLevel: precheck.tool.riskLevel } as Prisma.InputJsonValue,
        },
        {
          type: 'execution_started',
          message: 'Execucao sandbox local iniciada.',
          metadata: { sandbox: true, externalMcpCall: false } as Prisma.InputJsonValue,
        },
        {
          type: 'execution_completed',
          message: 'Execucao sandbox local concluida sem chamada MCP externa.',
          metadata: { durationMs, outputPreview } as Prisma.InputJsonValue,
        },
      ],
      agentRunEvents: precheck.agentRun
        ? agentRunEvents({
            tool: precheck.tool,
            traceId: precheck.traceId,
            status: 'completed',
          })
        : undefined,
    });

    await audit({
      user,
      context,
      action: 'mcp_tool_call_created',
      entity: 'mcp_tool_call',
      entityId: call.id,
      workspaceId: precheck.assistant.workspaceId,
      metadata: {
        assistantId: precheck.assistant.id,
        mcpServerId: precheck.tool.mcpServerId,
        mcpToolId: precheck.tool.id,
        agentRunId: precheck.agentRun?.id,
        status: 'completed',
        riskLevel: precheck.tool.riskLevel,
      },
    });
    await audit({
      user,
      context,
      action: 'mcp_tool_call_completed',
      entity: 'mcp_tool_call',
      entityId: call.id,
      workspaceId: precheck.assistant.workspaceId,
      metadata: {
        assistantId: precheck.assistant.id,
        mcpServerId: precheck.tool.mcpServerId,
        mcpToolId: precheck.tool.id,
        agentRunId: precheck.agentRun?.id,
        mode: precheck.mode,
        durationMs,
        riskLevel: precheck.tool.riskLevel,
      },
    });
    return mapMcpToolCall(call);
  },

  async listAssistantToolCalls(assistantId: string, user: AuthenticatedUser, query: McpToolCallsQuery) {
    const assistant = await getAssistantOrThrow(assistantId, user);
    const result = await mcpRepository.listMcpToolCalls(user.tenant.id, userWorkspaceIds(user), query, assistant.id);
    return {
      data: result.data.map(mapMcpToolCall),
      pagination: paginationMeta(query, result.total),
    };
  },

  async listToolCalls(user: AuthenticatedUser, query: McpToolCallsQuery) {
    const result = await mcpRepository.listMcpToolCalls(user.tenant.id, userWorkspaceIds(user), query);
    return {
      data: result.data.map(mapMcpToolCall),
      pagination: paginationMeta(query, result.total),
    };
  },

  async getToolCall(toolCallId: string, user: AuthenticatedUser) {
    const call = await mcpRepository.findMcpToolCall(toolCallId, user.tenant.id, userWorkspaceIds(user));
    if (!call) {
      throw new AppError(404, 'MCP_TOOL_CALL_NOT_FOUND', 'Tool call MCP nao encontrada.');
    }
    return mapMcpToolCall(call);
  },

  async listToolCallEvents(toolCallId: string, user: AuthenticatedUser) {
    const call = await mcpRepository.findMcpToolCall(toolCallId, user.tenant.id, userWorkspaceIds(user));
    if (!call) {
      throw new AppError(404, 'MCP_TOOL_CALL_NOT_FOUND', 'Tool call MCP nao encontrada.');
    }
    const events = await mcpRepository.listMcpToolCallEvents(call.id, user.tenant.id, userWorkspaceIds(user));
    return events.map(mapMcpToolCallEvent);
  },
};
