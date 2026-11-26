import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CrudActions } from "@/components/crud-actions";
import { dismissChannelBlocks } from "@/lib/ical.functions";
import { formatDate, origin, type Reservation } from "@/lib/management";

/** Read-only view of a block imported from a channel calendar; only a manager can release it. */
export function ChannelBlockDialog({ block, roomName, admin, onClose }: { block: Reservation; roomName?: string | undefined; admin: boolean; onClose: () => void }) {
  const dismiss = useServerFn(dismissChannelBlocks); const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  return <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
    <DialogContent className="max-h-[85vh] overflow-auto">
      <DialogHeader><DialogTitle>Bloqueio de calendário do canal</DialogTitle><DialogDescription>{roomName ?? "Quarto"} · {formatDate(block.check_in)} → {formatDate(block.check_out)}</DialogDescription></DialogHeader>
      <div className="flex flex-wrap gap-2"><Badge variant="outline">{origin(block)}</Badge><Badge variant="secondary">Sem hóspede vinculado</Badge></div>
      <p className="text-sm text-muted-foreground">O canal marcou estas datas como indisponíveis. Elas ficam ocupadas no mapa e no site, mas não contam como reserva, chegada, café da manhã ou receita.</p>
      {block.notes && <p className="break-words text-sm">Texto do canal: {block.notes}</p>}
      <div className="flex flex-wrap items-center gap-2 border-t pt-4">
        {admin && <CrudActions name="bloqueio do canal" disabled={busy} deleteLabel="Remover" description="Libera estas datas no painel e no site. Se o canal continuar enviando as mesmas datas, o bloqueio não será reimportado; se for uma reserva real, confirme antes no canal." onDelete={async () => { setBusy(true); try { await dismiss({ data: { ids: [block.id] } }); await qc.invalidateQueries({ queryKey: ["management"] }); toast.success("Bloqueio removido"); onClose(); } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível remover."); throw e; } finally { setBusy(false); } }} />}
        <Button variant="outline" size="sm" asChild><Link to="/ical">Canais / iCal</Link></Button>
      </div>
    </DialogContent>
  </Dialog>;
}
