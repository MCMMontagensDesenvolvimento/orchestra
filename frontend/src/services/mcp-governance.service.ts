import { env } from '@/lib/env';
import type { McpBinding } from '@/types';
import { apiClient, type ApiEnvelope, type PaginatedApiEnvelope } from './api/api-client';
import { isApiError } from './api/api-error';

export type GovernanceTarget = 'server' | 'tool';
export type GovernanceAssessment = {
  status: 'candidate' | 'blocked';
  expectedUpdatedAt?: string;
  expectedRevision?: string;
  reasons?: string[];
  serverReasons?: string[];
};
export type ExecutionApproval = {
  id: string;
  assistantId: string;
  assistantVersionId: string;
  requestedById: string;
  mcpToolId: string;
  status: 'pending' | 'approved' | 'claimed' | 'consumed' | 'cancelled' | 'expired' | 'rejected';
  expiresAt: string | null;
  tool?: { name: string };
  requestedBy?: { name: string };
};
export type ApprovalDecision = 'approve' | 'reject' | 'cancel';
export function canUseExecutionApproval(approval: ExecutionApproval, assistantId: string, versionId: string, userId: string, now = Date.now()) {
  return approval.status === 'approved' && approval.assistantId === assistantId
    && approval.assistantVersionId === versionId && approval.requestedById === userId
    && Boolean(approval.expiresAt && Date.parse(approval.expiresAt) > now);
}
export function canRequestForBinding(binding: McpBinding) {
  const tool = binding.tool;
  const server = binding.server;
  return Boolean(binding.mcpToolId && tool && tool.id === binding.mcpToolId && tool.name === 'corporate.status.read'
    && tool.isEnabled === true && tool.requiresApproval === true && tool.riskLevel === 'low'
    && tool.policy?.allowRuntimeExecution === true && tool.policy.sandboxOnly === false
    && tool.policy.blockedByDefault === false && tool.policy.requiresApproval === true
    && server?.status === 'active' && server.trustLevel === 'trusted' && server.riskLevel === 'low'
    && server.serverType === 'remote' && binding.isEnabled === false && binding.mode === 'disabled'
    && binding.requiresApprovalOverride === true);
}
export function governanceError(error: unknown) {
  if (isApiError(error)) {
    if (error.status === 403) return 'Você não possui permissão para esta operação.';
    if (error.status === 404) return 'Recurso não encontrado no escopo atual.';
    if (error.status === 409) return 'Operação bloqueada pela governança ou revisão alterada. Atualize e avalie novamente.';
    if (error.status === 422) return 'Dados inválidos. Revise os campos obrigatórios.';
  }
  return 'Não foi possível confirmar a operação. Atualize os dados antes de tentar novamente.';
}
function ensureReal() {
  if (env.useMocks) throw new Error('Governança MCP disponível apenas no backend real.');
}
function targetPath(target: GovernanceTarget, id: string) {
  return `/mcp/${target === 'server' ? 'servers' : 'tools'}/${encodeURIComponent(id)}`;
}
function approvalsPath(id: string) {
  return `/assistants/${encodeURIComponent(id)}/mcp/execution-approvals`;
}
export const mcpGovernanceService = {
  async assess(target: GovernanceTarget, id: string) {
    ensureReal();
    return (await apiClient.get<ApiEnvelope<GovernanceAssessment>>(`${targetPath(target, id)}/governance-assessment`)).data.data;
  },
  async grant(target: GovernanceTarget, id: string, assessment: GovernanceAssessment, reason: string) {
    ensureReal();
    if (assessment.status !== 'candidate' || reason.trim().length < 8 || reason.trim().length > 500) throw new Error('Avaliação ou justificativa inválida.');
    if (target === 'server' && assessment.expectedUpdatedAt) {
      await apiClient.post(`${targetPath(target, id)}/governance-classification`, { expectedUpdatedAt: assessment.expectedUpdatedAt, confirmClassification: true, reason: reason.trim() });
    } else if (target === 'tool' && assessment.expectedRevision) {
      await apiClient.post(`${targetPath(target, id)}/governance-eligibility`, { expectedRevision: assessment.expectedRevision, confirmEligibility: true, reason: reason.trim() });
    } else throw new Error('Revisão obrigatória.');
  },
  async revoke(target: GovernanceTarget, id: string, reason: string) {
    ensureReal();
    await apiClient.post(`${targetPath(target, id)}/governance-revocation`, { confirmRevocation: true, reason: reason.trim() });
  },
  async approvals(assistantId: string, page: number) {
    ensureReal();
    return (await apiClient.get<PaginatedApiEnvelope<ExecutionApproval>>(approvalsPath(assistantId), { params: { page, perPage: 20, sortBy: 'createdAt', sortDirection: 'desc' } })).data;
  },
  async request(assistantId: string, mcpToolId: string) {
    ensureReal();
    await apiClient.post(approvalsPath(assistantId), { mcpToolId });
  },
  async decide(assistantId: string, approvalId: string, decision: ApprovalDecision, reason: string) {
    ensureReal();
    await apiClient.post(`${approvalsPath(assistantId)}/${encodeURIComponent(approvalId)}/${decision}`, reason.trim() ? { decisionReason: reason.trim() } : {});
  },
};
