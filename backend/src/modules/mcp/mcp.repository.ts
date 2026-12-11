import { Prisma, type McpServer } from '@prisma/client';
import { prisma } from '../../infrastructure/prisma/prisma.service';
import { paginationOffset } from '../../shared/validation/pagination';
import {
  mcpToolEligibilitySelect,
  assessCorporateReadonlyToolEligibility,
  toolEligibilityRevision,
} from './remote/mcp-remote-tool-eligibility';
import type { McpRemoteServerAssessmentInput } from './remote/mcp-remote-server-assessment';
import type {
  AssistantMcpBindingCreateInput,
  AssistantMcpBindingUpdateInput,
  McpToolCallsQuery,
  McpPromptCreateInput,
  McpResourceCreateInput,
  McpServerCreateInput,
  McpServersQuery,
  McpServerUpdateInput,
  McpToolCreateInput,
  McpToolUpdateInput,
} from './mcp.schema';

const mcpServerInclude = {
  createdBy: { select: { id: true, name: true, email: true } },
  policies: { take: 5 },
  _count: {
    select: {
      tools: true,
      resources: true,
      prompts: true,
      bindings: true,
    },
  },
} satisfies Prisma.McpServerInclude;

const mcpToolInclude = {
  server: true,
  policies: { take: 1 },
  remoteCatalogEntry: {
    select: {
      id: true,
      materializedMcpToolId: true,
      lifecycleStatus: true,
      requiresApproval: true,
      allowRuntimeExecution: true,
      sandboxOnly: true,
      blockedByDefault: true,
      approvalMode: true,
      runtimeEnabled: true,
      remoteExecutionEnabled: true,
      approvedAt: true,
      deletedAt: true,
    },
  },
} satisfies Prisma.McpToolInclude;

const bindingInclude = {
  assistant: {
    select: { id: true, name: true, status: true },
  },
  server: {
    include: mcpServerInclude,
  },
  tool: {
    include: {
      server: true,
      policies: { take: 1 },
      remoteCatalogEntry: {
        select: {
          id: true,
          materializedMcpToolId: true,
          lifecycleStatus: true,
          requiresApproval: true,
          allowRuntimeExecution: true,
          sandboxOnly: true,
          blockedByDefault: true,
          approvalMode: true,
          runtimeEnabled: true,
          remoteExecutionEnabled: true,
          approvedAt: true,
          deletedAt: true,
        },
      },
    },
  },
} satisfies Prisma.AssistantMcpBindingInclude;

const mcpToolCallInclude = {
  server: true,
  tool: {
    include: {
      policies: { take: 1 },
    },
  },
  assistantMcpBinding: true,
  events: {
    orderBy: { createdAt: 'asc' },
  },
} satisfies Prisma.McpToolCallInclude;

function scopedServerWhere(id: string, tenantId: string, workspaceIds: string[]) {
  return {
    id,
    tenantId,
    workspaceId: { in: workspaceIds },
  } satisfies Prisma.McpServerWhereInput;
}

function serverRevisionWhere(server: McpServer): Prisma.McpServerWhereInput {
  return {
    id: server.id,
    tenantId: server.tenantId,
    workspaceId: server.workspaceId,
    updatedAt: server.updatedAt,
    deletedAt: server.deletedAt,
    serverType: server.serverType,
    status: server.status,
    trustLevel: server.trustLevel,
    riskLevel: server.riskLevel,
    baseUrl: server.baseUrl,
    authType: server.authType,
    secretRef: server.secretRef,
  };
}

function jsonInput(value: unknown) {
  return value as Prisma.InputJsonValue | undefined;
}

function requiresApprovalForRisk(riskLevel: string, requested?: boolean) {
  if (riskLevel === 'high' || riskLevel === 'critical') return true;
  return requested ?? false;
}

class McpEligibilityConflict extends Error {}

