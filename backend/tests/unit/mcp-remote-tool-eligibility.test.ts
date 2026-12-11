import { describe, expect, it } from 'vitest';
import { assessCorporateReadonlyToolEligibility, toolEligibilityRevision, type McpToolEligibilitySnapshot } from '../../src/modules/mcp/remote/mcp-remote-tool-eligibility';
import { corporateReadonlyInputSchema, corporateReadonlyOutputSchema } from '../../src/modules/mcp/remote/corporate-readonly/corporate-readonly.transport';
import type { McpRemoteServerAssessmentInput } from '../../src/modules/mcp/remote/mcp-remote-server-assessment';

const origin = 'https://status.example.test';
const secretRef = 'env://ORCHESTRA_CORPORATE_READONLY_STATUS_TOKEN';
const now = new Date('2026-12-10T10:00:00Z');
const scope = { tenantId: 'tenant', workspaceId: 'workspace', mcpServerId: 'server' };
const hash = 'a'.repeat(64);
const hashes = { catalogHash: hash, specHash: hash, snapshotHash: hash, lastPlanHash: hash, lastApplyHash: hash };
const config: Omit<McpRemoteServerAssessmentInput, 'server'> = {
  remoteConfig: {
    remoteEnabled: true, discoveryEnabled: true, executionEnabled: true, readOnlyEnabled: true,
    egressAllowlist: origin, defaultTimeoutMs: 1000, maxTimeoutMs: 5000, maxResponseBytes: 4096,
    requireSecretRef: true, allowWriteTools: false, allowInsecureLocalDemo: false, environment: 'production',
  },
  corporateConfig: { enabled: true, allowedOrigin: origin, timeoutMs: 1000, maxResponseBytes: 4096 },
  environment: { ORCHESTRA_CORPORATE_READONLY_STATUS_TOKEN: 'synthetic-credential-test' },
};
const closed = { allowRuntimeExecution: false, sandboxOnly: true, blockedByDefault: true, requiresApproval: true };
const policy = { ...scope, ...closed, id: 'policy', mcpToolId: 'tool', metadata: null, createdAt: now, updatedAt: now };
function fixture(): McpToolEligibilitySnapshot {
  // JSON round trip mirrors Prisma's plain JSON representation, not readonly TS tuples.
  const inputSchema = JSON.parse(JSON.stringify(corporateReadonlyInputSchema));
  const outputSchema = JSON.parse(JSON.stringify(corporateReadonlyOutputSchema));
  return {
    ...scope, id: 'tool', name: 'corporate.status.read', description: 'Read corporate status.',
    riskLevel: 'low', requiresApproval: true, isEnabled: false, inputSchema, outputSchema,
    deletedAt: null, updatedAt: now,
    metadata: { ...hashes, source: 'remote_catalog_materialization', remoteCatalog: true,
      remoteCatalogEntryId: 'entry', externalName: 'corporate.status.read', readOnly: true,
      noRuntimeExecution: true, noRemoteExecution: true },
    server: { id: 'server', tenantId: scope.tenantId, workspaceId: scope.workspaceId,
      serverType: 'remote', status: 'active', trustLevel: 'trusted', riskLevel: 'low',
      baseUrl: origin, authType: 'bearer', secretRef, deletedAt: null, updatedAt: now,
      policies: [{ ...policy, id: 'general', mcpToolId: null, requiresApproval: false }], bindings: [] },
    policies: [{ ...policy }],
    remoteCatalogEntry: { ...scope, ...closed, ...hashes, id: 'entry', externalName: 'corporate.status.read',
      displayName: 'Corporate Status Read', description: 'Read corporate status.', source: 'remote_discovery',
      lifecycleStatus: 'approved_for_catalog', riskLevel: 'low', inputSchema, outputSchema,
      approvalMode: 'manual', runtimeEnabled: false, remoteExecutionEnabled: false,
      snapshotId: 'snapshot', lastPlanId: 'plan', lastApplyId: 'apply', revision: 1,
      importedByUserId: 'actor', importedAt: now, approvedByUserId: 'actor', approvedAt: now,
      deprecatedByUserId: null, deprecatedAt: null, deprecationReasonHash: null,
      materializedMcpToolId: 'tool', internalMetadata: null, createdAt: now, updatedAt: now, deletedAt: null },
    bindings: [{ ...scope, id: 'binding', assistantId: 'assistant', mcpToolId: 'tool',
      isEnabled: false, mode: 'disabled', requiresApprovalOverride: true,
      createdById: 'actor', createdAt: now, updatedAt: now }],
    executionApprovals: [],
  };
}

