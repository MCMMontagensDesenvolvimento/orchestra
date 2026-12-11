import { OrchestraCatalogCard } from '@/components/shared/OrchestraCatalogCard';
import { Link, useNavigate } from 'react-router-dom';
import { Archive, ArrowRight, Copy, EllipsisVertical, Eye, FileText, Loader2, Pencil, RefreshCw, RotateCcw, ShieldCheck } from 'lucide-react';
import { moduleIcons } from '@/components/shared/module-icons';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { ConnectorType, DataClassification, KnowledgeBase } from '@/types';

const classificationColors: Record<DataClassification, string> = {
  'Público': 'bg-success/10 text-success-ink',
  'Interno': 'bg-info/10 text-info-ink',
  'Confidencial': 'bg-warning/10 text-warning-ink',
  'Restrito': 'bg-destructive/10 text-destructive-ink',
};

const connectorLabels: Record<ConnectorType, string> = {
  upload: 'Upload Manual',
  sharepoint: 'SharePoint',
  confluence: 'Confluence',
  google_drive: 'Google Drive',
  s3: 'Amazon S3',
  api: 'API REST',
};

const KnowledgeIcon = moduleIcons.knowledge;
const detailsRoute = (base: KnowledgeBase) => `/knowledge/${base.id}`;
const hasDocumentCount = (base: KnowledgeBase) => Number.isFinite(base.documentCount);

export interface KnowledgeCatalogActions {
  edit?: () => void;
  archive?: () => void;
  restore?: () => void;
  duplicate?: () => void;
  isRestoring: boolean;
  isDuplicating: boolean;
}

interface KnowledgeCatalogEntryProps {
  base: KnowledgeBase;
  actions: KnowledgeCatalogActions;
}

function KnowledgeClassification({ classification }: { classification: DataClassification }) {
  return (
    <span className={`knowledge-catalog__classification ${classificationColors[classification] ?? 'bg-muted text-muted-foreground'}`}>
      <ShieldCheck className="size-3.5" aria-hidden="true" />
      {classification}
    </span>
  );
}

