import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { Plus, Star } from "lucide-react";
import { toast } from "sonner";
import { configOptions } from "@/lib/admin-config";
import { listSiteReviews, saveSiteReview, deleteSiteReview } from "@/lib/site-reviews.functions";
import { siteReviewSchema, type SiteReview } from "@/lib/site-reviews";
import { ConfigShell, configHead } from "@/components/config-shell";
import { CrudActions } from "@/components/crud-actions";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export const Route = createFileRoute("/_authenticated/avaliacoes")({
  loader: ({ context }) => context.queryClient.fetchQuery({ ...configOptions, staleTime: 0 }),
  pendingComponent: () => <ConfigShell title="Avaliações"><p role="status">Carregando avaliações…</p></ConfigShell>,
  head: () => configHead("Avaliações", "Avaliações do Google copiadas para o site público da Pousada Vale do Sol."),
  component: ReviewsPage,
});

type ReviewRow = Pick<SiteReview, "id" | "autor" | "nota" | "data" | "texto" | "fonte" | "ordem" | "visivel">;

function Stars({ nota }: { nota: number }) {
  return <span className="inline-flex items-center gap-0.5" aria-label={`${nota} de 5 estrelas`}>{[1, 2, 3, 4, 5].map(n => <Star key={n} className={`h-4 w-4 ${n <= nota ? "fill-amber-400 text-amber-400" : "text-muted-foreground"}`} />)}</span>;
}

const emptyForm = { autor: "", nota: 5, data: new Date().toISOString().slice(0, 10), texto: "", fonte: "Google", ordem: 0, visivel: true };

function ReviewsPage() {
  const { data: config } = useSuspenseQuery(configOptions);
  const load = useServerFn(listSiteReviews);
  const save = useServerFn(saveSiteReview);
  const remove = useServerFn(deleteSiteReview);
  const [reviews, setReviews] = useState<ReviewRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<ReviewRow | null>(null);
  const [form, setForm] = useState(emptyForm);
  const admin = config.role === "admin";

  async function refresh() {
    try { setReviews((await load()) as ReviewRow[]); } catch { toast.error("Não foi possível carregar as avaliações."); } finally { setLoading(false); }
  }
  useEffect(() => { void refresh(); /* Carrega uma vez, ao abrir a tela. */ /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  function openNew() { setForm(emptyForm); setEditing({ id: "", ...emptyForm }); }
  function openEdit(review: ReviewRow) { setForm({ autor: review.autor, nota: review.nota, data: review.data, texto: review.texto, fonte: review.fonte, ordem: review.ordem, visivel: review.visivel }); setEditing(review); }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = siteReviewSchema.safeParse({ ...(editing?.id ? { id: editing.id } : {}), ...form });
    if (!parsed.success) return void toast.error(parsed.error.issues[0]?.message ?? "Confira os campos.");
    setBusy(true);
    try { await save({ data: parsed.data }); setEditing(null); await refresh(); toast.success(editing?.id ? "Avaliação atualizada" : "Avaliação adicionada"); } catch (err) { toast.error(err instanceof Error ? err.message : "Não foi possível salvar."); } finally { setBusy(false); }
  }

  return <ConfigShell title="Avaliações" action={admin && <Button onClick={openNew}><Plus className="h-4 w-4" />Nova avaliação</Button>}>
    <section className="space-y-4">
      <p className="text-sm leading-6 text-muted-foreground">Copie aqui as avaliações da página da pousada no Google. Só as marcadas como visíveis aparecem no site público, na seção “O que dizem nossos hóspedes”, na ordem definida abaixo (menor ordem primeiro). As avaliações só chegam ao site depois de publicar o painel — e a primeira publicação precisa da migration 0070 aplicada.</p>
      {loading ? <p role="status">Carregando avaliações…</p> : reviews.length === 0 ? <div className="border-y py-16 text-center"><Star className="mx-auto mb-3 h-8 w-8 text-muted-foreground" /><p>Nenhuma avaliação cadastrada.</p><p className="text-sm text-muted-foreground">Copie a primeira avaliação do Google para exibi-la no site.</p></div> : <div className="space-y-4">{reviews.map(review => <article key={review.id} className="rounded-lg border bg-card p-4 shadow-card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2"><strong>{review.autor}</strong><Stars nota={review.nota} /><span className="text-xs text-muted-foreground">{new Date(`${review.data}T12:00:00`).toLocaleDateString("pt-BR")} · {review.fonte} · ordem {review.ordem}</span>{!review.visivel && <span className="rounded-full bg-muted px-2 py-0.5 text-xs">Oculta no site</span>}</div>
            <p className="text-sm leading-6 whitespace-pre-wrap">{review.texto}</p>
          </div>
          {admin && <CrudActions name="avaliação" disabled={busy} onEdit={() => openEdit(review)} description="Excluir esta avaliação? Ela deixará de aparecer no site público." onDelete={async () => { setBusy(true); try { await remove({ data: { id: review.id } }); await refresh(); toast.success("Avaliação excluída"); } catch (err) { toast.error(err instanceof Error ? err.message : "Não foi possível excluir."); } finally { setBusy(false); } }} />}
        </div>
      </article>)}</div>}
    </section>
    <Dialog open={Boolean(editing)} onOpenChange={o => { if (!o && !busy) setEditing(null); }}>
      <DialogContent><DialogHeader><DialogTitle>{editing?.id ? "Editar avaliação" : "Nova avaliação"}</DialogTitle></DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          <div className="space-y-2"><Label htmlFor="review-autor">Autor</Label><Input id="review-autor" required maxLength={120} value={form.autor} onChange={e => setForm({ ...form, autor: e.target.value })} placeholder="Nome de quem avaliou no Google" /></div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2"><Label htmlFor="review-nota">Nota</Label><select id="review-nota" className="h-10 w-full rounded-md border bg-background px-3" value={form.nota} onChange={e => setForm({ ...form, nota: Number(e.target.value) })}>{[5, 4, 3, 2, 1].map(n => <option key={n} value={n}>{n} {n === 1 ? "estrela" : "estrelas"}</option>)}</select></div>
            <div className="space-y-2"><Label htmlFor="review-data">Data da avaliação</Label><Input id="review-data" type="date" required value={form.data} onChange={e => setForm({ ...form, data: e.target.value })} /></div>
          </div>
          <div className="space-y-2"><Label htmlFor="review-texto">Texto</Label><Textarea id="review-texto" required rows={4} maxLength={2000} value={form.texto} onChange={e => setForm({ ...form, texto: e.target.value })} placeholder="Cole o texto da avaliação como está no Google" /></div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2"><Label htmlFor="review-fonte">Fonte</Label><Input id="review-fonte" required maxLength={80} value={form.fonte} onChange={e => setForm({ ...form, fonte: e.target.value })} /></div>
            <div className="space-y-2"><Label htmlFor="review-ordem">Ordem no site</Label><Input id="review-ordem" type="number" min={0} step={1} value={form.ordem} onChange={e => setForm({ ...form, ordem: Number(e.target.value) || 0 })} /></div>
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.visivel} onChange={e => setForm({ ...form, visivel: e.target.checked })} /> Visível no site público</label>
          <Button type="submit" disabled={busy}>{busy ? "Salvando…" : "Salvar avaliação"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  </ConfigShell>;
}
