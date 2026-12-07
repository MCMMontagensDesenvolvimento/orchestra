/* ORCHESTRA IA - Etapa 07.1 */

import { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ClipboardCheck,
  Search,
  Shield,
  ShieldCheck,
  X,
} from 'lucide-react';

import { AppShell } from '@/components/shared/AppShell';
import { OrchestraPageBanner } from '@/components/shared/OrchestraPageBanner';
import { FilterTabs } from '@/components/shared/FilterTabs';
import { KpiCard } from '@/components/shared/KpiCard';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { QueryState, ListLoading } from '@/components/shared/QueryState';
import { Button } from '@/components/ui/button';

import { useAuditLogs } from '@/hooks/queries/useAudit';
import { auditActionLabel } from '@/services/audit.service';
import type { AuditLog, RiskLevel } from '@/types';

import auditHeroArtwork from '@/assets/brand/orchestra-ai-hero.svg';
import './audit-page.css';

const eventLabels: Record<string, string> = {
  assistant_created: 'Assistente Criado',
  assistant_published: 'Assistente Publicado',
  assistant_updated: 'Assistente Atualizado',
  tool_executed: 'Ferramenta Executada',
  knowledge_updated: 'Conhecimento Atualizado',
  user_login: 'Login',
  policy_changed: 'Política Alterada',
  security_alert: 'Alerta de Segurança',
  approval_requested: 'Aprovação Solicitada',
  approval_granted: 'Aprovação Concedida',
};

type RiskFilter = 'all' | RiskLevel;

const riskOptions: {
  value: RiskFilter;
  label: string;
}[] = [
  { value: 'all', label: 'Todos' },
  { value: 'low', label: 'Baixo' },
  { value: 'medium', label: 'Médio' },
  { value: 'high', label: 'Alto' },
  { value: 'critical', label: 'Crítico' },
];

function normalizeSearch(value?: string | null) {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR')
    .trim();
}

function getEventLabel(log: AuditLog) {
  return log.action
    ? auditActionLabel(log.action)
    : eventLabels[log.event] || log.event;
}

