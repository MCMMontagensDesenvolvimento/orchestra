import { z } from 'zod';
import { paginationQuerySchema } from '../../shared/validation/pagination';

export const mcpServerStatusValues = ['active', 'disabled', 'archived'] as const;
export const mcpServerTypeValues = ['internal', 'external', 'local', 'remote'] as const;
export const mcpTrustLevelValues = ['trusted', 'restricted', 'experimental'] as const;
export const mcpRiskLevelValues = ['low', 'medium', 'high', 'critical'] as const;
export const mcpAuthTypeValues = ['none', 'api_key', 'bearer', 'oauth', 'mTLS', 'other'] as const;
export const assistantMcpModeValues = ['disabled', 'sandbox_only', 'enabled_placeholder'] as const;
export const mcpToolCallStatusValues = ['queued', 'running', 'completed', 'failed', 'blocked', 'cancelled', 'approval_required'] as const;
export const mcpToolCallEventTypeValues = [
  'precheck_started',
  'precheck_passed',
  'approval_required',
  'blocked',
  'execution_started',
  'execution_completed',
  'execution_failed',
  'cancelled',
] as const;

const unsafeJsonKeys = new Set([
  'secret',
  'secrets',
  'token',
  'tokens',
  'password',
  'apikey',
  'api_key',
  'authorization',
  'cookie',
  'privatekey',
  'private_key',
]);

function hasUnsafeJsonKey(value: unknown, depth = 0): boolean {
  if (!value || typeof value !== 'object' || depth > 6) return false;
  if (Array.isArray(value)) return value.some((item) => hasUnsafeJsonKey(item, depth + 1));
  return Object.entries(value as Record<string, unknown>).some(([key, item]) => {
    const normalized = key.replace(/[-\s]/g, '').toLowerCase();
    return unsafeJsonKeys.has(normalized) || hasUnsafeJsonKey(item, depth + 1);
  });
}

function isJsonSerializable(value: unknown) {
  if (value === undefined) return true;
  try {
    JSON.stringify(value);
    return true;
  } catch {
    return false;
  }
}

function jsonSize(value: unknown) {
  if (value === undefined) return 0;
  return Buffer.byteLength(JSON.stringify(value), 'utf8');
}

function hasUnsafeTemplate(value: string | undefined | null) {
  if (!value) return false;
  return /(secret|token|password|api[_-]?key|authorization)/i.test(value);
}

const safeJsonRecord = z.record(z.unknown()).refine((value) => !hasUnsafeJsonKey(value), {
  message: 'Nao informe secrets, tokens, passwords, api keys ou authorization em JSON de catalogo.',
});

const safeExecutionInput = z.unknown()
  .optional()
  .refine(isJsonSerializable, { message: 'Input deve ser JSON serializavel.' })
  .refine((value) => jsonSize(value) <= 8000, { message: 'Input de sandbox deve ter no maximo 8KB.' })
  .refine((value) => !hasUnsafeJsonKey(value), {
    message: 'Nao informe secrets, tokens, passwords, api keys ou authorization no input de sandbox.',
  });

const credentialFreeUrl = z.string().trim().max(1000).url().refine((value) => {
  const parsed = new URL(value);
  return !parsed.username && !parsed.password && !parsed.search && !parsed.hash;
}, { message: 'URLs nao devem conter credenciais, query string ou fragment embutidos.' });

const logicalSecretRef = z.string()
  .trim()
  .min(4)
  .max(240)
  .regex(/^[a-z][a-z0-9+.-]*:\/\/[A-Za-z0-9/_.:-]+$/i, {
    message: 'Informe somente uma referencia logica de secret, nunca o valor da credencial.',
  });

export const mcpServersQuerySchema = paginationQuerySchema.extend({
  sortBy: z.enum(['name', 'status', 'updatedAt', 'createdAt']).default('updatedAt'),
  sortDirection: z.enum(['asc', 'desc']).default('desc'),
  status: z.enum(mcpServerStatusValues).optional(),
  workspaceId: z.string().uuid().optional(),
  trustLevel: z.enum(mcpTrustLevelValues).optional(),
  riskLevel: z.enum(mcpRiskLevelValues).optional(),
});

