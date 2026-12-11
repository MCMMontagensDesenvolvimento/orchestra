import { lookup } from 'node:dns/promises';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  assessCorporateReadonlyServer,
  type McpRemoteServerAssessmentInput,
} from '../../src/modules/mcp/remote/mcp-remote-server-assessment';

vi.mock('node:dns/promises', () => ({
  lookup: vi.fn(),
}));

const origin = 'https://status.example.test';
const secretRef = 'env://ORCHESTRA_CORPORATE_READONLY_STATUS_TOKEN';
const credential = 'synthetic-test-credential-123';

const input: McpRemoteServerAssessmentInput = {
  server: {
    id: 'corporate-test',
    serverType: 'remote',
    status: 'active',
    trustLevel: 'restricted',
    riskLevel: 'medium',
    baseUrl: origin,
    authType: 'bearer',
    secretRef,
  },
  remoteConfig: {
    remoteEnabled: true,
    discoveryEnabled: true,
    executionEnabled: true,
    readOnlyEnabled: true,
    egressAllowlist: origin,
    defaultTimeoutMs: 1000,
    maxTimeoutMs: 5000,
    maxResponseBytes: 4096,
    requireSecretRef: true,
    allowWriteTools: false,
    allowInsecureLocalDemo: false,
    environment: 'production',
  },
  corporateConfig: {
    enabled: true,
    allowedOrigin: origin,
    timeoutMs: 1000,
    maxResponseBytes: 4096,
  },
  environment: {
    ORCHESTRA_CORPORATE_READONLY_STATUS_TOKEN: credential,
  },
};

function server(
  overrides: Partial<McpRemoteServerAssessmentInput['server']>,
) {
  return { ...input.server, ...overrides };
}

function remote(
  overrides: Partial<McpRemoteServerAssessmentInput['remoteConfig']>,
) {
  return { ...input.remoteConfig, ...overrides };
}

function corporate(
  overrides: Partial<McpRemoteServerAssessmentInput['corporateConfig']>,
) {
  return { ...input.corporateConfig, ...overrides };
}

function atOrigin(value: string): Partial<McpRemoteServerAssessmentInput> {
  return {
    server: server({ baseUrl: value }),
    remoteConfig: remote({ egressAllowlist: value }),
    corporateConfig: corporate({ allowedOrigin: value }),
  };
}

const blockedCases: Array<[
  string,
  Partial<McpRemoteServerAssessmentInput>,
  string,
]> = [
  ['local server', { server: server({ serverType: 'local' }) }, 'unsupported_server_type'],
  ['disabled server', { server: server({ status: 'disabled' }) }, 'server_not_active'],
  ['deleted server', { server: server({ deletedAt: new Date() }) }, 'server_not_active'],
  ['remote disabled', { remoteConfig: remote({ remoteEnabled: false }) }, 'remote_disabled'],
  ['execution disabled', { remoteConfig: remote({ executionEnabled: false }) }, 'execution_disabled'],
  ['readonly disabled', { remoteConfig: remote({ readOnlyEnabled: false }) }, 'readonly_disabled'],
  ['write tools enabled', { remoteConfig: remote({ allowWriteTools: true }) }, 'write_tools_not_allowed'],
  ['optional secret ref', { remoteConfig: remote({ requireSecretRef: false }) }, 'secret_ref_must_be_required'],
  ['insecure demo enabled', { remoteConfig: remote({ allowInsecureLocalDemo: true }) }, 'insecure_demo_enabled'],
  ['corporate disabled', { corporateConfig: corporate({ enabled: false }) }, 'corporate_transport_disabled'],
  ['different corporate origin', { server: server({ baseUrl: 'https://other.example.test' }) }, 'corporate_origin_not_approved'],
  ['HTTP origin', atOrigin('http://status.example.test'), 'corporate_origin_not_approved'],
  ['unexpected path', { server: server({ baseUrl: origin + '/v1' }) }, 'corporate_origin_not_approved'],
  ['missing allowlist entry', { remoteConfig: remote({ egressAllowlist: 'https://other.example.test' }) }, 'egress_blocked'],
  ['malformed allowlist', { remoteConfig: remote({ egressAllowlist: origin + ',invalid-origin' }) }, 'egress_blocked'],
  ['localhost', atOrigin('https://localhost'), 'egress_blocked'],
  ['private literal address', atOrigin('https://10.0.0.1'), 'egress_blocked'],
  ['no bearer auth', { server: server({ authType: 'none' }) }, 'bearer_auth_required'],
  ['invalid secret ref', { server: server({ secretRef: 'env://OTHER_TOKEN' }) }, 'corporate_credential_unavailable'],
  ['missing credential', { environment: {} }, 'corporate_credential_unavailable'],
  ['invalid credential format', {
    environment: { ORCHESTRA_CORPORATE_READONLY_STATUS_TOKEN: 'invalid token with spaces' },
  }, 'corporate_credential_unavailable'],
];

describe('corporate readonly server structural assessment', () => {
  afterEach(() => vi.restoreAllMocks());

  it('returns only a candidate without DNS, transport or trust mutation', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const result = assessCorporateReadonlyServer(input);

    expect(result).toEqual({
      status: 'candidate',
      eligibleForAdministrativeReview: true,
      requiresAdministrativeDecision: true,
      reasons: [],
      dnsChecked: false,
      transportChecked: false,
      externalMcpCalled: false,
    });

    expect(input.server.trustLevel).toBe('restricted');
    expect(input.server.riskLevel).toBe('medium');
    expect(lookup).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it.each(blockedCases)('blocks %s', (_name, overrides, reason) => {
    const result = assessCorporateReadonlyServer({
      ...input,
      ...overrides,
    });

    expect(result.status).toBe('blocked');
    expect(result.eligibleForAdministrativeReview).toBe(false);
    expect(result.requiresAdministrativeDecision).toBe(true);
    expect(result.reasons).toContain(reason);
    expect(result.externalMcpCalled).toBe(false);
    expect(result.dnsChecked).toBe(false);
    expect(lookup).not.toHaveBeenCalled();
  });

  it('does not expose credential values, references or destination URLs', () => {
    const result = assessCorporateReadonlyServer(input);
    const serialized = JSON.stringify(result);

    expect(serialized).not.toContain(credential);
    expect(serialized).not.toContain(secretRef);
    expect(serialized).not.toContain(origin);
  });
});
