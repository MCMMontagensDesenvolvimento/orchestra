import { isIP } from 'node:net';
import {
  isBlockedMcpRemoteAddress,
  validateMcpRemoteEgressOrigin,
} from './mcp-remote-egress';
import { matchesCorporateReadonlyOrigin } from './mcp-remote-transport.factory';
import { hasCorporateReadonlyCredential } from './corporate-readonly/corporate-readonly.transport';
import type { CorporateReadonlyConfig } from './corporate-readonly/corporate-readonly.config';
import type {
  GovernedMcpRemoteServer,
  McpRemoteFeatureConfig,
} from './mcp-remote.types';

export interface McpRemoteServerAssessmentInput {
  server: GovernedMcpRemoteServer;
  remoteConfig: McpRemoteFeatureConfig;
  corporateConfig: CorporateReadonlyConfig;
  environment?: NodeJS.ProcessEnv;
}

// A candidate is structurally suitable for administrative review.
// It is not an execution approval, trust assignment or readiness proof.
export function assessCorporateReadonlyServer(
  input: McpRemoteServerAssessmentInput,
) {
  const { server, remoteConfig, corporateConfig } = input;
  const reasons: string[] = [];

  if (server.serverType !== 'remote') {
    reasons.push('unsupported_server_type');
  }

  if (server.status !== 'active' || server.deletedAt) {
    reasons.push('server_not_active');
  }

  if (!remoteConfig.remoteEnabled) {
    reasons.push('remote_disabled');
  }

  if (!remoteConfig.executionEnabled) {
    reasons.push('execution_disabled');
  }

  if (!remoteConfig.readOnlyEnabled) {
    reasons.push('readonly_disabled');
  }

  if (remoteConfig.allowWriteTools !== false) {
    reasons.push('write_tools_not_allowed');
  }

  if (remoteConfig.requireSecretRef !== true) {
    reasons.push('secret_ref_must_be_required');
  }

  if (remoteConfig.allowInsecureLocalDemo === true) {
    reasons.push('insecure_demo_enabled');
  }

  if (!corporateConfig.enabled) {
    reasons.push('corporate_transport_disabled');
  }

  if (!matchesCorporateReadonlyOrigin(server.baseUrl, corporateConfig)) {
    reasons.push('corporate_origin_not_approved');
  }

  try {
    // Never enable local HTTP exceptions for corporate admission.
    const target = validateMcpRemoteEgressOrigin(
      server.baseUrl ?? '',
      remoteConfig.egressAllowlist,
      { environment: 'production' },
    );

    // Reject blocked literal IP addresses without resolving a hostname.
    if (isIP(target.host) && isBlockedMcpRemoteAddress(target.host)) {
      reasons.push('egress_blocked');
    }
  } catch {
    reasons.push('egress_blocked');
  }

  if (server.authType !== 'bearer') {
    reasons.push('bearer_auth_required');
  }

  if (
    !server.secretRef
    || !hasCorporateReadonlyCredential(
      server.secretRef,
      input.environment,
    )
  ) {
    reasons.push('corporate_credential_unavailable');
  }

  return {
    status: reasons.length === 0 ? 'candidate' as const : 'blocked' as const,
    eligibleForAdministrativeReview: reasons.length === 0,
    requiresAdministrativeDecision: true as const,
    reasons,
    dnsChecked: false as const,
    transportChecked: false as const,
    externalMcpCalled: false as const,
  };
}
