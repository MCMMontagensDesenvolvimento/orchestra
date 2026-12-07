import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { LoaderCircle, ShieldCheck } from 'lucide-react';
import loginWaves from '@/assets/brand/orchestra-login-waves.svg';
import { OrchestraLogo } from '@/components/shared/OrchestraLogo';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  canStartMicrosoftSso,
  getMicrosoftSsoErrorMessage,
  redirectToMicrosoftSsoLogin,
} from '@/lib/microsoft-sso';
import { useSsoConfigQuery } from '@/hooks/queries/useAuth';
import './login.css';

function MicrosoftMark() {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 22 22">
      <path fill="#F25022" d="M0 0h10v10H0z" />
      <path fill="#7FBA00" d="M12 0h10v10H12z" />
      <path fill="#00A4EF" d="M0 12h10v10H0z" />
      <path fill="#FFB900" d="M12 12h10v10H12z" />
    </svg>
  );
}

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { data: ssoConfig, isLoading: verifyingSso } = useSsoConfigQuery();
  const [ssoErrorMessage, setSsoErrorMessage] = useState<string | null>(null);
  const [redirectingToSso, setRedirectingToSso] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const errorCode = params.get('sso_error');
    const safeMessage = getMicrosoftSsoErrorMessage(errorCode);
    if (!safeMessage) return;

    setSsoErrorMessage(safeMessage);
    params.delete('sso_error');
    const nextSearch = params.toString();
    navigate(
      {
        pathname: location.pathname,
        search: nextSearch ? `?${nextSearch}` : '',
      },
      { replace: true, state: location.state },
    );
  }, [location.pathname, location.search, location.state, navigate]);

  const microsoftSsoReady = canStartMicrosoftSso(ssoConfig);
  const microsoftSsoBusy = verifyingSso || redirectingToSso;
  let microsoftSsoStatus: string | null = null;
  if (verifyingSso) {
    microsoftSsoStatus = 'Verificando login corporativo Microsoft.';
  } else if (!ssoConfig) {
    microsoftSsoStatus = 'Configuração de login corporativo indisponível.';
  } else if (!ssoConfig.enabled) {
    microsoftSsoStatus = 'Login corporativo nao esta habilitado neste ambiente.';
  } else if (!ssoConfig.configured) {
    microsoftSsoStatus = 'Login corporativo ainda nao esta configurado corretamente.';
  } else if (!microsoftSsoReady) {
    microsoftSsoStatus = 'Configuracao de login corporativo indisponivel.';
  }

  const handleMicrosoftLogin = () => {
    if (!ssoConfig || !microsoftSsoReady || microsoftSsoBusy) return;
    setSsoErrorMessage(null);
    setRedirectingToSso(true);
    try {
      if (redirectToMicrosoftSsoLogin(ssoConfig)) return;
    } catch {
      // Use the same message when the browser refuses the navigation.
    }
    setRedirectingToSso(false);
    setSsoErrorMessage('Login corporativo indisponivel neste ambiente.');
  };

  return (
    <div className="orchestra-login">
      <aside aria-label="Sobre o Orchestra IA" className="orchestra-login__brand">
        <img src={loginWaves} alt="" aria-hidden="true" className="orchestra-login__waves" />
        <div className="orchestra-login__institution">
          <OrchestraLogo variant="white" width={440} className="orchestra-login__logo" />
          <span aria-hidden="true" className="orchestra-login__rule" />
          <p className="orchestra-login__welcome">
            Bem-vindo ao<br />Orchestra IA
          </p>
          <p className="orchestra-login__description">
            A plataforma da MCM para acessar assistentes corporativos, consultar o conhecimento interno e obter suporte nas suas tarefas do dia a dia.
          </p>
        </div>
      </aside>

      <main className="orchestra-login__access" aria-label="Autenticação corporativa">
        <div className="grid w-full min-w-0 max-w-[28.75rem] gap-7">
          {ssoErrorMessage && (
            <Alert variant="destructive" className="text-destructive-ink">
              <AlertDescription>{ssoErrorMessage}</AlertDescription>
            </Alert>
          )}

          <Button
            type="button"
            variant="outline"
            className="orchestra-login__microsoft h-[var(--login-control-height)] w-full gap-3.5 rounded-lg text-base font-bold [&_svg]:size-6"
            disabled={!microsoftSsoReady || microsoftSsoBusy}
            aria-busy={microsoftSsoBusy}
            aria-describedby={microsoftSsoStatus ? 'orchestra-login-sso-status' : undefined}
            onClick={handleMicrosoftLogin}
          >
            {redirectingToSso ? (
              <LoaderCircle aria-hidden="true" className="motion-safe:animate-spin" />
            ) : (
              <MicrosoftMark />
            )}
            Entrar com Microsoft
          </Button>

          <div className="flex items-start gap-3.5 text-sm leading-snug text-muted-foreground">
            <ShieldCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-foreground" />
            <div className="min-w-0 space-y-1.5">
              <p>
                Use sua conta corporativa para acessar o Orchestra IA com segurança. Ao entrar, você concorda com as políticas de uso da plataforma da MCM.
                {' '}Acesso restrito a usuários autorizados.
              </p>
              {microsoftSsoStatus && <p id="orchestra-login-sso-status" role="status">{microsoftSsoStatus}</p>}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
