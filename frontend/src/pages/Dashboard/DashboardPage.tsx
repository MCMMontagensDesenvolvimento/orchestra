import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ClipboardList,
  Coins,
  HardHat,
  Layers,
  MessageSquare,
  Search,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react';
import heroArtwork from '@/assets/brand/orchestra-ai-hero.svg';
import { AppShell } from '@/components/shared/AppShell';
import { OrchestraPageBanner } from '@/components/shared/OrchestraPageBanner';
import { moduleIcons } from '@/components/shared/module-icons';
import { EmptyState } from '@/components/shared/EmptyState';
import { QueryState, ListLoading } from '@/components/shared/QueryState';
import { Button } from '@/components/ui/button';
import { useAssistants } from '@/hooks/queries/useAssistants';
import { useCurrentSession } from '@/hooks/queries/useAuth';
import { useRecentHomeConversations } from '@/hooks/queries/useRecentHomeConversations';
import type { Assistant } from '@/types';
import './dashboard.css';

function searchable(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
}

function AssistantIcon({ assistant }: { assistant: Assistant }) {
  const context = searchable(`${assistant.area} ${assistant.name}`);
  const Icon = /sst|seguranca|epis?\b|saude/.test(context)
    ? HardHat
    : /projeto|planejamento/.test(context)
      ? ClipboardList
      : /custo|financeir|orcamento|rateio/.test(context)
        ? Coins
        : /\brag\b|recuperacao/.test(context)
          ? ShieldCheck
          : Layers;
  return <Icon className="size-7 xl:size-8" aria-hidden="true" />;
}

function formatConversationDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const calendarDate = (day: Date) => `${day.getFullYear()}-${day.getMonth()}-${day.getDate()}`;
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const time = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' }).format(date);
  if (calendarDate(date) === calendarDate(now)) return `Hoje, ${time}`;
  if (calendarDate(date) === calendarDate(yesterday)) return `Ontem, ${time}`;
  const day = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' }).format(date);
  return `${day}, ${time}`;
}

interface HomeSectionHeadingProps {
  id: string;
  title: string;
  description: string;
  icon: LucideIcon;
  children?: ReactNode;
}

function HomeSectionHeading({ id, title, description, icon: Icon, children }: HomeSectionHeadingProps) {
  return (
    <div className="orchestra-home__section-heading flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="flex min-w-0 items-start gap-3.5">
        <Icon className="mt-1 size-7 shrink-0 text-primary-ink sm:size-8" aria-hidden="true" />
        <div>
          <h2 id={id} className="text-xl leading-tight sm:text-[1.4375rem]">{title}</h2>
          <p className="mt-1 text-sm leading-snug text-muted-foreground sm:text-base">{description}</p>
        </div>
      </div>
      {children}
    </div>
  );
}

function AssistantCard({ assistant }: { assistant: Assistant }) {
  const description = assistant.description || 'Sem descrição cadastrada.';

  return (
    <article className="orchestra-card flex min-w-0 flex-col gap-4 p-4 transition-shadow hover:shadow-md">
      <div className="flex min-w-0 flex-1 items-start gap-3.5">
        <div className="grid size-12 shrink-0 place-items-center rounded-panel bg-primary-soft text-primary-ink xl:size-16">
          <AssistantIcon assistant={assistant} />
        </div>
        <div className="min-w-0 pt-1">
          <h3 className="line-clamp-2 break-words text-base leading-snug 2xl:line-clamp-1" title={assistant.name}>{assistant.name}</h3>
          <p className="mt-1 line-clamp-2 break-words text-sm leading-relaxed text-muted-foreground" title={description}>
            {description}
          </p>
        </div>
      </div>
      <Link
        to={`/chat/${assistant.id}`}
        aria-label={`Iniciar conversa com ${assistant.name}`}
        className="relative flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary-soft px-9 py-2 text-center text-sm font-semibold text-primary-ink transition-colors hover:bg-primary/15 active:bg-primary/20"
      >
        <MessageSquare className="size-4 shrink-0" aria-hidden="true" />
        Iniciar conversa
        <ArrowRight className="absolute right-3.5 size-4" aria-hidden="true" />
      </Link>
    </article>
  );
}

