import { isDeepStrictEqual } from 'node:util';
import { createHash } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { assessCorporateReadonlyServer, type McpRemoteServerAssessmentInput } from './mcp-remote-server-assessment';
import { hasDangerousMcpRemoteOperation } from './mcp-remote-readonly-policy';
import {
  corporateReadonlyToolName,
  corporateReadonlyInputSchema,
  corporateReadonlyOutputSchema,
} from './corporate-readonly/corporate-readonly.transport';

// Full policy and binding sets, not the truncated public catalog projection.
export const mcpToolEligibilitySelect = {
  id: true,
  tenantId: true,
  workspaceId: true,
  mcpServerId: true,
  name: true,
  description: true,
  riskLevel: true,
  requiresApproval: true,
  isEnabled: true,
  inputSchema: true,
  outputSchema: true,
  metadata: true,
  deletedAt: true,
  updatedAt: true,
  server: {
    select: {
      id: true, tenantId: true, workspaceId: true,
      serverType: true, status: true, trustLevel: true, riskLevel: true,
      baseUrl: true, authType: true, secretRef: true, deletedAt: true,
      updatedAt: true,
      policies: { where: { mcpToolId: null } },
      bindings: { where: { mcpToolId: null }, select: { id: true }, take: 1 },
    },
  },
  policies: true,
  remoteCatalogEntry: true,
  bindings: true,
  executionApprovals: {
    where: { status: { in: ['pending', 'approved', 'claimed'] } },
    select: { id: true },
    take: 1,
  },
} satisfies Prisma.McpToolSelect;

export type McpToolEligibilitySnapshot = Prisma.McpToolGetPayload<{
  select: typeof mcpToolEligibilitySelect;
}>;

type AssessmentConfig = Omit<McpRemoteServerAssessmentInput, 'server'>;

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : undefined;
}

function closedPolicy(policy: { allowRuntimeExecution: boolean; sandboxOnly: boolean; blockedByDefault: boolean }) {
  return policy.allowRuntimeExecution === false
    && policy.sandboxOnly === true && policy.blockedByDefault === true;
}