// The base service maps its administrative `active` status to `completed`.
function KnowledgeStatus({ status }: { status: KnowledgeBase['status'] }) {
  if (status !== 'completed' && status !== 'active' && status !== 'archived') {
    return <StatusBadge status={status} />;
  }

  const archived = status === 'archived';
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${archived ? 'bg-muted text-muted-foreground' : 'bg-success/10 text-success-ink'}`}>
      <span className="size-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" />
      {archived ? 'Arquivada' : 'Ativa'}
    </span>
  );
}

function KnowledgeActionsMenu({ base, actions }: KnowledgeCatalogEntryProps) {
  const href = detailsRoute(base);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" type="button" className="knowledge-catalog__icon-button text-muted-foreground"
          aria-label={`Ações da base ${base.name}`} title="Ações da base">
          <EllipsisVertical aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem asChild>
          <Link to={href}><Eye className="mr-2 size-4" aria-hidden="true" />Visualizar documentos</Link>
        </DropdownMenuItem>
        {actions.edit && (
          <DropdownMenuItem onSelect={actions.edit}><Pencil className="mr-2 size-4" aria-hidden="true" />Editar</DropdownMenuItem>
        )}
        {actions.duplicate && (
          <DropdownMenuItem onSelect={actions.duplicate} disabled={actions.isDuplicating}>
            <Copy className="mr-2 size-4" aria-hidden="true" />Duplicar
          </DropdownMenuItem>
        )}
        <DropdownMenuItem asChild>
          <Link to={href}><RefreshCw className="mr-2 size-4" aria-hidden="true" />Gerenciar ingestão</Link>
        </DropdownMenuItem>
        {(actions.archive || actions.restore) && <DropdownMenuSeparator />}
        {actions.archive && (
          <DropdownMenuItem onSelect={actions.archive} className="text-destructive-ink focus:text-destructive-ink">
            <Archive className="mr-2 size-4" aria-hidden="true" />Arquivar
          </DropdownMenuItem>
        )}
        {actions.restore && (
          <DropdownMenuItem onSelect={actions.restore} disabled={actions.isRestoring}>
            <RotateCcw className="mr-2 size-4" aria-hidden="true" />Restaurar
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function KnowledgeCatalogCard({ base, actions }: KnowledgeCatalogEntryProps) {
  return (
    <OrchestraCatalogCard to={detailsRoute(base)} className="knowledge-catalog__card">
      <div className="knowledge-catalog__card-heading orchestra-catalog-card__header">
        <div className="knowledge-catalog__base-icon orchestra-catalog-card__icon" aria-hidden="true"><KnowledgeIcon /></div>
        <div className="orchestra-catalog-card__content">
          <h2 className="knowledge-catalog__base-name orchestra-catalog-card__title">
            <Link to={detailsRoute(base)} className="orchestra-card-title">{base.name}</Link>
          </h2>
          <p className="knowledge-catalog__description orchestra-catalog-card__description line-clamp-3">{base.description || 'Descrição não informada.'}</p>
          <div className="orchestra-catalog-card__badges"><KnowledgeClassification classification={base.classification} /></div>
        </div>
        <KnowledgeActionsMenu base={base} actions={actions} />
      </div>
      <footer className="knowledge-catalog__card-footer">
        {hasDocumentCount(base) && (
          <span className="knowledge-catalog__document-count">
            <FileText className="size-[1.125rem] shrink-0" aria-hidden="true" />
            {base.documentCount.toLocaleString('pt-BR')} {base.documentCount === 1 ? 'documento' : 'documentos'}
          </span>
        )}
        <KnowledgeStatus status={base.status} />
        {(actions.edit || actions.archive || actions.restore) && (
          <div className="knowledge-catalog__quick-actions">
            {actions.edit && (
              <Button type="button" variant="secondary" size="icon" className="knowledge-catalog__icon-button"
                aria-label={`Editar ${base.name}`} title="Editar" onClick={actions.edit}>
                <Pencil aria-hidden="true" />
              </Button>
            )}
            {actions.archive && (
              <Button type="button" variant="outline" size="icon" className="knowledge-catalog__icon-button knowledge-catalog__archive"
                aria-label={`Arquivar ${base.name}`} title="Arquivar" onClick={actions.archive}>
                <Archive aria-hidden="true" />
              </Button>
            )}
            {actions.restore && (
              <Button type="button" variant="outline" size="icon" className="knowledge-catalog__icon-button"
                aria-label={`Restaurar ${base.name}`} title="Restaurar" onClick={actions.restore} disabled={actions.isRestoring}>
                {actions.isRestoring ? <Loader2 className="animate-spin" aria-hidden="true" /> : <RotateCcw aria-hidden="true" />}
              </Button>
            )}
          </div>
        )}
      </footer>
      <Link to={detailsRoute(base)} aria-label={`Visualizar documentos de ${base.name}`} className="orchestra-catalog-card__action">
        <FileText aria-hidden="true" />Visualizar documentos<ArrowRight aria-hidden="true" />
      </Link>
    </OrchestraCatalogCard>
  );
}

export function KnowledgeCatalogTable({ bases, actionsFor }: {
  bases: KnowledgeBase[];
  actionsFor: (base: KnowledgeBase) => KnowledgeCatalogActions;
}) {
  const navigate = useNavigate();
  return (
    <div className="orchestra-card knowledge-catalog__table-region" tabIndex={0} role="region" aria-label="Tabela de bases de conhecimento">
      <table className="knowledge-catalog__table w-full text-sm">
        <TableHeader>
          <TableRow className="bg-muted/50">
            <TableHead scope="col">Nome</TableHead>
            <TableHead scope="col">Classificação</TableHead>
            <TableHead scope="col">Status</TableHead>
            <TableHead scope="col" className="text-center">Docs</TableHead>
            <TableHead scope="col" className="text-center">Chunks</TableHead>
            <TableHead scope="col">Tamanho</TableHead>
            <TableHead scope="col">Conector</TableHead>
            <TableHead scope="col">Responsável</TableHead>
            <TableHead scope="col">Atualização</TableHead>
            <TableHead scope="col"><span className="sr-only">Ações</span></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {bases.map((base) => (
            <TableRow key={base.id} className="cursor-pointer" onClick={(event) => {
              if (event.target instanceof Element && event.currentTarget.contains(event.target) && !event.target.closest('a, button')) {
                navigate(detailsRoute(base));
              }
            }}>
              <TableCell className="knowledge-catalog__table-name">
                <Link className="orchestra-card-title font-semibold" to={detailsRoute(base)}>{base.name}</Link>
                {base.description && <p className="mt-1 text-xs text-muted-foreground">{base.description}</p>}
              </TableCell>
              <TableCell><KnowledgeClassification classification={base.classification} /></TableCell>
              <TableCell><KnowledgeStatus status={base.status} /></TableCell>
              <TableCell className="text-center">{hasDocumentCount(base) ? base.documentCount.toLocaleString('pt-BR') : '—'}</TableCell>
              <TableCell className="text-center">{base.totalChunks.toLocaleString('pt-BR')}</TableCell>
              <TableCell>{base.size}</TableCell>
              <TableCell>{connectorLabels[base.connectorType]}</TableCell>
              <TableCell>{base.owner}</TableCell>
              <TableCell><span className="whitespace-nowrap">{base.lastUpdated}</span></TableCell>
              <TableCell><KnowledgeActionsMenu base={base} actions={actionsFor(base)} /></TableCell>
            </TableRow>
          ))}
        </TableBody>
      </table>
    </div>
  );
}
