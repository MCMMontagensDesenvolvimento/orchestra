import { Router } from 'express';
import { requireAuth, requirePermission } from '../../shared/middleware/auth.middleware';
import { idParamsSchema } from '../../shared/validation/pagination';
import { validateBody, validateParams, validateQuery } from '../../shared/validation/validate';
import { mcpController } from './mcp.controller';
import { mcpExecutionApprovalController } from './mcp-execution-approval.controller';
import {
  mcpExecutionApprovalCreateSchema,
  mcpExecutionApprovalDecisionSchema,
  mcpExecutionApprovalParamsSchema,
  mcpExecutionApprovalsQuerySchema,
} from './mcp-execution-approval.schema';
import { mcpRemoteCatalogAdminController } from './remote/mcp-remote-catalog-admin.controller';
import {
  mcpRemoteCatalogApplyLedgersQuerySchema,
  mcpRemoteCatalogEntriesQuerySchema,
} from './remote/mcp-remote-catalog-admin.schema';
import {
  assistantMcpBindingCreateSchema,
  assistantMcpBindingParamsSchema,
  assistantMcpBindingUpdateSchema,
  mcpPromptCreateSchema,
  mcpResourceCreateSchema,
  mcpExecutionRequestSchema,
  mcpRemoteCatalogMaterializeSchema,
  mcpRemoteImportApplySchema,
  mcpServerChildParamsSchema,
  mcpServerCreateSchema,
  mcpServerGovernanceClassificationSchema,
  mcpServersQuerySchema,
  mcpServerUpdateSchema,
  mcpToolCallParamsSchema,
  mcpToolCallsQuerySchema,
  mcpToolCreateSchema,
  mcpToolGovernanceEligibilitySchema,
  mcpGovernanceRevocationSchema,
  mcpToolParamsSchema,
  mcpToolUpdateSchema,
} from './mcp.schema';

