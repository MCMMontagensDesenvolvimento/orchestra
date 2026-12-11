import { useRef, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { env } from '@/lib/env';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { OrchestraDialog, OrchestraDialogHeader, OrchestraDialogBody, OrchestraDialogFooter } from '@/components/shared/OrchestraDialog';
import { mcpService } from '@/services/mcp.service';
import { canRequestForBinding, canUseExecutionApproval, governanceError, mcpGovernanceService, type ApprovalDecision, type ExecutionApproval } from '@/services/mcp-governance.service';
import type { McpBinding } from '@/types';

type Props = { assistantId: string; versionId: string; userId: string; permissions: readonly string[]; onSelect?: (approval: ExecutionApproval) => void };
const labels = { pending: 'Pendente', approved: 'Aprovada', claimed: 'Reservada', consumed: 'Consumida', rejected: 'Rejeitada', cancelled: 'Cancelada', expired: 'Expirada' };
const prefix = 'mcp.execution_approvals.';
export function McpExecutionApprovalsControl(props: Props) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<ExecutionApproval[]>([]);
  const [bindings, setBindings] = useState<McpBinding[]>([]);
  const [toolId, setToolId] = useState('');
  const [reason, setReason] = useState('');
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [pending, setPending] = useState<{ id: string; decision: ApprovalDecision } | null>(null);
  const lock = useRef(false);
  const can = (action: string) => props.permissions.includes(prefix + action);
  const canRequest = can('request') && props.permissions.includes('mcp.read') && Boolean(props.versionId);
  if (env.useMocks || !can('read')) return null;
  const load = async (next = page) => {
    const result = await mcpGovernanceService.approvals(props.assistantId, next);
    setRows(result.data); setPage(result.pagination.page); setPages(Math.max(1, result.pagination.totalPages));
    if (canRequest) setBindings((await mcpService.bindings(props.assistantId)).filter(canRequestForBinding));
  };
  const run = async (action: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError('');
    try { await action(); } catch (e) { setError(governanceError(e)); setRows([]); setBindings([]); }
    finally { lock.current = false; setBusy(false); }
  };
  const openDialog = () => { setOpen(true); setRows([]); setBindings([]); setToolId(''); setPending(null); setReason(''); void run(() => load(1)); };
  const requestGrant = () => void run(async () => {
    if (!canRequest || !bindings.some(b => b.mcpToolId === toolId)) return;
    await mcpGovernanceService.request(props.assistantId, toolId); setToolId(''); await load(1);
  });
  const decide = () => void run(async () => {
    if (!pending || !can(pending.decision)) return;
    await mcpGovernanceService.decide(props.assistantId, pending.id, pending.decision, reason);
    setPending(null); setReason(''); await load();
  });
  return <Dialog open={open} onOpenChange={value => { if (!lock.current) setOpen(value); }}>
    <Button type="button" size="sm" variant="outline" onClick={openDialog}><ShieldCheck className="mr-1 size-4" />Autorizações MCP</Button>
    <OrchestraDialog dialogSize="lg">
      <OrchestraDialogHeader title="Autorizações MCP individuais" description="Uma ferramenta, uma execução, validade de 10 minutos após aprovação. Nenhuma autorização permanente." icon={<ShieldCheck className="size-5" />} />
      <OrchestraDialogBody className="space-y-4">
        {canRequest && <div className="space-y-2 rounded-md border p-3">
          <label className="block space-y-1 text-sm"><span>Solicitar autorização para ferramenta elegível</span><select aria-label="Ferramenta MCP" className="w-full rounded-md border bg-background p-2 text-sm" value={toolId} disabled={busy} onChange={e => setToolId(e.target.value)}><option value="">Selecione a ferramenta</option>{bindings.map(b => <option key={b.id} value={b.mcpToolId ?? ''}>{b.tool?.name}</option>)}</select></label>
          {bindings.length === 0 && <p className="text-xs text-muted-foreground">Nenhum vínculo individual elegível encontrado.</p>}
          <Button type="button" size="sm" disabled={busy || !toolId} onClick={requestGrant}>Solicitar autorização</Button>
        </div>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {busy && <p role="status" className="text-sm text-muted-foreground">Carregando autorizações...</p>}
        {!busy && rows.length === 0 && !error && <p className="text-sm text-muted-foreground">Nenhuma autorização nesta página.</p>}
        {rows.map(row => <div key={row.id} className="space-y-2 rounded-md border p-3 text-sm">
          <div className="flex flex-wrap justify-between gap-2"><strong>{row.tool?.name ?? 'Ferramenta MCP'}</strong><span>{labels[row.status] ?? row.status}</span></div>
          <p className="text-xs text-muted-foreground">Solicitante: {row.requestedBy?.name ?? 'Não informado'}{row.expiresAt ? ` · Validade: ${new Date(row.expiresAt).toLocaleString('pt-BR')}` : ''}</p>
          <div className="flex flex-wrap gap-2">
            {row.status === 'pending' && can('approve') && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => { setPending({ id: row.id, decision: 'approve' }); setReason(''); }}>Aprovar</Button>}
            {row.status === 'pending' && can('reject') && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => { setPending({ id: row.id, decision: 'reject' }); setReason(''); }}>Rejeitar</Button>}
            {(row.status === 'pending' || row.status === 'approved') && can('cancel') && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => { setPending({ id: row.id, decision: 'cancel' }); setReason(''); }}>Cancelar autorização</Button>}
            {props.onSelect && canUseExecutionApproval(row, props.assistantId, props.versionId, props.userId) && <Button type="button" size="sm" disabled={busy} onClick={() => { if (canUseExecutionApproval(row, props.assistantId, props.versionId, props.userId)) { props.onSelect?.(row); setOpen(false); } }}>Usar na próxima mensagem</Button>}
          </div>
          {pending?.id === row.id && <div className="space-y-2 border-t pt-2"><p>Confirmar {pending.decision === 'approve' ? 'aprovação' : pending.decision === 'reject' ? 'rejeição' : 'cancelamento'}?</p><Textarea aria-label="Justificativa da decisão (opcional)" value={reason} maxLength={1000} disabled={busy} onChange={e => setReason(e.target.value)} /><div className="flex gap-2"><Button type="button" size="sm" disabled={busy || reason.trim().length === 1} onClick={decide}>Confirmar decisão</Button><Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setPending(null)}>Voltar</Button></div></div>}
        </div>)}
        <div className="flex items-center justify-between gap-2"><Button type="button" size="sm" variant="outline" disabled={busy || page <= 1} onClick={() => void run(() => load(page - 1))}>Anterior</Button><span className="text-xs">{page} / {pages}</span><Button type="button" size="sm" variant="outline" disabled={busy || page >= pages} onClick={() => void run(() => load(page + 1))}>Próxima</Button></div>
      </OrchestraDialogBody>
      <OrchestraDialogFooter><Button type="button" variant="outline" disabled={busy} onClick={() => void run(() => load())}>Atualizar</Button><Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)}>Fechar</Button></OrchestraDialogFooter>
    </OrchestraDialog>
  </Dialog>;
}