export const mcpRepository = {
  async listServers(tenantId: string, workspaceIds: string[], query: McpServersQuery) {
    const where: Prisma.McpServerWhereInput = {
      tenantId,
      workspaceId: query.workspaceId ?? { in: workspaceIds },
      ...(query.status ? { status: query.status } : { deletedAt: null, status: { not: 'archived' } }),
      ...(query.status === 'archived' ? {} : query.status ? { deletedAt: null } : {}),
      ...(query.trustLevel ? { trustLevel: query.trustLevel } : {}),
      ...(query.riskLevel ? { riskLevel: query.riskLevel } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { description: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [data, total] = await Promise.all([
      prisma.mcpServer.findMany({
        where,
        include: mcpServerInclude,
        orderBy: { [query.sortBy]: query.sortDirection },
        ...paginationOffset(query),
      }),
      prisma.mcpServer.count({ where }),
    ]);
    return { data, total };
  },

  findServer(id: string, tenantId: string, workspaceIds: string[]) {
    return prisma.mcpServer.findFirst({
      where: scopedServerWhere(id, tenantId, workspaceIds),
      include: mcpServerInclude,
    });
  },

  createServer(input: McpServerCreateInput & { tenantId: string; workspaceId: string; createdById: string }) {
    return prisma.mcpServer.create({
      data: {
        tenantId: input.tenantId,
        workspaceId: input.workspaceId,
        name: input.name,
        description: input.description,
        serverType: input.serverType,
        baseUrl: input.baseUrl,
        status: input.status,
        trustLevel: input.trustLevel,
        riskLevel: input.riskLevel,
        authType: input.authType,
        secretRef: input.secretRef,
        metadata: jsonInput(input.metadata),
        createdById: input.createdById,
        policies: {
          create: {
            tenantId: input.tenantId,
            workspaceId: input.workspaceId,
            allowRuntimeExecution: false,
            sandboxOnly: true,
            requiresApproval: input.riskLevel === 'high' || input.riskLevel === 'critical',
            blockedByDefault: true,
          },
        },
      },
      include: mcpServerInclude,
    });
  },

  async updateServer(
    id: string,
    tenantId: string,
    workspaceIds: string[],
    input: McpServerUpdateInput,
    expected: McpServer,
  ) {
    return prisma.$transaction(async (tx) => {
      const updated = await tx.mcpServer.updateMany({
        where: {
          AND: [
            scopedServerWhere(id, tenantId, workspaceIds),
            serverRevisionWhere(expected),
          ],
        },
        data: {
          name: input.name,
          description: input.description,
          serverType: input.serverType,
          baseUrl: input.baseUrl,
          status: input.status,
          trustLevel: input.trustLevel,
          riskLevel: input.riskLevel,
          authType: input.authType,
          secretRef: input.secretRef,
          metadata: input.metadata === null
            ? Prisma.JsonNull
            : jsonInput(input.metadata),
        },
      });

      if (updated.count !== 1) return null;

      return tx.mcpServer.findUniqueOrThrow({
        where: { id },
        include: mcpServerInclude,
      });
    });
  },

  async classifyRemoteServer(
    expected: McpServer,
    tenantId: string,
    workspaceIds: string[],
    audit: Prisma.AuditLogUncheckedCreateInput,
  ) {
    return prisma.$transaction(async (tx) => {
      const updated = await tx.mcpServer.updateMany({
        where: {
          AND: [
            scopedServerWhere(expected.id, tenantId, workspaceIds),
            serverRevisionWhere(expected),
          ],
          serverType: 'remote',
          status: 'active',
          deletedAt: null,
          tools: {
            none: {
              deletedAt: null,
              isEnabled: true,
            },
          },
          policies: {
            none: {
              OR: [
                { allowRuntimeExecution: true },
                { sandboxOnly: false },
                { blockedByDefault: false },
              ],
            },
          },
          executionApprovals: {
            none: {
              status: { in: ['pending', 'approved', 'claimed'] },
            },
          },
        },
        data: {
          trustLevel: 'trusted',
          riskLevel: 'low',
        },
      });

      if (updated.count !== 1) return null;

      // Governance classification and its audit evidence are atomic.
      await tx.auditLog.create({ data: audit });

      return tx.mcpServer.findUniqueOrThrow({
        where: { id: expected.id },
        include: mcpServerInclude,
      });
    });
  },

  async archiveServer(id: string, tenantId: string, workspaceIds: string[]) {
    const existing = await prisma.mcpServer.findFirst({
      where: scopedServerWhere(id, tenantId, workspaceIds),
      select: { id: true },
    });
    if (!existing) return null;
    return prisma.mcpServer.update({
      where: { id: existing.id },
      data: { status: 'archived', deletedAt: new Date() },
      include: mcpServerInclude,
    });
  },

  async restoreServer(id: string, tenantId: string, workspaceIds: string[]) {
    const existing = await prisma.mcpServer.findFirst({
      where: scopedServerWhere(id, tenantId, workspaceIds),
      select: { id: true },
    });
    if (!existing) return null;
    return prisma.mcpServer.update({
      where: { id: existing.id },
      data: { status: 'disabled', deletedAt: null },
      include: mcpServerInclude,
    });
  },

  listTools(serverId: string, tenantId: string, workspaceIds: string[]) {
    return prisma.mcpTool.findMany({
      where: {
        mcpServerId: serverId,
        tenantId,
        workspaceId: { in: workspaceIds },
        deletedAt: null,
      },
      include: mcpToolInclude,
      orderBy: [{ riskLevel: 'desc' }, { name: 'asc' }],
    });
  },

  findTool(toolId: string, tenantId: string, workspaceIds: string[]) {
    return prisma.mcpTool.findFirst({
      where: {
        id: toolId,
        tenantId,
        workspaceId: { in: workspaceIds },
      },
      include: mcpToolInclude,
    });
  },

  findToolForEligibility(toolId: string, tenantId: string, workspaceIds: string[]) {
    return prisma.mcpTool.findFirst({
      where: { id: toolId, tenantId, workspaceId: { in: workspaceIds } },
      select: mcpToolEligibilitySelect,
    });
  },

  async grantToolEligibility(input: {
    toolId: string;
    tenantId: string;
    workspaceIds: string[];
    expectedRevision: string;
    config: Omit<McpRemoteServerAssessmentInput, 'server'>;
    actorUserId: string;
    requestId: string;
    ipAddress?: string;
    userAgent?: string;
    reasonHash: string;
    reasonLength: number;
  }) {
    try {
      return await prisma.$transaction(async (tx) => {
        const current = await tx.mcpTool.findFirst({
          where: { id: input.toolId, tenantId: input.tenantId, workspaceId: { in: input.workspaceIds } },
          select: mcpToolEligibilitySelect,
        });
        if (!current) return { status: 'not_found' as const };
        if (toolEligibilityRevision(current) !== input.expectedRevision) {
          return { status: 'conflict' as const };
        }
        const assessment = assessCorporateReadonlyToolEligibility(current, input.config);
        if (assessment.status !== 'candidate') {
          return { status: 'blocked' as const, reasons: assessment.reasons };
        }
        const policy = current.policies[0];
        if (!policy) throw new McpEligibilityConflict();
        const toolWrite = await tx.mcpTool.updateMany({
          where: {
            id: current.id, tenantId: input.tenantId, workspaceId: current.workspaceId,
            mcpServerId: current.mcpServerId, updatedAt: current.updatedAt,
            deletedAt: null, isEnabled: false, requiresApproval: true, riskLevel: 'low',
            server: { is: { id: current.mcpServerId, tenantId: input.tenantId,
              workspaceId: current.workspaceId, updatedAt: current.server.updatedAt,
              serverType: 'remote', status: 'active', deletedAt: null,
              trustLevel: 'trusted', riskLevel: 'low' } },
          },
          data: { isEnabled: true },
        });
        if (toolWrite.count !== 1) throw new McpEligibilityConflict();
        const policyWrite = await tx.mcpToolPolicy.updateMany({
          where: {
            id: policy.id, tenantId: input.tenantId, workspaceId: current.workspaceId,
            mcpServerId: current.mcpServerId, mcpToolId: current.id, updatedAt: policy.updatedAt,
            allowRuntimeExecution: false, sandboxOnly: true, blockedByDefault: true,
            requiresApproval: true,
          },
          data: { allowRuntimeExecution: true, sandboxOnly: false, blockedByDefault: false },
        });
        // Never return a failure after a partial mutation: throw to roll back.
        if (policyWrite.count !== 1) throw new McpEligibilityConflict();
        await tx.auditLog.create({ data: {
          tenantId: input.tenantId, workspaceId: current.workspaceId,
          actorUserId: input.actorUserId, requestId: input.requestId,
          ipAddress: input.ipAddress, userAgent: input.userAgent,
          action: 'mcp_tool_governance_eligibility_granted', entity: 'mcp_tool', entityId: current.id,
          metadata: {
            mcpServerId: current.mcpServerId, policyId: policy.id,
            catalogEntryId: current.remoteCatalogEntry?.id ?? null,
            previousRevision: input.expectedRevision,
            reasonHash: input.reasonHash, reasonLength: input.reasonLength,
            requiresApproval: true, executionAuthorized: false,
          },
        } });
        const tool = await tx.mcpTool.findUniqueOrThrow({ where: { id: current.id }, include: mcpToolInclude });
        return { status: 'granted' as const, tool };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (error instanceof McpEligibilityConflict
        || (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034')) {
        return { status: 'conflict' as const };
      }
      throw error;
    }
  },

  async revokeRemoteGovernance(input: {
    target: 'server' | 'tool';
    id: string;
    tenantId: string;
    workspaceIds: string[];
    actorUserId: string;
    requestId: string;
    ipAddress?: string;
    userAgent?: string;
    reasonHash: string;
    reasonLength: number;
  }) {
    try {
      return await prisma.$transaction(async (tx) => {
        const scope = { tenantId: input.tenantId, workspaceId: { in: input.workspaceIds } };
        const tool = input.target === 'tool'
          ? await tx.mcpTool.findFirst({ where: { ...scope, id: input.id }, include: { server: true } })
          : null;
        const server = input.target === 'server'
          ? await tx.mcpServer.findFirst({ where: { ...scope, id: input.id } })
          : tool?.server;
        if (!server || server.tenantId !== input.tenantId || !input.workspaceIds.includes(server.workspaceId)
          || (tool && tool.workspaceId !== server.workspaceId)) return { status: 'not_found' as const };
        if (server.serverType !== 'remote' && server.serverType !== 'external') return { status: 'blocked' as const };
        const exact = { tenantId: input.tenantId, workspaceId: server.workspaceId, mcpServerId: server.id };
        const toolScope = { ...exact, ...(tool ? { mcpToolId: tool.id } : {}) };
        const now = new Date();
        if (!tool) {
          const write = await tx.mcpServer.updateMany({
            where: { ...scope, ...serverRevisionWhere(server) },
            data: { trustLevel: 'restricted', riskLevel: 'medium' },
          });
          if (write.count !== 1) throw new McpEligibilityConflict();
        }
        const tools = await tx.mcpTool.updateMany({
          where: { ...exact, ...(tool ? { id: tool.id } : {}) },
          data: { isEnabled: false, requiresApproval: true },
        });
        if (tool && tools.count !== 1) throw new McpEligibilityConflict();
        const policies = await tx.mcpToolPolicy.updateMany({
          where: toolScope,
          data: { allowRuntimeExecution: false, sandboxOnly: true, blockedByDefault: true, requiresApproval: true },
        });
        const bindings = await tx.assistantMcpBinding.updateMany({
          where: toolScope,
          data: { isEnabled: false, mode: 'disabled', requiresApprovalOverride: true },
        });
        // Keep terminal approvals and prior approval/claim evidence untouched.
        const cancelled = await tx.mcpExecutionApproval.updateManyAndReturn({
          where: { ...toolScope, status: { in: ['pending', 'approved'] } },
          data: { status: 'cancelled', cancelledAt: now }, select: { id: true },
        });
        const expired = await tx.mcpExecutionApproval.updateManyAndReturn({
          where: { ...toolScope, status: 'claimed' },
          data: { status: 'expired' }, select: { id: true },
        });
        const counts = { tools: tools.count, policies: policies.count, bindings: bindings.count,
          cancelledApprovals: cancelled.length, expiredClaims: expired.length };
        const auditBase = { tenantId: input.tenantId, workspaceId: server.workspaceId,
          actorUserId: input.actorUserId, requestId: input.requestId,
          ipAddress: input.ipAddress, userAgent: input.userAgent };
        const action = tool ? 'mcp_tool_governance_eligibility_revoked' : 'mcp_server_governance_classification_revoked';
        await tx.auditLog.create({ data: { ...auditBase, action, entity: tool ? 'mcp_tool' : 'mcp_server',
          entityId: input.id, metadata: { mcpServerId: server.id, mcpToolId: tool?.id ?? null,
            ...counts, reasonHash: input.reasonHash, reasonLength: input.reasonLength, executionAuthorized: false } } });
        if (cancelled.length || expired.length) {
          await tx.auditLog.createMany({ data: [
            ...cancelled.map(row => ({ ...auditBase, action: 'mcp_execution_approval_invalidated_by_governance',
              entity: 'mcp_execution_approval', entityId: row.id, metadata: { status: 'cancelled', mcpServerId: server.id } })),
            ...expired.map(row => ({ ...auditBase, action: 'mcp_execution_approval_invalidated_by_governance',
              entity: 'mcp_execution_approval', entityId: row.id, metadata: { status: 'expired', mcpServerId: server.id } })),
          ] });
        }
        return { status: 'revoked' as const, serverId: server.id, toolId: tool?.id ?? null, counts,
          executionAuthorized: false as const };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (error instanceof McpEligibilityConflict
        || (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034')) {
        return { status: 'conflict' as const };
      }
      throw error;
    }
  },

  createTool(input: McpToolCreateInput & { tenantId: string; workspaceId: string; mcpServerId: string }) {
    const requiresApproval = requiresApprovalForRisk(input.riskLevel, input.requiresApproval);
    return prisma.mcpTool.create({
      data: {
        tenantId: input.tenantId,
        workspaceId: input.workspaceId,
        mcpServerId: input.mcpServerId,
        name: input.name,
        description: input.description,
        inputSchema: jsonInput(input.inputSchema),
        outputSchema: jsonInput(input.outputSchema),
        riskLevel: input.riskLevel,
        requiresApproval,
        isEnabled: input.isEnabled,
        metadata: jsonInput(input.metadata),
        policies: {
          create: {
            tenantId: input.tenantId,
            workspaceId: input.workspaceId,
            mcpServerId: input.mcpServerId,
            allowRuntimeExecution: false,
            sandboxOnly: true,
            requiresApproval,
            blockedByDefault: true,
          },
        },
      },
      include: mcpToolInclude,
    });
  },

  async updateTool(toolId: string, tenantId: string, workspaceIds: string[], input: McpToolUpdateInput) {
    const existing = await prisma.mcpTool.findFirst({
      where: { id: toolId, tenantId, workspaceId: { in: workspaceIds } },
      select: { id: true, riskLevel: true },
    });
    if (!existing) return null;
    const effectiveRiskLevel = input.riskLevel ?? existing.riskLevel;
    const requiresApproval = input.requiresApproval === undefined ? undefined : requiresApprovalForRisk(effectiveRiskLevel, input.requiresApproval);
    const forceApprovalForRisk = input.riskLevel && (input.riskLevel === 'high' || input.riskLevel === 'critical');

    return prisma.$transaction(async (tx) => {
      const tool = await tx.mcpTool.update({
        where: { id: existing.id },
        data: {
          name: input.name,
          description: input.description,
          inputSchema: input.inputSchema === null ? Prisma.JsonNull : jsonInput(input.inputSchema),
          outputSchema: input.outputSchema === null ? Prisma.JsonNull : jsonInput(input.outputSchema),
          riskLevel: input.riskLevel,
          requiresApproval: forceApprovalForRisk ? true : requiresApproval,
          isEnabled: input.isEnabled,
          metadata: input.metadata === null ? Prisma.JsonNull : jsonInput(input.metadata),
        },
        include: mcpToolInclude,
      });
      await tx.mcpToolPolicy.updateMany({
        where: { mcpToolId: tool.id },
        data: {
          requiresApproval: tool.requiresApproval,
          allowRuntimeExecution: false,
          sandboxOnly: true,
          blockedByDefault: true,
        },
      });
      return tool;
    });
  },

  async archiveTool(toolId: string, tenantId: string, workspaceIds: string[]) {
    const existing = await prisma.mcpTool.findFirst({
      where: { id: toolId, tenantId, workspaceId: { in: workspaceIds } },
      select: { id: true },
    });
    if (!existing) return null;
    return prisma.mcpTool.update({
      where: { id: existing.id },
      data: { isEnabled: false, deletedAt: new Date() },
      include: mcpToolInclude,
    });
  },

  listResources(serverId: string, tenantId: string, workspaceIds: string[]) {
    return prisma.mcpResource.findMany({
      where: { mcpServerId: serverId, tenantId, workspaceId: { in: workspaceIds }, deletedAt: null },
      orderBy: [{ name: 'asc' }, { createdAt: 'desc' }],
    });
  },

  createResource(input: McpResourceCreateInput & { tenantId: string; workspaceId: string; mcpServerId: string }) {
    return prisma.mcpResource.create({
      data: {
        tenantId: input.tenantId,
        workspaceId: input.workspaceId,
        mcpServerId: input.mcpServerId,
        name: input.name,
        uri: input.uri,
        description: input.description,
        mimeType: input.mimeType,
        metadata: jsonInput(input.metadata),
      },
    });
  },

  listPrompts(serverId: string, tenantId: string, workspaceIds: string[]) {
    return prisma.mcpPrompt.findMany({
      where: { mcpServerId: serverId, tenantId, workspaceId: { in: workspaceIds }, deletedAt: null },
      orderBy: [{ name: 'asc' }, { createdAt: 'desc' }],
    });
  },

  createPrompt(input: McpPromptCreateInput & { tenantId: string; workspaceId: string; mcpServerId: string }) {
    return prisma.mcpPrompt.create({
      data: {
        tenantId: input.tenantId,
        workspaceId: input.workspaceId,
        mcpServerId: input.mcpServerId,
        name: input.name,
        description: input.description,
        template: input.template,
        metadata: jsonInput(input.metadata),
      },
    });
  },

  findAssistant(id: string, tenantId: string, workspaceIds: string[]) {
    return prisma.assistant.findFirst({
      where: { id, tenantId, workspaceId: { in: workspaceIds }, deletedAt: null },
      select: { id: true, tenantId: true, workspaceId: true, status: true, deletedAt: true },
    });
  },

  findAssistantForExecution(id: string, tenantId: string, workspaceIds: string[]) {
    return prisma.assistant.findFirst({
      where: { id, tenantId, workspaceId: { in: workspaceIds }, deletedAt: null },
      include: {
        versions: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        executionPolicy: true,
      },
    });
  },

  getExecutionPolicy(assistant: { id: string; tenantId: string; workspaceId: string }) {
    return prisma.assistantExecutionPolicy.upsert({
      where: { assistantId: assistant.id },
      update: {},
      create: {
        tenantId: assistant.tenantId,
        workspaceId: assistant.workspaceId,
        assistantId: assistant.id,
      },
    });
  },

  listBindings(assistantId: string, tenantId: string, workspaceIds: string[]) {
    return prisma.assistantMcpBinding.findMany({
      where: {
        assistantId,
        tenantId,
        workspaceId: { in: workspaceIds },
      },
      include: bindingInclude,
      orderBy: [{ createdAt: 'desc' }],
    });
  },

  listCatalogBindings(tenantId: string, workspaceIds: string[]) {
    return prisma.assistantMcpBinding.findMany({
      where: {
        tenantId,
        workspaceId: { in: workspaceIds },
      },
      include: bindingInclude,
      orderBy: [{ createdAt: 'desc' }],
    });
  },

  listMatchingBindings(assistantId: string, mcpServerId: string, mcpToolId: string, tenantId: string, workspaceIds: string[]) {
    return prisma.assistantMcpBinding.findMany({
      where: {
        assistantId,
        mcpServerId,
        tenantId,
        workspaceId: { in: workspaceIds },
        OR: [{ mcpToolId }, { mcpToolId: null }],
      },
      include: bindingInclude,
      orderBy: [{ createdAt: 'desc' }],
    });
  },

  findToolForExecution(toolId: string, tenantId: string, workspaceIds: string[]) {
    return prisma.mcpTool.findFirst({
      where: {
        id: toolId,
        tenantId,
        workspaceId: { in: workspaceIds },
      },
      include: {
        server: {
          include: mcpServerInclude,
        },
        policies: { take: 1 },
      },
    });
  },

  findAgentRunForMcp(agentRunId: string, tenantId: string, workspaceIds: string[]) {
    return prisma.agentRun.findFirst({
      where: {
        id: agentRunId,
        tenantId,
        workspaceId: { in: workspaceIds },
      },
    });
  },

  async createBinding(input: AssistantMcpBindingCreateInput & {
    tenantId: string;
    workspaceId: string;
    assistantId: string;
    createdById: string;
  }) {
    const existing = await prisma.assistantMcpBinding.findFirst({
      where: {
        assistantId: input.assistantId,
        mcpServerId: input.mcpServerId,
        mcpToolId: input.mcpToolId ?? null,
      },
      select: { id: true },
    });
    if (existing) {
      return prisma.assistantMcpBinding.update({
        where: { id: existing.id },
        data: {
          isEnabled: input.isEnabled,
          mode: input.mode,
          requiresApprovalOverride: input.requiresApprovalOverride,
        },
        include: bindingInclude,
      });
    }

    return prisma.assistantMcpBinding.create({
      data: {
        tenantId: input.tenantId,
        workspaceId: input.workspaceId,
        assistantId: input.assistantId,
        mcpServerId: input.mcpServerId,
        mcpToolId: input.mcpToolId,
        isEnabled: input.isEnabled,
        mode: input.mode,
        requiresApprovalOverride: input.requiresApprovalOverride,
        createdById: input.createdById,
      },
      include: bindingInclude,
    });
  },

  async updateBinding(assistantId: string, bindingId: string, tenantId: string, workspaceIds: string[], input: AssistantMcpBindingUpdateInput) {
    const existing = await prisma.assistantMcpBinding.findFirst({
      where: {
        id: bindingId,
        assistantId,
        tenantId,
        workspaceId: { in: workspaceIds },
      },
      select: { id: true },
    });
    if (!existing) return null;
    return prisma.assistantMcpBinding.update({
      where: { id: existing.id },
      data: {
        isEnabled: input.isEnabled,
        mode: input.mode,
        requiresApprovalOverride: input.requiresApprovalOverride,
      },
      include: bindingInclude,
    });
  },

  async disableBinding(assistantId: string, bindingId: string, tenantId: string, workspaceIds: string[]) {
    const existing = await prisma.assistantMcpBinding.findFirst({
      where: {
        id: bindingId,
        assistantId,
        tenantId,
        workspaceId: { in: workspaceIds },
      },
      select: { id: true },
    });
    if (!existing) return null;
    return prisma.assistantMcpBinding.update({
      where: { id: existing.id },
      data: { isEnabled: false, mode: 'disabled' },
      include: bindingInclude,
    });
  },

  async createMcpToolCallWithEvents(input: {
    id?: string;
    tenantId: string;
    workspaceId: string;
    assistantId: string;
    assistantVersionId?: string | null;
    agentRunId?: string | null;
    mcpServerId: string;
    mcpToolId: string;
    assistantMcpBindingId?: string | null;
    requestedByUserId: string;
    mode: string;
    status: string;
    riskLevelSnapshot: string;
    approvalRequiredSnapshot: boolean;
    requestId?: string | null;
    traceId?: string | null;
    inputHash?: string | null;
    inputPreview?: string | null;
    outputPreview?: string | null;
    errorCode?: string | null;
    errorMessage?: string | null;
    policySnapshot?: Prisma.InputJsonValue;
    metadata?: Prisma.InputJsonValue;
    startedAt?: Date | null;
    completedAt?: Date | null;
    durationMs?: number | null;
    events: Array<{ type: string; message?: string; metadata?: Prisma.InputJsonValue }>;
    agentRunEvents?: Array<{ type: string; status?: string; message?: string; metadata?: Prisma.InputJsonValue }>;
  }) {
    return prisma.$transaction(async (tx) => {
      const call = await tx.mcpToolCall.create({
        data: {
          id: input.id,
          tenantId: input.tenantId,
          workspaceId: input.workspaceId,
          assistantId: input.assistantId,
          assistantVersionId: input.assistantVersionId,
          agentRunId: input.agentRunId,
          mcpServerId: input.mcpServerId,
          mcpToolId: input.mcpToolId,
          assistantMcpBindingId: input.assistantMcpBindingId,
          requestedByUserId: input.requestedByUserId,
          mode: input.mode,
          status: input.status,
          riskLevelSnapshot: input.riskLevelSnapshot,
          approvalRequiredSnapshot: input.approvalRequiredSnapshot,
          requestId: input.requestId,
          traceId: input.traceId,
          inputHash: input.inputHash,
          inputPreview: input.inputPreview,
          outputPreview: input.outputPreview,
          errorCode: input.errorCode,
          errorMessage: input.errorMessage,
          policySnapshot: input.policySnapshot,
          metadata: input.metadata,
          startedAt: input.startedAt,
          completedAt: input.completedAt,
          durationMs: input.durationMs,
        },
      });

      if (input.events.length > 0) {
        await tx.mcpToolCallEvent.createMany({
          data: input.events.map((event) => ({
            tenantId: input.tenantId,
            workspaceId: input.workspaceId,
            toolCallId: call.id,
            agentRunId: input.agentRunId,
            type: event.type,
            message: event.message,
            metadata: event.metadata,
          })),
        });
      }

      if (input.agentRunId && input.agentRunEvents && input.agentRunEvents.length > 0) {
        const lastEvent = await tx.agentRunEvent.findFirst({
          where: { agentRunId: input.agentRunId },
          orderBy: { sequence: 'desc' },
        });
        const start = lastEvent?.sequence ?? 0;
        await tx.agentRunEvent.createMany({
          data: input.agentRunEvents.map((event, index) => ({
            agentRunId: input.agentRunId!,
            tenantId: input.tenantId,
            workspaceId: input.workspaceId,
            type: event.type,
            sequence: start + index + 1,
            status: event.status,
            message: event.message,
            metadata: event.metadata,
          })),
        });
      }

      return tx.mcpToolCall.findUniqueOrThrow({ where: { id: call.id }, include: mcpToolCallInclude });
    });
  },

  async listMcpToolCalls(tenantId: string, workspaceIds: string[], query: McpToolCallsQuery, assistantId?: string) {
    const where: Prisma.McpToolCallWhereInput = {
      tenantId,
      workspaceId: { in: workspaceIds },
      ...(assistantId ? { assistantId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.mcpToolId ? { mcpToolId: query.mcpToolId } : {}),
      ...(query.agentRunId ? { agentRunId: query.agentRunId } : {}),
      ...(query.search
        ? {
            OR: [
              { tool: { name: { contains: query.search, mode: 'insensitive' } } },
              { outputPreview: { contains: query.search, mode: 'insensitive' } },
              { errorCode: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [data, total] = await Promise.all([
      prisma.mcpToolCall.findMany({
        where,
        include: mcpToolCallInclude,
        orderBy: { [query.sortBy]: query.sortDirection },
        ...paginationOffset(query),
      }),
      prisma.mcpToolCall.count({ where }),
    ]);
    return { data, total };
  },

  findMcpToolCall(toolCallId: string, tenantId: string, workspaceIds: string[]) {
    return prisma.mcpToolCall.findFirst({
      where: {
        id: toolCallId,
        tenantId,
        workspaceId: { in: workspaceIds },
      },
      include: mcpToolCallInclude,
    });
  },

  listMcpToolCallEvents(toolCallId: string, tenantId: string, workspaceIds: string[]) {
    return prisma.mcpToolCallEvent.findMany({
      where: {
        toolCallId,
        tenantId,
        workspaceId: { in: workspaceIds },
      },
      orderBy: { createdAt: 'asc' },
    });
  },
};