export const mcpServerCreateSchema = z.object({
  workspaceId: z.string().uuid().optional(),
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().max(1000).optional(),
  serverType: z.enum(mcpServerTypeValues).default('remote'),
  baseUrl: credentialFreeUrl.optional(),
  status: z.enum(mcpServerStatusValues).default('disabled'),
  trustLevel: z.enum(mcpTrustLevelValues).default('restricted'),
  riskLevel: z.enum(mcpRiskLevelValues).default('medium'),
  authType: z.enum(mcpAuthTypeValues).default('none'),
  secretRef: logicalSecretRef.optional(),
  metadata: safeJsonRecord.optional(),
}).strict();

export const mcpServerUpdateSchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  serverType: z.enum(mcpServerTypeValues).optional(),
  baseUrl: credentialFreeUrl.nullable().optional(),
  status: z.enum(mcpServerStatusValues).optional(),
  trustLevel: z.enum(mcpTrustLevelValues).optional(),
  riskLevel: z.enum(mcpRiskLevelValues).optional(),
  authType: z.enum(mcpAuthTypeValues).optional(),
  secretRef: logicalSecretRef.nullable().optional(),
  metadata: safeJsonRecord.nullable().optional(),
}).strict().refine((input) => Object.keys(input).length > 0, {
  message: 'Informe ao menos uma propriedade para atualizar.',
});

export const mcpServerGovernanceClassificationSchema = z.object({
  expectedUpdatedAt: z.string().datetime(),
  confirmClassification: z.literal(true),
  reason: z.string().trim().min(8).max(500),
}).strict();

export type McpServerGovernanceClassificationInput =
  z.infer<typeof mcpServerGovernanceClassificationSchema>;

export const mcpServerChildParamsSchema = z.object({
  id: z.string().uuid(),
});

export const mcpRemoteCatalogMaterializeSchema = z
  .object({})
  .strict()
  .default({});

export const mcpToolCreateSchema = z.object({
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().max(1000).optional(),
  inputSchema: safeJsonRecord.optional(),
  outputSchema: safeJsonRecord.optional(),
  riskLevel: z.enum(mcpRiskLevelValues).default('medium'),
  requiresApproval: z.boolean().optional(),
  isEnabled: z.boolean().default(true),
  metadata: safeJsonRecord.optional(),
}).strict();

export const mcpToolUpdateSchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  inputSchema: safeJsonRecord.nullable().optional(),
  outputSchema: safeJsonRecord.nullable().optional(),
  riskLevel: z.enum(mcpRiskLevelValues).optional(),
  requiresApproval: z.boolean().optional(),
  isEnabled: z.boolean().optional(),
  metadata: safeJsonRecord.nullable().optional(),
}).strict().refine((input) => Object.keys(input).length > 0, {
  message: 'Informe ao menos uma propriedade para atualizar.',
});

export const mcpToolGovernanceEligibilitySchema = z.object({
  expectedRevision: z.string().regex(/^[a-f0-9]{64}$/),
  confirmEligibility: z.literal(true),
  reason: z.string().trim().min(8).max(500),
}).strict();

export type McpToolGovernanceEligibilityInput = z.infer<typeof mcpToolGovernanceEligibilitySchema>;

export const mcpGovernanceRevocationSchema = z.object({
  confirmRevocation: z.literal(true),
  reason: z.string().trim().min(8).max(500),
}).strict();

export type McpGovernanceRevocationInput = z.infer<typeof mcpGovernanceRevocationSchema>;

export const mcpToolParamsSchema = z.object({
  toolId: z.string().uuid(),
});