export function createMcpRouter() {
  const router = Router();

  router.get(
    '/remote-catalog/entries',
    requireAuth,
    requirePermission('mcp.manage'),
    validateQuery(mcpRemoteCatalogEntriesQuerySchema),
    (req, res, next) => {
      void mcpRemoteCatalogAdminController.listEntries(req, res).catch(next);
    },
  );
  router.get(
    '/remote-catalog/entries/:id',
    requireAuth,
    requirePermission('mcp.manage'),
    validateParams(idParamsSchema),
    (req, res, next) => {
      void mcpRemoteCatalogAdminController.getEntry(req, res).catch(next);
    },
  );
  router.post(
    '/remote-catalog/entries/:id/materialize',
    requireAuth,
    requirePermission('mcp.manage'),
    validateParams(idParamsSchema),
    validateBody(mcpRemoteCatalogMaterializeSchema),
    (req, res, next) => {
      void mcpController.materializeRemoteCatalogEntry(req, res).catch(next);
    },
  );

  router.get(
    '/remote-catalog/apply-ledgers',
    requireAuth,
    requirePermission('mcp.manage'),
    validateQuery(mcpRemoteCatalogApplyLedgersQuerySchema),
    (req, res, next) => {
      void mcpRemoteCatalogAdminController.listApplyLedgers(req, res).catch(next);
    },
  );
  router.get(
    '/remote-catalog/apply-ledgers/:id',
    requireAuth,
    requirePermission('mcp.manage'),
    validateParams(idParamsSchema),
    (req, res, next) => {
      void mcpRemoteCatalogAdminController.getApplyLedger(req, res).catch(next);
    },
  );

  router.get('/servers', requireAuth, requirePermission('mcp.read'), validateQuery(mcpServersQuerySchema), (req, res, next) => {
    void mcpController.listServers(req, res).catch(next);
  });
  router.post('/servers', requireAuth, requirePermission('mcp.create'), validateBody(mcpServerCreateSchema), (req, res, next) => {
    void mcpController.createServer(req, res).catch(next);
  });
  router.get('/servers/:id', requireAuth, requirePermission('mcp.read'), validateParams(idParamsSchema), (req, res, next) => {
    void mcpController.getServer(req, res).catch(next);
  });
  router.get('/servers/:id/local-demo-precheck', requireAuth, requirePermission('mcp.read'), validateParams(idParamsSchema), (req, res, next) => {
    void mcpController.getLocalDemoPrecheck(req, res).catch(next);
  });
  router.get('/servers/:id/remote-readiness', requireAuth, requirePermission('mcp.read'), validateParams(idParamsSchema), (req, res, next) => {
    void mcpController.getRemoteReadiness(req, res).catch(next);
  });
  router.get('/servers/:id/remote-discovery', requireAuth, requirePermission('mcp.tools.read'), validateParams(idParamsSchema), (req, res, next) => {
    void mcpController.discoverRemoteTools(req, res).catch(next);
  });
  router.post(
    '/servers/:id/remote-review',
    requireAuth,
    requirePermission('mcp.manage'),
    validateParams(idParamsSchema),
    (req, res, next) => {
      void mcpController.createRemoteReviewPackage(req, res).catch(next);
    },
  );

  router.post(
    '/servers/:id/remote-import-plan',
    requireAuth,
    requirePermission('mcp.manage'),
    validateParams(idParamsSchema),
    (req, res, next) => {
      void mcpController.createRemoteImportPlan(req, res).catch(next);
    },
  );

  router.post(
    '/servers/:id/remote-import-apply',
    requireAuth,
    requirePermission('mcp.manage'),
    validateParams(idParamsSchema),
    validateBody(mcpRemoteImportApplySchema),
    (req, res, next) => {
      void mcpController.applyRemoteImportPlan(req, res).catch(next);
    },
  );

  router.get(
    '/servers/:id/governance-assessment',
    requireAuth,
    requirePermission('mcp.read'),
    requirePermission('mcp.policies.manage'),
    validateParams(idParamsSchema),
    (req, res, next) => {
      void mcpController.getServerGovernanceAssessment(req, res).catch(next);
    },
  );

  router.post(
    '/servers/:id/governance-classification',
    requireAuth,
    requirePermission('mcp.update'),
    requirePermission('mcp.policies.manage'),
    validateParams(idParamsSchema),
    validateBody(mcpServerGovernanceClassificationSchema),
    (req, res, next) => {
      void mcpController.classifyRemoteServer(req, res).catch(next);
    },
  );

  router.post(
    '/servers/:id/governance-revocation',
    requireAuth,
    requirePermission('mcp.update'),
    requirePermission('mcp.policies.manage'),
    validateParams(idParamsSchema),
    validateBody(mcpGovernanceRevocationSchema),
    (req, res, next) => {
      void mcpController.revokeServerClassification(req, res).catch(next);
    },
  );

  router.patch(
    '/servers/:id',
    requireAuth,
    requirePermission('mcp.update'),
    validateParams(idParamsSchema),
    validateBody(mcpServerUpdateSchema),
    (req, res, next) => {
      void mcpController.updateServer(req, res).catch(next);
    },
  );
  router.post('/servers/:id/archive', requireAuth, requirePermission('mcp.archive'), validateParams(idParamsSchema), (req, res, next) => {
    void mcpController.archiveServer(req, res).catch(next);
  });
  router.post('/servers/:id/restore', requireAuth, requirePermission('mcp.restore'), validateParams(idParamsSchema), (req, res, next) => {
    void mcpController.restoreServer(req, res).catch(next);
  });

  router.get('/servers/:id/tools', requireAuth, requirePermission('mcp.tools.read'), validateParams(mcpServerChildParamsSchema), (req, res, next) => {
    void mcpController.listTools(req, res).catch(next);
  });
  router.post(
    '/servers/:id/tools',
    requireAuth,
    requirePermission('mcp.tools.manage'),
    validateParams(mcpServerChildParamsSchema),
    validateBody(mcpToolCreateSchema),
    (req, res, next) => {
      void mcpController.createTool(req, res).catch(next);
    },
  );
  router.get(
    '/tools/:toolId/governance-assessment',
    requireAuth,
    requirePermission('mcp.tools.read'),
    requirePermission('mcp.policies.manage'),
    validateParams(mcpToolParamsSchema),
    (req, res, next) => {
      void mcpController.getToolGovernanceAssessment(req, res).catch(next);
    },
  );

  router.post(
    '/tools/:toolId/governance-eligibility',
    requireAuth,
    requirePermission('mcp.tools.manage'),
    requirePermission('mcp.policies.manage'),
    validateParams(mcpToolParamsSchema),
    validateBody(mcpToolGovernanceEligibilitySchema),
    (req, res, next) => {
      void mcpController.grantToolEligibility(req, res).catch(next);
    },
  );

  router.post(
    '/tools/:toolId/governance-revocation',
    requireAuth,
    requirePermission('mcp.tools.manage'),
    requirePermission('mcp.policies.manage'),
    validateParams(mcpToolParamsSchema),
    validateBody(mcpGovernanceRevocationSchema),
    (req, res, next) => {
      void mcpController.revokeToolEligibility(req, res).catch(next);
    },
  );

  router.patch(
    '/tools/:toolId',
    requireAuth,
    requirePermission('mcp.tools.manage'),
    validateParams(mcpToolParamsSchema),
    validateBody(mcpToolUpdateSchema),
    (req, res, next) => {
      void mcpController.updateTool(req, res).catch(next);
    },
  );
  router.post('/tools/:toolId/archive', requireAuth, requirePermission('mcp.tools.manage'), validateParams(mcpToolParamsSchema), (req, res, next) => {
    void mcpController.archiveTool(req, res).catch(next);
  });

  router.get('/tool-calls', requireAuth, requirePermission('mcp.tools.read'), validateQuery(mcpToolCallsQuerySchema), (req, res, next) => {
    void mcpController.listToolCalls(req, res).catch(next);
  });
  router.get('/bindings', requireAuth, requirePermission('mcp.read'), (req, res, next) => {
    void mcpController.listCatalogBindings(req, res).catch(next);
  });
  router.get('/tool-calls/:toolCallId', requireAuth, requirePermission('mcp.tools.read'), validateParams(mcpToolCallParamsSchema), (req, res, next) => {
    void mcpController.getToolCall(req, res).catch(next);
  });
  router.get('/tool-calls/:toolCallId/events', requireAuth, requirePermission('mcp.tools.read'), validateParams(mcpToolCallParamsSchema), (req, res, next) => {
    void mcpController.listToolCallEvents(req, res).catch(next);
  });

  router.get('/servers/:id/resources', requireAuth, requirePermission('mcp.read'), validateParams(mcpServerChildParamsSchema), (req, res, next) => {
    void mcpController.listResources(req, res).catch(next);
  });
  router.post(
    '/servers/:id/resources',
    requireAuth,
    requirePermission('mcp.update'),
    validateParams(mcpServerChildParamsSchema),
    validateBody(mcpResourceCreateSchema),
    (req, res, next) => {
      void mcpController.createResource(req, res).catch(next);
    },
  );
  router.get('/servers/:id/prompts', requireAuth, requirePermission('mcp.read'), validateParams(mcpServerChildParamsSchema), (req, res, next) => {
    void mcpController.listPrompts(req, res).catch(next);
  });
  router.post(
    '/servers/:id/prompts',
    requireAuth,
    requirePermission('mcp.update'),
    validateParams(mcpServerChildParamsSchema),
    validateBody(mcpPromptCreateSchema),
    (req, res, next) => {
      void mcpController.createPrompt(req, res).catch(next);
    },
  );

  return router;
}