function formatTimestamp(timestamp: string) {
  return new Date(timestamp).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function AuditPage() {
  const logsQuery = useAuditLogs();

  const [search, setSearch] = useState('');
  const [riskFilter, setRiskFilter] =
    useState<RiskFilter>('all');

  // Utilizar somente os registros autorizados
  // e ja disponibilizados pela consulta existente.
  const available =
    !logsQuery.isLoading &&
    !logsQuery.isError &&
    logsQuery.data !== undefined;

  const logs = available ? logsQuery.data ?? [] : [];

  const normalizedSearch = normalizeSearch(search);

  const searchedLogs = logs.filter(log => {
    if (!normalizedSearch) return true;

    return [
      getEventLabel(log),
      log.description,
      log.user,
      log.resource,
    ].some(value =>
      normalizeSearch(value).includes(normalizedSearch)
    );
  });

  const visibleLogs = searchedLogs.filter(log =>
    riskFilter === 'all' ||
    log.riskLevel === riskFilter
  );

  const filterItems = riskOptions.map(option => ({
    ...option,
    count: option.value === 'all'
      ? searchedLogs.length
      : searchedLogs.filter(
          log => log.riskLevel === option.value
        ).length,
  }));

  const hasFilters =
    normalizedSearch.length > 0 ||
    riskFilter !== 'all';

  const clearFilters = () => {
    setSearch('');
    setRiskFilter('all');
  };

  const formatCount = (value: number) =>
    available
      ? value.toLocaleString('pt-BR')
      : '—';

  const criticalCount = logs.filter(
    log => log.riskLevel === 'critical'
  ).length;

  // Eventos de solicitacao nao representam
  // necessariamente aprovacoes ainda pendentes.
  const approvalRequestCount = logs.filter(
    log =>
      log.event === 'approval_requested' ||
      log.event === 'assistant_approval_requested'
  ).length;

  const lowRiskCount = logs.filter(
    log => log.riskLevel === 'low'
  ).length;

  return (
    <AppShell>
      <div className="orchestra-front-page orchestra-audit-page animate-fade-in">

        <OrchestraPageBanner
          labelledBy="audit-page-title"
          variant="institutional"
          title="Auditoria e Segurança"
          subtitle="Trilha de auditoria, eventos e alertas de segurança."
          icon={Shield}
          decoration={
            <img
              src={auditHeroArtwork}
              className="orchestra-banner-artwork"
              alt=""
              aria-hidden="true"
              width={336}
              height={292}
            />
          }
        />

        <div className="audit-content">

          <section
            className="audit-summary"
            aria-label="Resumo de auditoria"
          >
            <div className="audit-kpis">

              <KpiCard
                className="audit-kpi"
                label="Eventos carregados"
                value={formatCount(logs.length)}
                icon={<Activity className="h-5 w-5" />}
              />

              <KpiCard
                className="audit-kpi audit-kpi-critical"
                label="Eventos de risco crítico"
                value={formatCount(criticalCount)}
                icon={<AlertTriangle className="h-5 w-5" />}
              />

              <KpiCard
                className="audit-kpi audit-kpi-approval"
                label="Solicitações de aprovação"
                value={formatCount(approvalRequestCount)}
                icon={<ClipboardCheck className="h-5 w-5" />}
              />

              <KpiCard
                className="audit-kpi audit-kpi-low"
                label="Eventos de baixo risco"
                value={formatCount(lowRiskCount)}
                icon={<ShieldCheck className="h-5 w-5" />}
              />

            </div>

            <p className="audit-summary-note">
              Indicadores calculados sobre os registros carregados.
              A classificação de risco segue o serviço de auditoria.
            </p>
          </section>

          {available && (
            <section
              className="audit-controls"
              aria-label="Filtros de auditoria"
            >
              <div className="audit-toolbar">

                <label className="audit-search orchestra-search-field">
                  <Search
                    className="h-5 w-5 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />

                  <span className="sr-only">
                    Buscar eventos de auditoria
                  </span>

                  <input
                    type="search"
                    value={search}
                    onChange={event => setSearch(event.target.value)}
                    placeholder="Buscar eventos, usuários ou recursos..."
                    aria-label="Buscar eventos de auditoria"
                    className="w-full min-w-0 bg-transparent outline-none placeholder:text-muted-foreground"
                  />
                </label>

                {hasFilters && (
                  <Button
                    variant="outline"
                    onClick={clearFilters}
                  >
                    <X
                      className="mr-2 h-4 w-4"
                      aria-hidden="true"
                    />
                    Limpar filtros
                  </Button>
                )}

              </div>

              <div className="audit-filter-row">
                <FilterTabs
                  ariaLabel="Filtrar eventos por risco"
                  items={filterItems}
                  value={riskFilter}
                  onChange={setRiskFilter}
                />

                <span className="audit-filter-note">
                  Contagens dos registros carregados após a busca
                </span>
              </div>
            </section>
          )}

          <QueryState
            query={logsQuery}
            isEmpty={visibleLogs.length === 0}
            loading={<ListLoading rows={6} />}
            emptyIcon={<Shield className="h-6 w-6" />}
            emptyTitle={
              hasFilters
                ? 'Nenhum evento corresponde aos filtros'
                : 'Nenhum log encontrado'
            }
            emptyDescription={
              hasFilters
                ? 'Altere a busca ou limpe os filtros para consultar os registros carregados.'
                : 'Não há eventos de auditoria nos registros carregados.'
            }
            emptyAction={
              hasFilters ? (
                <Button
                  variant="outline"
                  onClick={clearFilters}
                >
                  Limpar filtros
                </Button>
              ) : undefined
            }
            errorTitle="Não foi possível carregar os logs"
            errorDescription="Houve um problema ao recuperar a trilha de auditoria. Tente novamente em instantes."
          >

            <section
              className="audit-events"
              aria-label="Eventos de auditoria"
            >
              <div className="audit-events-heading">

                <div>
                  <h2>Eventos de auditoria</h2>

                  <p role="status">
                    {visibleLogs.length.toLocaleString('pt-BR')}
                    {' de '}
                    {logs.length.toLocaleString('pt-BR')}
                    {' registros carregados'}
                  </p>
                </div>

                <ShieldCheck
                  className="audit-events-icon"
                  aria-hidden="true"
                />

              </div>

              {/* Desktop table */}

              <div className="audit-desktop-table">

                <table className="w-full text-sm">
                  <thead>
                    <tr>
                      <th scope="col">Horário</th>
                      <th scope="col">Evento</th>
                      <th scope="col">Descrição</th>
                      <th scope="col">Usuário</th>
                      <th scope="col">Recurso</th>
                      <th scope="col">Risco</th>
                    </tr>
                  </thead>

                  <tbody>
                    {visibleLogs.map(log => (
                      <tr key={log.id}>

                        <td className="audit-time">
                          {formatTimestamp(log.timestamp)}
                        </td>

                        <td>
                          <span className="audit-event-label">
                            {getEventLabel(log)}
                          </span>
                        </td>

                        <td className="audit-description">
                          {log.description}
                        </td>

                        <td>{log.user}</td>

                        <td>{log.resource}</td>

                        <td>
                          <StatusBadge status={log.riskLevel} />
                        </td>

                      </tr>
                    ))}
                  </tbody>
                </table>

              </div>

              {/* Mobile cards */}

              <div className="audit-mobile-cards">

                {visibleLogs.map(log => (
                  <article
                    key={log.id}
                    className="audit-mobile-card"
                  >
                    <div className="audit-mobile-card-heading">

                      <div className="audit-mobile-icon">
                        <Shield
                          className="h-5 w-5"
                          aria-hidden="true"
                        />
                      </div>

                      <div className="audit-mobile-event">
                        <h3>{getEventLabel(log)}</h3>

                        <p>{formatTimestamp(log.timestamp)}</p>
                      </div>

                      <StatusBadge status={log.riskLevel} />

                    </div>

                    <p className="audit-mobile-description">
                      {log.description}
                    </p>

                    <dl className="audit-mobile-metadata">

                      <div>
                        <dt>Usuário</dt>
                        <dd>{log.user}</dd>
                      </div>

                      <div>
                        <dt>Recurso</dt>
                        <dd>{log.resource}</dd>
                      </div>

                    </dl>

                  </article>
                ))}

              </div>

            </section>

          </QueryState>

        </div>
      </div>
    </AppShell>
  );
}
