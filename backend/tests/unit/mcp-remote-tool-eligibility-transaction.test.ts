import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mcpRepository } from '../../src/modules/mcp/mcp.repository';

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(), findFirst: vi.fn(), updateTool: vi.fn(), updatePolicy: vi.fn(),
  audit: vi.fn(), findUnique: vi.fn(), assess: vi.fn(), revision: vi.fn(),
}));
vi.mock('../../src/infrastructure/prisma/prisma.service', () => ({ prisma: { $transaction: mocks.transaction } }));
vi.mock('../../src/modules/mcp/remote/mcp-remote-tool-eligibility', () => ({
  mcpToolEligibilitySelect: {}, assessCorporateReadonlyToolEligibility: mocks.assess,
  toolEligibilityRevision: mocks.revision,
}));
const now = new Date('2026-12-10T10:00:00Z');
const tool = { id: 'tool', tenantId: 'tenant', workspaceId: 'workspace', mcpServerId: 'server',
  updatedAt: now, server: { updatedAt: now }, policies: [{ id: 'policy', updatedAt: now }],
  remoteCatalogEntry: { id: 'entry' } };
const input: Parameters<typeof mcpRepository.grantToolEligibility>[0] = {
  toolId: 'tool', tenantId: 'tenant', workspaceIds: ['workspace'], expectedRevision: 'a'.repeat(64),
  actorUserId: 'actor', requestId: 'request', reasonHash: 'b'.repeat(64), reasonLength: 20,
  config: { remoteConfig: { remoteEnabled: true, discoveryEnabled: true, executionEnabled: true,
    readOnlyEnabled: true, egressAllowlist: 'https://status.example.test', defaultTimeoutMs: 1000,
    maxTimeoutMs: 5000, maxResponseBytes: 4096, requireSecretRef: true, allowWriteTools: false },
    corporateConfig: { enabled: true, allowedOrigin: 'https://status.example.test', timeoutMs: 1000, maxResponseBytes: 4096 } },
};
const tx = { mcpTool: { findFirst: mocks.findFirst, updateMany: mocks.updateTool, findUniqueOrThrow: mocks.findUnique },
  mcpToolPolicy: { updateMany: mocks.updatePolicy }, auditLog: { create: mocks.audit } };

describe('tool eligibility transaction control flow (mocked Prisma)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.transaction.mockImplementation(async (callback: (client: typeof tx) => Promise<unknown>) => callback(tx));
    mocks.findFirst.mockResolvedValue(tool);
    mocks.revision.mockReturnValue(input.expectedRevision);
    mocks.assess.mockReturnValue({ status: 'candidate', reasons: [] });
    mocks.updateTool.mockResolvedValue({ count: 1 });
    mocks.updatePolicy.mockResolvedValue({ count: 1 });
    mocks.audit.mockResolvedValue({ id: 'audit' });
    mocks.findUnique.mockResolvedValue({ id: 'tool', isEnabled: true });
  });

  it('opens only the exact tool and policy, audits and returns from one serializable transaction', async () => {
    expect(await mcpRepository.grantToolEligibility(input)).toEqual({ status: 'granted', tool: { id: 'tool', isEnabled: true } });
    expect(mocks.transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    expect(mocks.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'tool', tenantId: 'tenant', workspaceId: { in: ['workspace'] } } }));
    expect(mocks.assess).toHaveBeenCalledWith(tool, input.config);
    expect(mocks.updateTool).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ id: 'tool', isEnabled: false, requiresApproval: true }), data: { isEnabled: true } }));
    expect(mocks.updatePolicy).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ id: 'policy', mcpToolId: 'tool', requiresApproval: true }), data: { allowRuntimeExecution: true, sandboxOnly: false, blockedByDefault: false } }));
    expect(mocks.audit).toHaveBeenCalledWith({ data: expect.objectContaining({ action: 'mcp_tool_governance_eligibility_granted', actorUserId: 'actor', metadata: expect.objectContaining({ executionAuthorized: false, requiresApproval: true }) }) });
    expect(mocks.audit.mock.invocationCallOrder[0]).toBeGreaterThan(mocks.updatePolicy.mock.invocationCallOrder[0]);
  });

  it('returns not found before any mutation', async () => {
    mocks.findFirst.mockResolvedValueOnce(null);
    expect(await mcpRepository.grantToolEligibility(input)).toEqual({ status: 'not_found' });
    expect(mocks.updateTool).not.toHaveBeenCalled();
  });

  it('rejects a stale revision inside the transaction', async () => {
    mocks.revision.mockReturnValueOnce('stale');
    expect(await mcpRepository.grantToolEligibility(input)).toEqual({ status: 'conflict' });
    expect(mocks.assess).not.toHaveBeenCalled();
    expect(mocks.updateTool).not.toHaveBeenCalled();
  });

  it('rejects a blocked re-assessment inside the transaction', async () => {
    mocks.assess.mockReturnValueOnce({ status: 'blocked', reasons: ['bindings_not_closed'] });
    expect(await mcpRepository.grantToolEligibility(input)).toEqual({ status: 'blocked', reasons: ['bindings_not_closed'] });
    expect(mocks.updateTool).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it('throws within the transaction on a lost tool update and returns conflict', async () => {
    mocks.updateTool.mockResolvedValueOnce({ count: 0 });
    expect(await mcpRepository.grantToolEligibility(input)).toEqual({ status: 'conflict' });
    expect(mocks.updatePolicy).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it('throws within the transaction on a lost policy update instead of committing a partial tool update', async () => {
    mocks.updatePolicy.mockResolvedValueOnce({ count: 0 });
    expect(await mcpRepository.grantToolEligibility(input)).toEqual({ status: 'conflict' });
    expect(mocks.updateTool).toHaveBeenCalledTimes(1);
    expect(mocks.audit).not.toHaveBeenCalled();
    expect(mocks.findUnique).not.toHaveBeenCalled();
  });

  it('propagates an audit failure so the database transaction can roll back', async () => {
    mocks.audit.mockRejectedValueOnce(new Error('synthetic audit failure'));
    await expect(mcpRepository.grantToolEligibility(input)).rejects.toThrow('synthetic audit failure');
    expect(mocks.findUnique).not.toHaveBeenCalled();
  });
});
