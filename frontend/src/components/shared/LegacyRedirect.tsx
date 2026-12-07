import { Navigate, useLocation } from 'react-router-dom';

/**
 * ORCHESTRA IA - Etapa 09.5
 * Compatibilidade com os enderecos antigos /app/*.
 * Preserva subpaths, query strings e hashes.
 * As rotas de destino continuam protegidas.
 */
export default function LegacyRedirect() {
  const location = useLocation();

  const path = location.pathname.replace(
    /^\/app(?=\/|$)/i,
    '',
  );

  const target = !path || path === '/'
    ? '/dashboard'
    : path === '/admin' || path === '/admin/'
      ? '/admin/users'
      : path;

  const allowed =
    /^\/(?:dashboard|assistants|knowledge|mcp|chat|analytics|audit|admin|settings|profile)(?:\/|$)/i
      .test(target)
    && !target.includes('//')
    && !target.includes('\\');

  if (!allowed) {
    return <Navigate to="/404" replace />;
  }

  return (
    <Navigate
      to={{
        pathname: target,
        search: location.search,
        hash: location.hash,
      }}
      replace
    />
  );
}
