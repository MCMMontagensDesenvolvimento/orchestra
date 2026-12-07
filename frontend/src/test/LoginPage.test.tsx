import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import type { SsoProviderConfig } from '@/types';
import LoginPage from '@/pages/Auth/LoginPage';
import {
  MICROSOFT_SSO_LOGIN_URL,
  microsoftSsoNavigator,
  resolveMicrosoftSsoBackendLoginUrl,
} from '@/lib/microsoft-sso';
import { authService } from '@/services/auth.service';
import { ApiError } from '@/services/api/api-error';

vi.mock('@/services/auth.service', () => ({
  authService: {
    ssoConfig: vi.fn(),
    devLogin: vi.fn(),
    logout: vi.fn(),
    me: vi.fn(),
  },
}));

const ssoConfig = (overrides: Partial<SsoProviderConfig> = {}): SsoProviderConfig => ({
  provider: 'microsoft',
  enabled: true,
  configured: true,
  allowedDomains: ['empresa.com'],
  loginUrl: MICROSOFT_SSO_LOGIN_URL,
  ...overrides,
});

function renderLogin(route = '/login') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([{ path: '/login', element: <LoginPage /> }], { initialEntries: [route] });

  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

const microsoftButton = () => screen.getByRole('button', { name: 'Entrar com Microsoft' });

describe('LoginPage', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(authService.ssoConfig).mockResolvedValue(ssoConfig());
    vi.spyOn(microsoftSsoNavigator, 'assign').mockImplementation(() => undefined);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('offers Microsoft as the only login action and preserves the security notice', async () => {
    renderLogin();

    const access = screen.getByRole('main');
    const panel = within(access);
    const button = microsoftButton();
    await waitFor(() => expect(button).toBeEnabled());
    expect(panel.getAllByRole('button', { hidden: true })).toEqual([button]);
    expect(access.querySelector('form, input, button[type="submit"]')).toBeNull();
    expect(panel.queryByText(/bem-vindo de volta|acesse com suas credenciais|esqueceu a senha|^login corporativo$/i)).not.toBeInTheDocument();
    expect(panel.queryByRole('alert')).not.toBeInTheDocument();

    const notice = panel.getByText(/Use sua conta corporativa para acessar o Orchestra IA com segurança/i);
    expect(notice).toHaveTextContent('políticas de uso da plataforma da MCM');
    expect(notice).toHaveTextContent('Acesso restrito a usuários autorizados.');

    button.focus();
    expect(button).toHaveFocus();
    expect(authService.devLogin).not.toHaveBeenCalled();
  });

  it('disables Microsoft login and describes progress while loading the SSO configuration', () => {
    vi.mocked(authService.ssoConfig).mockReturnValueOnce(new Promise(() => {}));
    renderLogin();

    const button = microsoftButton();
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('status')).toHaveTextContent('Verificando login corporativo Microsoft.');
    expect(button).toHaveAccessibleDescription('Verificando login corporativo Microsoft.');
    fireEvent.click(button);
    expect(microsoftSsoNavigator.assign).not.toHaveBeenCalled();
  });

  it.each([
    [{ enabled: false, configured: false }, /n[aã]o est[aá] habilitado/i],
    [{ enabled: true, configured: false }, /n[aã]o est[aá] configurado corretamente/i],
  ] as const)('disables Microsoft login when the SSO configuration is %j', async (config, message) => {
    vi.mocked(authService.ssoConfig).mockResolvedValueOnce(ssoConfig(config));
    renderLogin();

    expect(await screen.findByText(message)).toBeInTheDocument();
    const button = microsoftButton();
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'false');
    expect(button).toHaveAccessibleDescription(message);
    fireEvent.click(button);
    expect(microsoftSsoNavigator.assign).not.toHaveBeenCalled();
  });

  it('keeps the Microsoft button disabled and explains the unavailable configuration when the request fails', async () => {
    vi.mocked(authService.ssoConfig).mockRejectedValueOnce(ApiError.server('internal_upstream_error'));
    renderLogin();

    const button = microsoftButton();
    await waitFor(() => expect(button).toHaveAttribute('aria-busy', 'false'));
    expect(button).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('Configuração de login corporativo indisponível.');
    expect(button).toHaveAccessibleDescription('Configuração de login corporativo indisponível.');
    expect(screen.queryByText(/internal_upstream_error/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Entrar' })).not.toBeInTheDocument();
    fireEvent.click(button);
    expect(microsoftSsoNavigator.assign).not.toHaveBeenCalled();
    expect(authService.devLogin).not.toHaveBeenCalled();
  });

  it('redirects to the backend API loginUrl and blocks duplicate activation', async () => {
    renderLogin('/login?sso_error=provider_error');

    const button = microsoftButton();
    await waitFor(() => expect(button).toBeEnabled());
    expect(screen.getByRole('alert')).toHaveTextContent('A Microsoft retornou uma falha no login. Tente novamente.');
    expect(button).toHaveAttribute('type', 'button');
    fireEvent.click(button);

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    fireEvent.click(button);
    expect(microsoftSsoNavigator.assign).toHaveBeenCalledExactlyOnceWith(resolveMicrosoftSsoBackendLoginUrl(MICROSOFT_SSO_LOGIN_URL));
    expect(authService.devLogin).not.toHaveBeenCalled();
  });

  it('does not redirect when backend returns an invalid loginUrl', async () => {
    vi.mocked(authService.ssoConfig).mockResolvedValueOnce(ssoConfig({ loginUrl: 'https://identity.example.test/start' }));
    renderLogin();

    const button = microsoftButton();
    await waitFor(() => expect(button).toHaveAttribute('aria-busy', 'false'));
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(/indispon[ií]vel/i);
    fireEvent.click(button);
    expect(microsoftSsoNavigator.assign).not.toHaveBeenCalled();
  });

  it('allows retry after the browser cannot start the Microsoft redirect', async () => {
    vi.mocked(microsoftSsoNavigator.assign).mockImplementationOnce(() => { throw new Error('internal_redirect_error'); });
    renderLogin();

    const button = microsoftButton();
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);

    expect(screen.getByRole('alert')).toHaveTextContent(/login corporativo indispon[ií]vel neste ambiente/i);
    expect(screen.queryByText(/internal_redirect_error/)).not.toBeInTheDocument();
    expect(button).toBeEnabled();
    expect(button).toHaveAttribute('aria-busy', 'false');
    fireEvent.click(button);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(button).toBeDisabled();
    expect(microsoftSsoNavigator.assign).toHaveBeenCalledTimes(2);
  });

  it('shows a safe message for a known sso_error and removes only that parameter from the URL', async () => {
    const router = renderLogin('/login?sso_error=state_invalid&origem=test');

    expect(await screen.findByRole('alert')).toHaveTextContent('Nao foi possivel validar a tentativa de login. Tente novamente.');
    expect(router.state.location.search).toBe('?origem=test');
    expect(router.state.historyAction).toBe('REPLACE');
    expect(document.body.textContent ?? '').not.toContain('state_invalid');
  });

  it('shows a generic safe message for an unknown sso_error', async () => {
    const router = renderLogin('/login?sso_error=upstream_detail_access_token');

    expect(await screen.findByRole('alert')).toHaveTextContent('Nao foi possivel concluir o login corporativo. Tente novamente.');
    expect(router.state.location.search).toBe('');
    const rendered = document.body.textContent ?? '';
    expect(rendered).not.toMatch(/client_secret|id_token|access_token|refresh_token|authorization_code|state|nonce/i);
  });
});