export function registerAssistantMcpBindingRoutes(router: Router) {
  router.get(
    '/:id/mcp/execution-approvals',
    requireAuth,
    requirePermission('mcp.execution_approvals.read'),
    validateParams(idParamsSchema),
    validateQuery(mcpExecutionApprovalsQuerySchema),
    (req, res, next) => {
      void mcpExecutionApprovalController.list(req, res).catch(next);
    },
  );
  router.post(
    '/:id/mcp/execution-approvals',
    requireAuth,
    requirePermission('mcp.execution_approvals.request'),
    validateParams(idParamsSchema),
    validateBody(mcpExecutionApprovalCreateSchema),
    (req, res, next) => {
      void mcpExecutionApprovalController.create(req, res).catch(next);
    },
  );
  router.post(
    '/:id/mcp/execution-approvals/:approvalId/approve',
    requireAuth,
    requirePermission('mcp.execution_approvals.approve'),
    validateParams(mcpExecutionApprovalParamsSchema),
    validateBody(mcpExecutionApprovalDecisionSchema),
    (req, res, next) => {
      void mcpExecutionApprovalController.approve(req, res).catch(next);
    },
  );
  router.post(
    '/:id/mcp/execution-approvals/:approvalId/reject',
    requireAuth,
    requirePermission('mcp.execution_approvals.reject'),
    validateParams(mcpExecutionApprovalParamsSchema),
    validateBody(mcpExecutionApprovalDecisionSchema),
    (req, res, next) => {
      void mcpExecutionApprovalController.reject(req, res).catch(next);
    },
  );
  router.post(
    '/:id/mcp/execution-approvals/:approvalId/cancel',
    requireAuth,
    requirePermission('mcp.execution_approvals.cancel'),
    validateParams(mcpExecutionApprovalParamsSchema),
    validateBody(mcpExecutionApprovalDecisionSchema),
    (req, res, next) => {
      void mcpExecutionApprovalController.cancel(req, res).catch(next);
    },
  );

  router.post(
    '/:id/mcp/precheck',
    requireAuth,
    requirePermission('execution.precheck'),
    validateParams(idParamsSchema),
    validateBody(mcpExecutionRequestSchema),
    (req, res, next) => {
      void mcpController.precheckSandboxExecution(req, res).catch(next);
    },
  );
  router.post(
    '/:id/mcp/tool-calls',
    requireAuth,
    requirePermission('execution.run_sandbox'),
    validateParams(idParamsSchema),
    validateBody(mcpExecutionRequestSchema),
    (req, res, next) => {
      void mcpController.runSandboxToolCall(req, res).catch(next);
    },
  );
  router.get(
    '/:id/mcp/tool-calls',
    requireAuth,
    requirePermission('mcp.tools.read'),
    validateParams(idParamsSchema),
    validateQuery(mcpToolCallsQuerySchema),
    (req, res, next) => {
      void mcpController.listAssistantToolCalls(req, res).catch(next);
    },
  );

  router.get('/:id/mcp-bindings', requireAuth, requirePermission('mcp.read'), validateParams(idParamsSchema), (req, res, next) => {
    void mcpController.listBindings(req, res).catch(next);
  });
  router.post(
    '/:id/mcp-bindings',
    requireAuth,
    requirePermission('mcp.bind'),
    validateParams(idParamsSchema),
    validateBody(assistantMcpBindingCreateSchema),
    (req, res, next) => {
      void mcpController.createBinding(req, res).catch(next);
    },
  );
  router.patch(
    '/:id/mcp-bindings/:bindingId',
    requireAuth,
    requirePermission('mcp.bind'),
    validateParams(assistantMcpBindingParamsSchema),
    validateBody(assistantMcpBindingUpdateSchema),
    (req, res, next) => {
      void mcpController.updateBinding(req, res).catch(next);
    },
  );
  router.delete(
    '/:id/mcp-bindings/:bindingId',
    requireAuth,
    requirePermission('mcp.bind'),
    validateParams(assistantMcpBindingParamsSchema),
    (req, res, next) => {
      void mcpController.removeBinding(req, res).catch(next);
    },
  );
}
