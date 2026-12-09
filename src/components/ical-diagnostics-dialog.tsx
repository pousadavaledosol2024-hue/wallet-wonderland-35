import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Activity, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { getIcalDiagnostics, syncFeedNow } from "@/lib/ical.functions";
import { plural } from "@/lib/management";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const br = (d: string | null | undefined) => (d ? d.split("-").reverse().join("/") : "—");
const when = (t: string | null | undefined) => (t ? new Date(t).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—");
const nights = (a: string | null, b: string | null) => (a && b ? Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000) : 0);
type Stored = { status: string; dismissed: boolean; updated_at: string };
function storedLabel(r: Stored) {
  if (r.status === "cancelada") return r.dismissed ? "Removido pelo gestor (limpeza de bloqueios)" : `Liberado: não veio mais no feed (${when(r.updated_at)})`;
  return ({ bloqueio: "Bloqueio ativo no painel", confirmada: "Reserva ativa no painel", pre_reserva: "Pré-reserva ativa no painel", hospedado: "Hospedado", finalizada: "Finalizada" } as Record<string, string>)[r.status] ?? r.status;
}

/** Admin-only read-only diagnostics of the channel calendars per room, with the existing per-feed sync. */
export function IcalDiagnosticsButton({ rooms }: { rooms: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState("2026-12-01"), [to, setTo] = useState("2027-02-01");
  const [syncing, setSyncing] = useState<string | null>(null);
  const diagnose = useServerFn(getIcalDiagnostics), sync = useServerFn(syncFeedNow);
  const qc = useQueryClient();
  const valid = Boolean(from && to && from < to);
  const query = useQuery({ queryKey: ["ical-feeds", "diagnostics", from, to], queryFn: () => diagnose({ data: { from, to } }), enabled: open && valid, staleTime: 0, gcTime: 60_000, retry: false });
  async function syncRoom(roomId: string | null) {
    const list = (query.data?.feeds ?? []).filter((f) => f.active && f.import_url && (roomId === null || f.room_id === roomId));
    if (!list.length) return void toast.info("Nenhum calendário ativo com link de importação.");
    setSyncing(roomId ?? "all");
    const failed: string[] = [];
    for (const feed of list) { try { const r = await sync({ data: { id: feed.id } }); if (!r.ok) failed.push(`${feed.provider}: ${r.message ?? "falhou"}`); } catch (e) { failed.push(`${feed.provider}: ${e instanceof Error ? e.message : "falhou"}`); } }
    await qc.invalidateQueries({ queryKey: ["ical-feeds"] }); await qc.invalidateQueries({ queryKey: ["management"] });
    setSyncing(null);
    if (failed.length) toast.error(failed.join(" · ")); else toast.success(`${plural(list.length, "calendário sincronizado", "calendários sincronizados")}.`);
  }
  const feeds = query.data?.feeds ?? [];
  const grouped = rooms.map((room) => ({ room, feeds: feeds.filter((f) => f.room_id === room.id) })).filter((g) => g.feeds.length);
  return <>
    <Button variant="outline" size="sm" onClick={() => setOpen(true)}><Activity className="h-4 w-4" /> Diagnóstico iCal</Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[90vh] max-w-[calc(100%-1rem)] overflow-y-auto sm:max-w-3xl">
        <DialogHeader><DialogTitle>Diagnóstico iCal</DialogTitle><DialogDescription>Leitura feita agora em cada canal, comparada com o que está no painel. Nada é alterado até você tocar em “Sincronizar agora”. A data de saída (DTEND) é o dia do check-out e não fica ocupada.</DialogDescription></DialogHeader>
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1"><Label htmlFor="diag-from">De</Label><Input id="diag-from" type="date" className="w-40" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
          <div className="space-y-1"><Label htmlFor="diag-to">Até (exclusivo)</Label><Input id="diag-to" type="date" className="w-40" value={to} onChange={(e) => setTo(e.target.value)} /></div>
          <Button variant="outline" disabled={!valid || query.isFetching} onClick={() => void query.refetch()}><RefreshCw className={`h-4 w-4 ${query.isFetching ? "animate-spin" : ""}`} /> Ler feeds de novo</Button>
          <Button disabled={!query.data || syncing !== null} onClick={() => void syncRoom(null)}><RefreshCw className={`h-4 w-4 ${syncing === "all" ? "animate-spin" : ""}`} /> Sincronizar agora (todos)</Button>
        </div>
        {!valid ? <p className="text-sm text-destructive">Escolha um período válido.</p> : query.isLoading ? <p className="py-6 text-sm text-muted-foreground">Lendo os calendários dos canais…</p> : query.error ? <p role="alert" className="text-sm text-destructive">{query.error instanceof Error ? query.error.message : "Não foi possível ler os calendários."}</p> : <div className="space-y-4">
          {query.data && <p className="text-xs text-muted-foreground">Lido em {when(query.data.checkedAt)} · período {br(query.data.from)} a {br(query.data.to)}</p>}
          {grouped.length === 0 && <p className="text-sm text-muted-foreground">Nenhum calendário de canal conectado.</p>}
          {grouped.map(({ room, feeds: list }) => <section key={room.id} className="rounded-lg border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">{room.name}</h3><Button size="sm" variant="secondary" disabled={syncing !== null} onClick={() => void syncRoom(room.id)}><RefreshCw className={`h-4 w-4 ${syncing === room.id ? "animate-spin" : ""}`} /> Sincronizar agora</Button></div>
            <div className="mt-3 space-y-3">{list.map((feed) => {
              const uids = new Set(feed.events.map((e) => e.uid));
              const missing = feed.panel.filter((p) => !p.uid || !uids.has(p.uid));
              return <article key={feed.id} className="rounded-md bg-muted/40 p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2"><span className="font-medium">{feed.provider}</span>{!feed.active && <Badge variant="outline">Inativo</Badge>}<Badge variant={feed.fetchError ? "destructive" : "outline"}>{feed.http ? `HTTP ${feed.http}` : feed.fetchError ? "Sem resposta" : "—"}</Badge><span className="text-xs text-muted-foreground">{plural(feed.total, "evento", "eventos")} no feed</span></div>
                <p className="mt-1 break-all text-xs text-muted-foreground">{feed.import_url || "Importação por arquivo .ics"}</p>
                <p className="mt-1 text-xs">Última sincronização: {when(feed.last_synced_at)}{feed.last_attempted_at && feed.last_attempted_at !== feed.last_synced_at ? ` · última tentativa: ${when(feed.last_attempted_at)}` : ""}</p>
                {feed.last_error && <p className="mt-1 text-xs text-destructive">Erro na última sincronização: {feed.last_error}</p>}
                {feed.fetchError && <p className="mt-1 text-xs text-destructive">Leitura agora: {feed.fetchError}</p>}
                <p className="mt-2 text-xs font-medium">No feed para o período ({feed.events.length})</p>
                {feed.events.length === 0 ? <p className="text-xs text-muted-foreground">O canal não está enviando nenhuma data nesse período.</p> : <ul className="mt-1 space-y-1">{feed.events.map((e) => { const p = feed.panel.find((x) => x.uid === e.uid); return <li key={e.uid} className="rounded border bg-card p-2 text-xs">
                  <p className="font-medium">{br(e.start)} → {br(e.end)} · {plural(nights(e.start, e.end), "noite", "noites")} · {e.skipped ?? (e.kind === "reservation" ? "Reserva" : "Bloqueio")}{e.summary ? ` · “${e.summary}”` : ""}</p>
                  <p className="font-mono text-[11px] text-muted-foreground">{e.rawStart || "DTSTART ausente"} · {e.rawEnd || "DTEND ausente"}</p>
                  <p className="text-muted-foreground">{p ? storedLabel(p) : e.skipped ? "Não importado" : "Ainda não está no painel — sincronize"}</p>
                </li>; })}</ul>}
                {missing.length > 0 && <><p className="mt-2 text-xs font-medium">No painel, mas fora do feed atual ({missing.length})</p><ul className="mt-1 space-y-1">{missing.map((p) => <li key={p.id} className="rounded border bg-card p-2 text-xs"><span className="font-medium">{br(p.check_in)} → {br(p.check_out)}</span> · {storedLabel(p)}</li>)}</ul></>}
              </article>;
            })}</div>
          </section>)}
        </div>}
      </DialogContent>
    </Dialog>
  </>;
}