// Structural assessment only. Never updates catalog, policies, bindings or grants.
export function assessCorporateReadonlyToolEligibility(
  tool: McpToolEligibilitySnapshot,
  config: AssessmentConfig,
) {
  const reasons: string[] = [];
  const serverAssessment = assessCorporateReadonlyServer({ ...config, server: tool.server });
  if (serverAssessment.status !== 'candidate') reasons.push('server_assessment_blocked');
  if (tool.server.trustLevel !== 'trusted' || tool.server.riskLevel !== 'low') {
    reasons.push('server_not_classified');
  }
  const scoped = (row: { tenantId: string; workspaceId: string; mcpServerId: string }) =>
    row.tenantId === tool.tenantId && row.workspaceId === tool.workspaceId
    && row.mcpServerId === tool.mcpServerId;
  if (tool.server.id !== tool.mcpServerId || tool.server.tenantId !== tool.tenantId
    || tool.server.workspaceId !== tool.workspaceId) reasons.push('scope_mismatch');
  if (tool.deletedAt || tool.isEnabled !== false) reasons.push('tool_not_closed');
  if (tool.name !== corporateReadonlyToolName || tool.riskLevel !== 'low'
    || tool.requiresApproval !== true) reasons.push('tool_not_supported');
  const metadata = record(tool.metadata);
  const entry = tool.remoteCatalogEntry;
  if (!entry || !scoped(entry) || entry.deletedAt || entry.deprecatedAt
    || entry.lifecycleStatus !== 'approved_for_catalog'
    || entry.source !== 'remote_discovery' || !entry.approvedAt || !entry.approvedByUserId
    || entry.materializedMcpToolId !== tool.id || entry.externalName !== tool.name
    || entry.riskLevel !== 'low' || entry.requiresApproval !== true
    || entry.approvalMode !== 'manual' || !closedPolicy(entry)
    || entry.runtimeEnabled !== false || entry.remoteExecutionEnabled !== false) {
    reasons.push('catalog_not_approved_or_closed');
  }
  if (!metadata || !entry || metadata.source !== 'remote_catalog_materialization'
    || metadata.remoteCatalog !== true || metadata.remoteCatalogEntryId !== entry.id
    || metadata.externalName !== tool.name || metadata.readOnly !== true
    || metadata.noRuntimeExecution !== true || metadata.noRemoteExecution !== true
    || !(['catalogHash', 'specHash', 'snapshotHash', 'lastPlanHash', 'lastApplyHash'] as const).every(
      (key) => /^[a-f0-9]{64}$/.test(entry[key]) && metadata[key] === entry[key],
    )) reasons.push('materialization_integrity_failed');
  if (!entry || tool.description !== entry.description
    || !isDeepStrictEqual(tool.inputSchema, entry.inputSchema)
    || !isDeepStrictEqual(tool.outputSchema, entry.outputSchema)
    || !isDeepStrictEqual(tool.inputSchema, corporateReadonlyInputSchema)
    || !isDeepStrictEqual(tool.outputSchema, corporateReadonlyOutputSchema)) {
    reasons.push('tool_contract_mismatch');
  }
  if (hasDangerousMcpRemoteOperation({
    externalName: tool.name, displayName: tool.name, description: tool.description,
    inputSchema: tool.inputSchema, outputSchema: tool.outputSchema, metadata: tool.metadata,
    riskLevel: tool.riskLevel, requiresApproval: tool.requiresApproval, readOnly: metadata?.readOnly,
  })) reasons.push('dangerous_operation');
  const policy = tool.policies[0];
  if (tool.policies.length !== 1 || !policy || !scoped(policy)
    || policy.mcpToolId !== tool.id || !closedPolicy(policy) || policy.requiresApproval !== true) {
    reasons.push('tool_policy_not_closed');
  }
  const general = tool.server.policies[0];
  if (tool.server.policies.length !== 1 || !general || !scoped(general)
    || general.mcpToolId !== null || !closedPolicy(general)) reasons.push('server_policy_not_closed');
  if (tool.server.bindings.length > 0 || tool.bindings.length === 0 || tool.bindings.some((binding) =>
    !scoped(binding) || binding.mcpToolId !== tool.id || binding.isEnabled !== false
    || binding.mode !== 'disabled' || binding.requiresApprovalOverride !== true)) {
    reasons.push('bindings_not_closed');
  }
  if (tool.executionApprovals.length > 0) reasons.push('existing_execution_approvals');

  return {
    status: reasons.length === 0 ? 'candidate' as const : 'blocked' as const,
    eligibleForAdministrativeReview: reasons.length === 0,
    requiresAdministrativeDecision: true as const,
    requiresExecutionApproval: true as const,
    reasons,
    serverReasons: serverAssessment.reasons,
    dnsChecked: false as const,
    transportChecked: false as const,
    externalMcpCalled: false as const,
    executionAuthorized: false as const,
  };
}

// Optimistic concurrency token, not an authorization or a credential fingerprint.
// Only identifiers and database revisions enter the public token.
export function toolEligibilityRevision(tool: McpToolEligibilitySnapshot): string {
  const revisions = (rows: Array<{ id: string; updatedAt: Date }>) =>
    rows.map(row => [row.id, row.updatedAt.toISOString()]).sort((a, b) => a[0].localeCompare(b[0]));
  return createHash('sha256').update(JSON.stringify({
    scope: [tool.tenantId, tool.workspaceId, tool.mcpServerId, tool.id],
    tool: tool.updatedAt.toISOString(),
    server: tool.server.updatedAt.toISOString(),
    entry: tool.remoteCatalogEntry ? [tool.remoteCatalogEntry.id,
      tool.remoteCatalogEntry.revision, tool.remoteCatalogEntry.updatedAt.toISOString()] : null,
    policies: revisions(tool.policies),
    serverPolicies: revisions(tool.server.policies),
    bindings: revisions(tool.bindings),
    serverWideBindings: tool.server.bindings.map(row => row.id).sort(),
    outstandingApprovals: tool.executionApprovals.map(row => row.id).sort(),
  })).digest('hex');
}