export const mcpResourceCreateSchema = z.object({
  name: z.string().trim().min(2).max(160),
  uri: z.string().trim().min(1).max(1000),
  description: z.string().trim().max(1000).optional(),
  mimeType: z.string().trim().max(160).optional(),
  metadata: safeJsonRecord.optional(),
}).strict();

export const mcpPromptCreateSchema = z.object({
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().max(1000).optional(),
  template: z.string().trim().max(5000).optional().refine((value) => !hasUnsafeTemplate(value), {
    message: 'Templates nao devem conter secrets, tokens, passwords, api keys ou authorization.',
  }),
  metadata: safeJsonRecord.optional(),
}).strict();

export const assistantMcpBindingCreateSchema = z.object({
  mcpServerId: z.string().uuid(),
  mcpToolId: z.string().uuid().nullable().optional(),
  isEnabled: z.boolean().default(true),
  mode: z.enum(assistantMcpModeValues).default('sandbox_only'),
  requiresApprovalOverride: z.boolean().nullable().optional(),
}).strict();

export const assistantMcpBindingUpdateSchema = z.object({
  isEnabled: z.boolean().optional(),
  mode: z.enum(assistantMcpModeValues).optional(),
  requiresApprovalOverride: z.boolean().nullable().optional(),
}).strict().refine((input) => Object.keys(input).length > 0, {
  message: 'Informe ao menos uma propriedade para atualizar.',
});

export const assistantMcpBindingParamsSchema = z.object({
  id: z.string().uuid(),
  bindingId: z.string().uuid(),
});

export const mcpRemoteImportApplySchema = z.object({
  planId: z.string()
    .trim()
    .regex(/^mcp_remote_catalog_import_plan_[a-f0-9]{24}$/),
  planHash: z.string()
    .trim()
    .regex(/^[a-f0-9]{64}$/),
  confirmManualApply: z.literal(true),
  approvalReason: z.string()
    .trim()
    .min(8)
    .max(1000),
}).strict();

export const mcpExecutionRequestSchema = z.object({
  mcpToolId: z.string().uuid(),
  agentRunId: z.string().uuid().optional(),
  mode: z.literal('sandbox').default('sandbox'),
  input: safeExecutionInput,
}).strict();

export const mcpToolCallsQuerySchema = paginationQuerySchema.extend({
  sortBy: z.enum(['createdAt', 'updatedAt', 'status', 'durationMs']).default('createdAt'),
  sortDirection: z.enum(['asc', 'desc']).default('desc'),
  status: z.enum(mcpToolCallStatusValues).optional(),
  mcpToolId: z.string().uuid().optional(),
  agentRunId: z.string().uuid().optional(),
});

export const mcpToolCallParamsSchema = z.object({
  toolCallId: z.string().uuid(),
});

export type McpServersQuery = z.infer<typeof mcpServersQuerySchema>;
export type McpServerCreateInput = z.infer<typeof mcpServerCreateSchema>;
export type McpServerUpdateInput = z.infer<typeof mcpServerUpdateSchema>;
export type McpToolCreateInput = z.infer<typeof mcpToolCreateSchema>;
export type McpToolUpdateInput = z.infer<typeof mcpToolUpdateSchema>;
export type McpResourceCreateInput = z.infer<typeof mcpResourceCreateSchema>;
export type McpPromptCreateInput = z.infer<typeof mcpPromptCreateSchema>;
export type AssistantMcpBindingCreateInput = z.infer<typeof assistantMcpBindingCreateSchema>;
export type AssistantMcpBindingUpdateInput = z.infer<typeof assistantMcpBindingUpdateSchema>;
export type McpRemoteImportApplyInput = z.infer<typeof mcpRemoteImportApplySchema>;
export type McpExecutionRequestInput = z.infer<typeof mcpExecutionRequestSchema>;
export type McpToolCallsQuery = z.infer<typeof mcpToolCallsQuerySchema>;
export type McpToolCallStatus = typeof mcpToolCallStatusValues[number];
export type McpToolCallEventType = typeof mcpToolCallEventTypeValues[number];