export default function DashboardPage() {
  const assistantsQuery = useAssistants();
  const sessionQuery = useCurrentSession();
  const [search, setSearch] = useState('');
  const session = sessionQuery.data;
  const permissions = session?.permissions ?? [];
  const canViewCatalog = permissions.includes('assistants.read');
  const canStartChat = canViewCatalog && permissions.includes('agent_runs.create');
  const canViewChat = canViewCatalog && (canStartChat || permissions.includes('agent_runs.read'));
  const workspaceIds = session?.workspaces.map((workspace) => workspace.id) ?? [];
  const allowedWorkspaces = new Set(workspaceIds);

  const publishedAssistants = (assistantsQuery.data ?? []).filter((assistant) =>
    assistant.status === 'published'
    && assistant.activePublication?.status === 'active'
    && (!assistant.workspaceId || allowedWorkspaces.has(assistant.workspaceId)),
  );
  const availableAssistants = canStartChat
    ? publishedAssistants.filter((assistant) => assistant.executionPolicy?.isExecutionEnabled !== false)
    : [];
  const query = searchable(search.trim());
  const visibleAssistants = availableAssistants.filter((assistant) =>
    searchable(`${assistant.name} ${assistant.description}`).includes(query),
  );
  const recent = useRecentHomeConversations(
    canViewChat ? publishedAssistants : [],
    session?.user.id,
    workspaceIds,
    canViewChat && !assistantsQuery.isError,
  );

  return (
    <AppShell>
      <div className="orchestra-front-page orchestra-home w-full pb-4">
        <OrchestraPageBanner
          variant="institutional"
          eyebrow="Boas-vindas ao Orchestra IA"
          title="Transforme tarefas do seu dia a dia com o apoio da inteligência artificial."
          subtitle="Converse com assistentes especializados, consulte conhecimentos da empresa e ganhe mais produtividade, segurança e agilidade."
          decoration={<img src={heroArtwork} className="orchestra-banner-artwork" alt="" width={336} height={292} />}
        />

        <div className="orchestra-home__sections">
          <section aria-labelledby="home-assistants-heading" className="space-y-4">
            <HomeSectionHeading
              id="home-assistants-heading"
              title="Assistentes em destaque"
              description="Comece por um dos assistentes disponíveis para você."
              icon={moduleIcons.assistants}
            >
              <div className="orchestra-home__assistant-tools flex min-w-0 flex-wrap items-center gap-3">
                <label className="orchestra-search-field flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-lg border border-input bg-card px-3 shadow-sm">
                  <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="sr-only">Buscar assistentes na Home</span>
                  <input
                    type="search"
                    placeholder="Buscar assistentes"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    className="w-full min-w-0 bg-transparent py-2 text-sm outline-none placeholder:text-muted-foreground"
                  />
                </label>
                {canViewCatalog && (
                  <Link to="/assistants" className="orchestra-home__action">
                    Ver todos os assistentes <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                  </Link>
                )}
              </div>
            </HomeSectionHeading>

            <QueryState
              query={assistantsQuery}
              loading={<ListLoading rows={3} />}
              errorTitle="Não foi possível carregar os assistentes"
              errorDescription="Verifique sua conexão e tente novamente."
            >
              {availableAssistants.length === 0 ? (
                <div className="orchestra-card orchestra-home__empty">
                  <EmptyState
                    compact
                    role="status"
                    icon={<moduleIcons.assistants className="size-6" />}
                    title="Nenhum assistente disponível no momento"
                    description="Os assistentes publicados e autorizados aparecerão aqui quando estiverem disponíveis para conversar."
                  />
                </div>
              ) : visibleAssistants.length === 0 ? (
                <div className="orchestra-card orchestra-home__empty">
                  <EmptyState
                    compact
                    role="status"
                    icon={<Search className="size-6" />}
                    title="Nenhum assistente encontrado para essa busca"
                    description="Experimente outro nome ou descrição."
                    action={<Button variant="outline" size="sm" onClick={() => setSearch('')}>Limpar busca</Button>}
                  />
                </div>
              ) : (
                <div className="orchestra-home__assistant-grid">
                  {visibleAssistants.map((assistant) => <AssistantCard key={assistant.id} assistant={assistant} />)}
                </div>
              )}
            </QueryState>
          </section>

          <section aria-labelledby="home-conversations-heading" className="space-y-4">
            <HomeSectionHeading
              id="home-conversations-heading"
              title="Minhas conversas recentes"
              description="Retome suas últimas interações."
              icon={moduleIcons.chat}
            >
              {canViewChat && (
                <Link to="/chat" className="orchestra-home__action">
                  Ver todas as conversas <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                </Link>
              )}
            </HomeSectionHeading>

            {!canViewChat ? (
              <div className="orchestra-card px-5 py-6 text-sm text-muted-foreground" role="status">
                O histórico de conversas não está disponível para este perfil.
              </div>
            ) : recent.isLoading ? (
              <ListLoading rows={3} />
            ) : recent.isError && recent.items.length === 0 ? (
              <div className="orchestra-card flex flex-wrap items-center justify-between gap-3 px-5 py-6" role="status">
                <p className="text-sm text-muted-foreground">Não foi possível carregar suas conversas recentes.</p>
                <Button variant="outline" size="sm" onClick={recent.refresh}>Tentar novamente</Button>
              </div>
            ) : recent.items.length === 0 ? (
              <div className="orchestra-card flex flex-wrap items-center justify-between gap-3 px-5 py-4" role="status">
                <p className="text-sm text-muted-foreground">Nenhuma conversa recente para exibir.</p>
                <Link to="/chat" className="orchestra-home__action">
                  Escolher um assistente <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                </Link>
              </div>
            ) : (
              <ul className="orchestra-card overflow-hidden divide-y divide-border/70">
                {recent.items.map((item) => (
                  <li key={item.id}>
                    <Link
                      to={`/chat/${item.assistantId}?conversationId=${encodeURIComponent(item.id)}`}
                      className="group flex min-w-0 items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/50 focus-visible:ring-inset sm:gap-5 sm:px-5"
                    >
                      <span className="grid size-10 shrink-0 place-items-center rounded-xl border bg-card sm:size-11">
                        <MessageSquare className="size-5" aria-hidden="true" />
                      </span>
                      <div className="orchestra-home__conversation-details min-w-0 flex-1">
                        <div className="min-w-0">
                          <p className="orchestra-history-title truncate text-sm text-foreground sm:text-base" title={item.title || 'Conversa sem título'}>
                            <span className="sr-only">Retomar conversa: </span>
                            {item.title || 'Conversa sem título'}
                          </p>
                          <p className="mt-0.5 truncate text-sm text-muted-foreground" title={item.assistantName}>{item.assistantName}</p>
                        </div>
                        <time dateTime={item.updatedAt} className="text-xs text-muted-foreground sm:text-sm">
                          {formatConversationDate(item.updatedAt)}
                        </time>
                      </div>
                      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-soft text-primary-ink transition-colors group-hover:bg-primary/15">
                        <ArrowRight className="size-4" aria-hidden="true" />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {recent.isPartialError && (
              <p role="status" className="text-xs text-muted-foreground">
                Algumas conversas não puderam ser consultadas agora.
                <button type="button" className="ml-1 font-semibold text-primary-ink hover:underline" onClick={recent.refresh}>
                  Tentar novamente
                </button>
              </p>
            )}
          </section>
        </div>
      </div>
    </AppShell>
  );
}