type Case = [string, (tool: McpToolEligibilitySnapshot) => void, string];
const negatives: Case[] = [
  ['restricted server', t => { t.server.trustLevel = 'restricted'; }, 'server_not_classified'],
  ['medium server risk', t => { t.server.riskLevel = 'medium'; }, 'server_not_classified'],
  ['unapproved origin', t => { t.server.baseUrl = 'https://other.example.test'; }, 'server_assessment_blocked'],
  ['cross tenant server', t => { t.server.tenantId = 'other'; }, 'scope_mismatch'],
  ['enabled tool', t => { t.isEnabled = true; }, 'tool_not_closed'],
  ['archived tool', t => { t.deletedAt = now; }, 'tool_not_closed'],
  ['unknown tool', t => { t.name = 'other.status.read'; }, 'tool_not_supported'],
  ['no approval', t => { t.requiresApproval = false; }, 'tool_not_supported'],
  ['medium risk', t => { t.riskLevel = 'medium'; }, 'tool_not_supported'],
  ['missing catalog', t => { t.remoteCatalogEntry = null; }, 'catalog_not_approved_or_closed'],
  ['deprecated catalog', t => { t.remoteCatalogEntry!.deprecatedAt = now; }, 'catalog_not_approved_or_closed'],
  ['catalog runtime flag', t => { t.remoteCatalogEntry!.runtimeEnabled = true; }, 'catalog_not_approved_or_closed'],
  ['cross workspace catalog', t => { t.remoteCatalogEntry!.workspaceId = 'other'; }, 'catalog_not_approved_or_closed'],
  ['missing approval actor', t => { t.remoteCatalogEntry!.approvedByUserId = null; }, 'catalog_not_approved_or_closed'],
  ['changed catalog hash', t => { t.remoteCatalogEntry!.catalogHash = 'b'.repeat(64); }, 'materialization_integrity_failed'],
  ['missing metadata', t => { t.metadata = null; }, 'materialization_integrity_failed'],
  ['changed schema', t => { t.inputSchema = { type: 'object' }; }, 'tool_contract_mismatch'],
  ['changed description', t => { t.description = 'Delete corporate status.'; }, 'dangerous_operation'],
  ['missing tool policy', t => { t.policies = []; }, 'tool_policy_not_closed'],
  ['open tool policy', t => { t.policies[0].allowRuntimeExecution = true; }, 'tool_policy_not_closed'],
  ['open general policy', t => { t.server.policies[0].sandboxOnly = false; }, 'server_policy_not_closed'],
  ['server-wide binding', t => { t.server.bindings = [{ id: 'wide' }]; }, 'bindings_not_closed'],
  ['missing exact binding', t => { t.bindings = []; }, 'bindings_not_closed'],
  ['enabled binding', t => { t.bindings[0].isEnabled = true; }, 'bindings_not_closed'],
  ['approval override false', t => { t.bindings[0].requiresApprovalOverride = false; }, 'bindings_not_closed'],
  ['cross scope binding', t => { t.bindings[0].workspaceId = 'other'; }, 'bindings_not_closed'],
  ['existing live grant', t => { t.executionApprovals = [{ id: 'grant' }]; }, 'existing_execution_approvals'],
];

describe('corporate readonly tool eligibility assessment', () => {
  it('returns a structural candidate without changing state or disclosing credentials', () => {
    const tool = fixture();
    const before = structuredClone(tool);
    const result = assessCorporateReadonlyToolEligibility(tool, config);
    expect(result).toMatchObject({ status: 'candidate', reasons: [], serverReasons: [],
      eligibleForAdministrativeReview: true, requiresExecutionApproval: true,
      dnsChecked: false, transportChecked: false, externalMcpCalled: false, executionAuthorized: false });
    expect(tool).toEqual(before);
    expect(JSON.stringify(result)).not.toContain(origin);
    expect(JSON.stringify(result)).not.toContain(secretRef);
    expect(JSON.stringify(result)).not.toContain(config.environment!.ORCHESTRA_CORPORATE_READONLY_STATUS_TOKEN);
  });
  it.each(negatives)('blocks %s', (_name, mutate, reason) => {
    const tool = fixture();
    mutate(tool);
    const result = assessCorporateReadonlyToolEligibility(tool, config);
    expect(result.status).toBe('blocked');
    expect(result.reasons).toContain(reason);
    expect(result.executionAuthorized).toBe(false);
  });
});


describe('eligibility revision', () => {
  it('changes when a related catalog revision, policy or binding changes', () => {
    const tool = fixture();
    const revision = toolEligibilityRevision(tool);
    expect(revision).toMatch(/^[a-f0-9]{64}$/);
    tool.remoteCatalogEntry!.revision += 1;
    expect(toolEligibilityRevision(tool)).not.toBe(revision);
    const next = toolEligibilityRevision(tool);
    tool.policies[0].updatedAt = new Date(now.getTime() + 1000);
    expect(toolEligibilityRevision(tool)).not.toBe(next);
    const policyRevision = toolEligibilityRevision(tool);
    tool.bindings[0].updatedAt = new Date(now.getTime() + 2000);
    expect(toolEligibilityRevision(tool)).not.toBe(policyRevision);
  });

  it('is stable under binding order changes and contains no credential references', () => {
    const tool = fixture();
    tool.bindings.push({ ...tool.bindings[0], id: 'another-binding' });
    const revision = toolEligibilityRevision(tool);
    tool.bindings.reverse();
    expect(toolEligibilityRevision(tool)).toBe(revision);
    expect(revision).not.toContain(secretRef);
  });
});
