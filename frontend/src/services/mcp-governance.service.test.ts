import { describe, expect, it } from 'vitest';
import { canUseExecutionApproval, type ExecutionApproval } from './mcp-governance.service';
const now = Date.parse('2026-12-11T12:00:00Z');
const grant: ExecutionApproval = { id: 'grant', assistantId: 'assistant', assistantVersionId: 'version', requestedById: 'actor', mcpToolId: 'tool', status: 'approved', expiresAt: '2026-12-11T12:10:00Z' };
describe('MCP authorization selection', () => {
  it('accepts only a matching approved, unexpired grant', () => { expect(canUseExecutionApproval(grant, 'assistant', 'version', 'actor', now)).toBe(true); });
  it.each(['pending', 'claimed', 'consumed', 'expired', 'cancelled', 'rejected'] as const)('rejects %s', status => { expect(canUseExecutionApproval({ ...grant, status }, 'assistant', 'version', 'actor', now)).toBe(false); });
  it('rejects an expired or missing expiry', () => { expect(canUseExecutionApproval(grant, 'assistant', 'version', 'actor', Date.parse(grant.expiresAt!))).toBe(false); expect(canUseExecutionApproval({ ...grant, expiresAt: null }, 'assistant', 'version', 'actor', now)).toBe(false); });
  it('rejects other actors, assistants or publications', () => { expect(canUseExecutionApproval(grant, 'other', 'version', 'actor', now)).toBe(false); expect(canUseExecutionApproval(grant, 'assistant', 'other', 'actor', now)).toBe(false); expect(canUseExecutionApproval(grant, 'assistant', 'version', 'other', now)).toBe(false); });
});
