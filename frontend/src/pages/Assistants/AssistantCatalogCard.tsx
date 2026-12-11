import { OrchestraCatalogCard } from '@/components/shared/OrchestraCatalogCard';
import { OrchestraAssistantIcon } from '@/components/shared/OrchestraAssistantIcon';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  Archive, ArrowRight, Copy, EllipsisVertical, Eye,
  MessageSquare, Pencil, Play, RotateCcw, Send, Undo2,
} from 'lucide-react';
import { StatusBadge } from '@/components/shared/StatusBadge';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { Assistant } from '@/types';

export type AssistantCatalogMutation = 'publish' | 'unpublish' | 'archive' | 'restore';

export function CatalogStatus({ status }: { status: Assistant['status'] }) {
  return <StatusBadge status={status} className={status === 'draft' ? 'bg-muted text-foreground' : undefined} />;
}

type AssistantCatalogCardProps = {
  assistant: Assistant;
  canEdit: boolean;
  canChat: boolean;
  menu: ReactNode;
};

export function AssistantCatalogCard({ assistant, canEdit, canChat, menu }: AssistantCatalogCardProps) {
  const { id, name, status, description, environment } = assistant;
  const detailPath = `/assistants/${id}`;
  const action = canChat
    ? { href: `/chat/${id}`, label: 'Iniciar conversa', name: `Iniciar conversa com ${name}`, icon: MessageSquare }
    : status === 'draft' && canEdit
      ? { href: `${detailPath}/edit`, label: 'Editar', name: `Editar ${name}`, icon: Pencil }
      : { href: detailPath, label: 'Ver detalhes', name: `Ver detalhes de ${name}`, icon: Eye };

  return (
    <OrchestraCatalogCard to={detailPath} className="catalog-card orchestra-catalog-card--compact">
      <div className="orchestra-catalog-card__header">
        <div className="orchestra-catalog-card__icon">
          <OrchestraAssistantIcon assistant={assistant} />
        </div>
        <div className="orchestra-catalog-card__content">
          <h2 className="orchestra-catalog-card__title">
            <Link
              to={detailPath}
              title={name}
              className="orchestra-card-title line-clamp-2 [overflow-wrap:anywhere] rounded-sm transition-colors hover:text-primary-ink"
            >
              {name}
            </Link>
          </h2>
          <p className="orchestra-catalog-card__description line-clamp-3"
            title={description || undefined}>
            {description || 'Descrição não informada.'}
          </p>
          <div className="orchestra-catalog-card__badges">
            <CatalogStatus status={status} />
            {environment && (
              <span className="max-w-full break-words rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                {environment}
              </span>
            )}
          </div>
        </div>
        {menu}
      </div>
      <Link
        to={action.href}
        aria-label={action.name}
        className="orchestra-catalog-card__action"
      >
        <action.icon className="size-4 shrink-0 sm:size-5" aria-hidden="true" />
        {action.label}
        <ArrowRight className="size-4 shrink-0 sm:size-5" aria-hidden="true" />
      </Link>
    </OrchestraCatalogCard>
  );
}

type AssistantCatalogActionsProps = {
  assistant: Assistant;
  canEdit: boolean;
  canChat: boolean;
  hasPermission: (permission: string) => boolean;
  isPending: (action: AssistantCatalogMutation) => boolean;
  onAction: (action: AssistantCatalogMutation) => void;
};

export function AssistantCatalogActions({
  assistant, canEdit, canChat, hasPermission, isPending, onAction,
}: AssistantCatalogActionsProps) {
  const { id, name, status } = assistant;
  const detailPath = `/assistants/${id}`;
  const managementActions = [
    { key: 'publish', label: 'Publicar', icon: Send, shown: status !== 'published' && status !== 'archived' },
    { key: 'unpublish', label: 'Despublicar', icon: Undo2, shown: status === 'published' },
    { key: 'archive', label: 'Arquivar', icon: Archive, shown: status !== 'archived' },
    { key: 'restore', label: 'Restaurar', icon: RotateCcw, shown: status === 'archived' },
  ] as const;
  const availableActions = managementActions.filter(({ key, shown }) => shown && hasPermission(`assistants.${key}`));

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label={`Ações de ${name}`}
          className="grid -mr-1 size-10 shrink-0 place-items-center rounded-lg text-foreground transition-colors hover:bg-muted">
          <EllipsisVertical className="size-5" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-40">
        <DropdownMenuItem asChild>
          <Link to={detailPath}><Eye className="mr-2 size-4" aria-hidden="true" />Ver detalhes</Link>
        </DropdownMenuItem>
        {canEdit && (
          <DropdownMenuItem asChild>
            <Link to={`${detailPath}/edit`}><Pencil className="mr-2 size-4" aria-hidden="true" />Editar</Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem disabled>
          <Copy className="mr-2 size-4" aria-hidden="true" />Duplicar
        </DropdownMenuItem>
        {canChat ? (
          <DropdownMenuItem asChild>
            <Link to={`/chat/${id}`}><Play className="mr-2 size-4" aria-hidden="true" />Testar</Link>
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem disabled><Play className="mr-2 size-4" aria-hidden="true" />Testar</DropdownMenuItem>
        )}
        {availableActions.length > 0 && <DropdownMenuSeparator />}
        {availableActions.map(({ key, label, icon: Icon }) => (
          <DropdownMenuItem key={key} disabled={isPending(key)} onSelect={() => onAction(key)}>
            <Icon className="mr-2 size-4" aria-hidden="true" />{label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
