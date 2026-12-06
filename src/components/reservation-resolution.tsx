import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRightLeft, AlertTriangle, Merge } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { conflictsFor, conflictPairs } from '@/lib/reservation-conflicts';
import { resolveReservation } from '@/lib/reservation-resolution.functions';
import { parseReservationAmount } from '@/lib/reservation-amount';
import { managementOptions, formatDate, money, type Reservation } from '@/lib/management';
import type { Tables } from '@/integrations/supabase/types';
type Room = Tables<'rooms'>;
export function RoomConflictAlerts({ rows, rooms, onOpen }: { rows: Reservation[]; rooms: Room[]; onOpen: (r: Reservation) => void }) {
  const pairs = conflictPairs(rows);
  if (!pairs.length) return null;
  return <section role="alert" className="space-y-3 border border-destructive rounded-md p-4"><h3 className="flex gap-2 font-semibold text-destructive"><AlertTriangle className="h-5 w-5 shrink-0" />Conflito de quarto (Overbooking)</h3>{pairs.map(({a,b}) => <div key={`${a.id}-${b.id}`} className="space-y-2 border-t pt-3 text-sm"><p className="font-medium">{rooms.find(r => r.id === a.room_id)?.name} · {a.guest_name} / {b.guest_name}</p><p>{formatDate(a.check_in)} – {formatDate(a.check_out)} / {formatDate(b.check_in)} – {formatDate(b.check_out)}</p><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => onOpen(a)}>Trocar quarto / Unificar reservas</Button><Button size="sm" variant="ghost" onClick={() => onOpen(b)}>Ver outro registro</Button></div></div>)}</section>;
}
export function ReservationResolution({ reservation: r, rows, rooms, onComplete }: { reservation: Reservation; rows: Reservation[]; rooms: Room[]; onComplete: () => void }) {
  const [mode, setMode] = useState<'move'|'merge'|null>(null), [room, setRoom] = useState(''), [duplicate, setDuplicate] = useState(''), [total, setTotal] = useState(''), [confirmed, setConfirmed] = useState(false), [busy, setBusy] = useState(false);
  const [oldRoomStatus, setOldRoomStatus] = useState<'limpeza'|'disponivel'>('limpeza');
  const save = useServerFn(resolveReservation), qc = useQueryClient();
  const conflicts = conflictsFor(r, rows), other = conflicts.find(x => x.id === duplicate);
  const active = ['pre_reserva','confirmada','hospedado'].includes(r.status);
  const begin = (next: 'move'|'merge') => { setMode(next); setRoom(''); setDuplicate(''); setTotal(String(r.total_amount)); setConfirmed(false); };
  const destinationProblems = (target: Room) => {
    if (target.id === r.room_id) return 'Quarto atual';
    if (conflictsFor({ ...r, room_id: target.id }, rows).length) return 'Ocupado no período';
    if (r.status === 'hospedado' && target.status !== 'disponivel') return 'Precisa estar livre e limpo';
    return null;
  };
  const submit = async () => {
    if (busy) return;
    const parsed = parseReservationAmount(total);
    if (mode === 'merge' && (!other || !confirmed || parsed === null)) return void toast.error('Selecione o duplicado, confira o valor e confirme que é a mesma estadia.');
    if (mode === 'move' && (!room || rooms.some(t => t.id === room && destinationProblems(t)))) return;
    setBusy(true);
    try {
      if (mode === 'move') await save({ data: { action: 'move', id: r.id, room, oldRoomStatus } });
      else if (other && parsed !== null) await save({ data: { action: 'merge', keep: r.id, duplicate: other.id, total: parsed } });
      await Promise.all([qc.invalidateQueries({ queryKey: managementOptions.queryKey }), qc.invalidateQueries({ queryKey: ['reservation-guests'] }), qc.invalidateQueries({ queryKey: ['clientes'] }), qc.invalidateQueries({ queryKey: ['operations'] })]);
      toast.success(mode === 'move' ? 'Quarto alterado. Dados e valores preservados.' : 'Reservas unificadas. Histórico preservado.'); setMode(null); onComplete();
    } catch(e) { toast.error(e instanceof Error ? e.message : 'Não foi possível concluir.', { duration: 12000 }); } finally { setBusy(false); }
  };
  return <>
    {conflicts.length > 0 && <div role="alert" className="rounded-md border border-destructive p-3 text-sm"><p className="font-semibold text-destructive">Conflito de quarto (Overbooking)</p>{conflicts.map(c => <p key={c.id}>{c.guest_name} · {formatDate(c.check_in)} – {formatDate(c.check_out)}</p>)}</div>}
    <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={!active} onClick={() => begin('move')}><ArrowRightLeft className="h-4 w-4" />Trocar quarto</Button>{conflicts.length > 0 && <Button variant="outline" disabled={!active} onClick={() => begin('merge')}><Merge className="h-4 w-4" />Unificar reservas</Button>}</div>
    <Dialog open={mode !== null} onOpenChange={open => { if (!open && !busy) setMode(null); }}><DialogContent className="max-h-[85vh] overflow-y-auto"><DialogHeader><DialogTitle>{mode === 'move' ? 'Trocar quarto' : 'Unificar reservas'}</DialogTitle><DialogDescription>{r.guest_name} · {formatDate(r.check_in)} – {formatDate(r.check_out)}</DialogDescription></DialogHeader>
      {mode === 'move' ? <div className="space-y-4"><Label htmlFor="move-room">Novo quarto</Label><Select value={room} onValueChange={setRoom}><SelectTrigger id="move-room"><SelectValue placeholder="Escolha o quarto" /></SelectTrigger><SelectContent>{rooms.map(t => <SelectItem key={t.id} value={t.id} disabled={Boolean(destinationProblems(t))}>{t.name} · {destinationProblems(t) ?? 'Livre nas datas'}</SelectItem>)}</SelectContent></Select>
        <p className="text-sm text-muted-foreground">Datas, hóspede, valores, pagamentos e FNRH serão mantidos. A troca não altera a acomodação no Airbnb/Booking; confira também no canal.</p>
        {r.status === 'hospedado' && <div className="space-y-2"><Label>Quarto anterior após a saída</Label><Select value={oldRoomStatus} onValueChange={v => setOldRoomStatus(v === 'disponivel' ? 'disponivel' : 'limpeza')}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="limpeza">Precisa de limpeza</SelectItem><SelectItem value="disponivel">Livre e limpo</SelectItem></SelectContent></Select></div>}
      </div> : <div className="space-y-4"><p className="text-sm">Reserva principal: <strong>{r.guest_name}</strong>. As datas desta reserva serão mantidas. Se um registro já fez check-in ou tem comandas, abra-o como principal.</p><Label htmlFor="merge-duplicate">Registro duplicado</Label><Select value={duplicate} onValueChange={id => { setDuplicate(id); const d = conflicts.find(c => c.id === id); setTotal(String(Number(r.total_amount) || Number(d?.total_amount) || 0)); setConfirmed(false); }}><SelectTrigger id="merge-duplicate"><SelectValue placeholder="Escolha o registro da mesma estadia" /></SelectTrigger><SelectContent>{conflicts.map(c => <SelectItem key={c.id} value={c.id}>{c.guest_name} · {c.source || 'Direta'} · {formatDate(c.check_in)} – {formatDate(c.check_out)}</SelectItem>)}</SelectContent></Select>
      {other && <><p className="text-sm">Total principal: {money.format(Number(r.total_amount))} · Duplicado: {money.format(Number(other.total_amount))}<br />Recebimentos preservados: {money.format(Number(r.paid_amount) + Number(other.paid_amount))}</p><Label htmlFor="merge-total">Valor líquido da única estadia (R$)</Label><Input id="merge-total" inputMode="decimal" value={total} onChange={e => setTotal(e.target.value)} /><p className="text-sm text-muted-foreground">Os totais não são somados automaticamente. Pagamentos já recebidos são preservados; se houver recebimento duplicado, corrija no Caixa antes. O registro retirado fica cancelado no histórico, sem duplicar ocupação ou receita.</p><label className="flex items-start gap-2 text-sm"><Checkbox checked={confirmed} onCheckedChange={v => setConfirmed(v === true)} />Confirmei que os dois registros representam a mesma estadia e revisei o valor.</label></>}
      </div>}
      <div className="flex flex-wrap gap-2"><Button disabled={busy || (mode === 'move' ? !room : !other || !confirmed)} onClick={() => void submit()}>{busy ? 'Salvando…' : mode === 'move' ? 'Confirmar troca' : 'Confirmar unificação'}</Button><Button variant="outline" disabled={busy} onClick={() => setMode(null)}>Cancelar</Button></div>
    </DialogContent></Dialog>
  </>;
}
