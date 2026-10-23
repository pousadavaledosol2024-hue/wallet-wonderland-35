import { useEffect, useState } from "react";
import { Ban } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CrudActions } from "@/components/crud-actions";
import { blockReasons, manualBlockSchema, type BlockReason } from "@/lib/manual-blocks";
import { removeManualBlock, saveManualBlock } from "@/lib/manual-blocks.functions";
import { dateISO, formatDate, todayISO, type Reservation } from "@/lib/management";

type Room = { id: string; name: string };
const nextDay = (date: string) => { const d = new Date(`${date}T12:00:00`); d.setDate(d.getDate() + 1); return dateISO(d); };
const empty = (room = "") => ({ room_id: room, check_in: todayISO(), check_out: nextDay(todayISO()), reason: "uso_proprio" as BlockReason, notes: "" });

/** Form to create, edit or release a manual unavailability. */
export function ManualBlockForm({ rooms, block, open, onOpenChange }: { rooms: Room[]; block?: Reservation | null; open: boolean; onOpenChange: (open: boolean) => void }) {
  const save = useServerFn(saveManualBlock), remove = useServerFn(removeManualBlock); const qc = useQueryClient();
  const [form, setForm] = useState(empty(rooms[0]?.id));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setErrors({});
    setForm(block ? { room_id: block.room_id, check_in: block.check_in, check_out: block.check_out, reason: (block.block_reason ?? "outros") as BlockReason, notes: block.notes ?? "" } : empty(rooms[0]?.id));
  }, [open, block, rooms]);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = manualBlockSchema.safeParse({ ...form, ...(block ? { id: block.id } : {}) });
    if (!parsed.success) return setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0] ?? "form"), i.message])));
    setErrors({}); setBusy(true);
    try { await save({ data: parsed.data }); await qc.invalidateQueries({ queryKey: ["management"] }); toast.success(block ? "Bloqueio atualizado" : "Datas bloqueadas"); onOpenChange(false); }
    catch (err) { toast.error(err instanceof Error ? err.message : "Não foi possível salvar o bloqueio."); }
    finally { setBusy(false); }
  }
  const field = (key: string) => errors[key] && <p className="text-xs text-destructive">{errors[key]}</p>;
  return <Dialog open={open} onOpenChange={(v) => { if (!busy) onOpenChange(v); }}>
    <DialogContent className="max-h-[90vh] overflow-auto">
      <DialogHeader><DialogTitle>{block ? "Bloqueio manual" : "Inserir indisponibilidade manual"}</DialogTitle><DialogDescription>As datas ficam ocupadas no calendário, no site e nos links iCal. A data final é o dia da saída e fica livre.</DialogDescription></DialogHeader>
      {block && <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/40 p-3 text-sm"><span>{formatDate(block.check_in)} a {formatDate(block.check_out)}</span><CrudActions name="bloqueio" disabled={busy} deleteLabel="Remover" description="Remover este bloqueio e liberar as datas? Ele continuará no histórico como cancelado." onEdit={() => document.getElementById("block-room")?.focus()} onDelete={async () => { try { await remove({ data: { id: block.id } }); await qc.invalidateQueries({ queryKey: ["management"] }); toast.success("Bloqueio removido"); onOpenChange(false); } catch (err) { toast.error(err instanceof Error ? err.message : "Não foi possível remover."); throw err; } }} /></div>}
      <form className="space-y-4" onSubmit={submit} noValidate>
        <div className="space-y-1"><Label htmlFor="block-room">Acomodação / Quarto</Label><select id="block-room" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={form.room_id} onChange={(e) => setForm({ ...form, room_id: e.target.value })}><option value="">Selecione</option>{rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>{field("room_id")}</div>
        <div className="grid grid-cols-2 gap-3"><div className="space-y-1"><Label htmlFor="block-start">Data inicial (check-in)</Label><Input id="block-start" type="date" value={form.check_in} onChange={(e) => setForm({ ...form, check_in: e.target.value, check_out: e.target.value && form.check_out <= e.target.value ? nextDay(e.target.value) : form.check_out })} />{field("check_in")}</div><div className="space-y-1"><Label htmlFor="block-end">Data final (check-out)</Label><Input id="block-end" type="date" min={form.check_in ? nextDay(form.check_in) : undefined} value={form.check_out} onChange={(e) => setForm({ ...form, check_out: e.target.value })} />{field("check_out")}</div></div>
        <div className="space-y-1"><Label htmlFor="block-reason">Motivo da indisponibilidade</Label><select id="block-reason" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value as BlockReason })}>{Object.entries(blockReasons).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>{field("reason")}</div>
        <div className="space-y-1"><Label htmlFor="block-notes">Observação {form.reason === "outros" ? "(obrigatória)" : "(opcional)"}</Label><Textarea id="block-notes" maxLength={500} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />{field("notes")}</div>
        <Button type="submit" disabled={busy}>{busy ? "Salvando…" : block ? "Salvar alterações" : "Bloquear datas"}</Button>
      </form>
    </DialogContent>
  </Dialog>;
}

/** Visible entry point used in Calendário and Hospedagem. */
export function ManualBlockButton({ rooms }: { rooms: Room[] }) {
  const [open, setOpen] = useState(false);
  return <><Button variant="outline" onClick={() => setOpen(true)} disabled={!rooms.length}><Ban className="h-4 w-4" /> Bloquear quarto / Indisponibilidade</Button><ManualBlockForm rooms={rooms} open={open} onOpenChange={setOpen} /></>;
}
