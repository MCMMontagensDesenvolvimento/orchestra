import { cn } from '@/lib/utils';
import type { AssistantStatus, IngestionStatus, McpServerStatus, RiskLevel } from '@/types';

type StatusType = AssistantStatus | IngestionStatus | McpServerStatus | RiskLevel | string;

const toneClasses = {
  success: 'bg-success/10 text-success-ink',
  warning: 'bg-warning/10 text-warning-ink',
  info: 'bg-info/10 text-info-ink',
  danger: 'bg-destructive/10 text-destructive-ink',
  critical: 'bg-destructive/15 text-destructive-ink',
  neutral: 'bg-muted text-muted-foreground',
};

const statusConfig: Record<string, [label: string, tone: keyof typeof toneClasses]> = {
  published: ['Publicado', 'success'],
  active: ['Ativo', 'success'],
  completed: ['Concluído', 'success'],
  healthy: ['Saudável', 'success'],
  degraded: ['Degradado', 'warning'],
  draft: ['Rascunho', 'warning'],
  testing: ['Em teste', 'info'],
  pending_approval: ['Aguardando aprovação', 'warning'],
  pending: ['Pendente', 'warning'],
  approved: ['Aprovado', 'success'],
  rejected: ['Rejeitado', 'danger'],
  cancelled: ['Cancelado', 'neutral'],
  expired: ['Expirado', 'neutral'],
  draft_test: ['Teste draft', 'info'],
  sandbox: ['Sandbox', 'warning'],
  blocked: ['Bloqueado', 'danger'],
  processing: ['Processando', 'info'],
  passed: ['Passou', 'success'],
  needs_review: ['Revisar', 'warning'],
  archived: ['Arquivado', 'neutral'],
  inactive: ['Inativo', 'neutral'],
  disabled: ['Desabilitado', 'neutral'],
  misconfigured: ['Mal configurado', 'warning'],
  configured_but_execution_disabled: ['Configurado sem execução', 'warning'],
  unavailable: ['Indisponível', 'danger'],
  error: ['Erro', 'danger'],
  failed: ['Falha', 'danger'],
  queued: ['Na fila', 'warning'],
  running: ['Rodando', 'info'],
  completed_placeholder: ['Preparação concluída', 'success'],
  indexed_placeholder: ['Preparado para indexação', 'success'],
  low: ['Baixo', 'success'],
  medium: ['Médio', 'warning'],
  high: ['Alto', 'danger'],
  critical: ['Crítico', 'critical'],
};

interface StatusBadgeProps {
  status: StatusType;
  className?: string;
}

export function StatusBadge({ status, className }: StatusBadgeProps) {
  const [label, tone] = Object.prototype.hasOwnProperty.call(statusConfig, status)
    ? statusConfig[status]
    : [status, 'neutral'] as const;

  return (
    <span className={cn('inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold', toneClasses[tone], className)}>
      <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
      <span className="min-w-0 break-words">{label}</span>
    </span>
  );
}
