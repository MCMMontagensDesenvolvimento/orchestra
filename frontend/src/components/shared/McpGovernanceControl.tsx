import { useRef, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { env } from '@/lib/env';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { OrchestraDialog, OrchestraDialogHeader, OrchestraDialogBody, OrchestraDialogFooter } from '@/components/shared/OrchestraDialog';
import { governanceError, mcpGovernanceService, type GovernanceAssessment, type GovernanceTarget } from '@/services/mcp-governance.service';

type Props = { target: GovernanceTarget; id: string; label: string; canWrite: boolean; onChanged: () => void };
export function McpGovernanceControl({ target, id, label, canWrite, onChanged }: Props) {
  const [open, setOpen] = useState(false);
  const [assessment, setAssessment] = useState<GovernanceAssessment | null>(null);
  const [reason, setReason] = useState('');
  const [operation, setOperation] = useState<'grant' | 'revoke'>('grant');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const lock = useRef(false);
  const title = target === 'server' ? 'Classificação do servidor' : 'Elegibilidade da ferramenta';
  if (env.useMocks) return null;
  const run = async (action: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(''); setNotice('');
    try { await action(); } catch (e) { setAssessment(null); setConfirmed(false); setError(governanceError(e)); }
    finally { lock.current = false; setBusy(false); }
  };
  const assess = () => void run(async () => { setAssessment(null); setConfirmed(false); setAssessment(await mcpGovernanceService.assess(target, id)); });
  const change = () => void run(async () => {
    if (!canWrite || !confirmed || reason.trim().length < 8) return;
    if (operation === 'grant' && assessment?.status === 'candidate') await mcpGovernanceService.grant(target, id, assessment, reason);
    else if (operation === 'revoke') await mcpGovernanceService.revoke(target, id, reason);
    else return;
    setAssessment(null); setReason(''); setConfirmed(false);
    setNotice('Decisão registrada. As aprovações individuais continuam obrigatórias.');
    onChanged();
  });
  return <Dialog open={open} onOpenChange={value => { if (!lock.current) { setOpen(value); if (!value) { setAssessment(null); setConfirmed(false); setReason(''); setError(''); setNotice(''); setOperation('grant'); } } }}>
    <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}><ShieldCheck className="mr-1 size-4" />Governança {target === 'server' ? 'do servidor' : 'da ferramenta'}</Button>
    <OrchestraDialog dialogSize="md">
      <OrchestraDialogHeader title={title} description={`${label} — operação administrativa READ-ONLY; não concede execução individual.`} icon={<ShieldCheck className="size-5" />} />
      <OrchestraDialogBody className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant={operation === 'grant' ? 'default' : 'outline'} disabled={busy} onClick={() => { setOperation('grant'); setConfirmed(false); }}>Avaliar e conceder</Button>
          {canWrite && <Button type="button" variant={operation === 'revoke' ? 'destructive' : 'outline'} disabled={busy} onClick={() => { setOperation('revoke'); setConfirmed(false); setAssessment(null); }}>Revogar</Button>}
        </div>
        {operation === 'grant' && <>
          <Button type="button" variant="outline" disabled={busy} onClick={assess}>Avaliar pré-condições</Button>
          {assessment && <div role="status" className="rounded-md border p-3 text-sm">
            <p className="font-medium">{assessment.status === 'candidate' ? 'Candidato à decisão administrativa' : 'Avaliação bloqueada'}</p>
            <p className="text-xs text-muted-foreground">Avaliação estrutural; não realiza chamada MCP nem concede autorização de execução.</p>
            {[...(assessment.reasons ?? []), ...(assessment.serverReasons ?? [])].map((reason, i) => <p key={`${reason}-${i}`} className="break-words text-xs">{reason}</p>)}
          </div>}
        </>}
        {operation === 'revoke' && <p className="text-sm text-muted-foreground">A revogação fecha a política e invalida autorizações pendentes, aprovadas e claimed no escopo. Chamadas já despachadas não podem ser desfeitas.</p>}
        {canWrite && <>
          <label className="block space-y-1 text-sm"><span>Justificativa administrativa (8–500 caracteres)</span><Textarea value={reason} disabled={busy} maxLength={500} onChange={e => { setReason(e.target.value); setConfirmed(false); }} /></label>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} disabled={busy} onChange={e => setConfirmed(e.target.checked)} /><span>Confirmo a decisão de {operation === 'revoke' ? 'revogação' : 'concessão governada'} para este recurso.</span></label>
        </>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {notice && <p role="status" className="text-sm">{notice}</p>}
      </OrchestraDialogBody>
      <OrchestraDialogFooter>
        <Button type="button" variant="outline" disabled={busy} onClick={() => { setOpen(false); setConfirmed(false); setAssessment(null); setReason(''); setNotice(''); setError(''); }}>Fechar</Button>
        {canWrite && <Button type="button" variant={operation === 'revoke' ? 'destructive' : 'default'} disabled={busy || !confirmed || reason.trim().length < 8 || (operation === 'grant' && assessment?.status !== 'candidate')} onClick={change}>{busy ? 'Processando...' : operation === 'revoke' ? 'Confirmar revogação' : 'Confirmar concessão'}</Button>}
      </OrchestraDialogFooter>
    </OrchestraDialog>
  </Dialog>;
}
