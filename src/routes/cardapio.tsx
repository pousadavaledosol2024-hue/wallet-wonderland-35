import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { MessageCircle, Minus, Plus, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { orderWhatsappText, POUSADA_WHATSAPP } from "@/lib/night-menu";

export const Route = createFileRoute("/cardapio")({
  head: () => ({ meta: [
    { title: "Cardápio Noturno — Pousada Vale do Sol" },
    { name: "description", content: "Monte seu pedido do cardápio noturno da Pousada Vale do Sol e envie pelo WhatsApp ou direto para a cozinha." },
    { property: "og:title", content: "Cardápio Noturno — Pousada Vale do Sol" },
    { property: "og:description", content: "Lanches, porções, refeições rápidas e bebidas entregues no seu quarto." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: CardapioPage,
});

type Item = { id: string; nome: string; descricao: string | null; categoria: string; preco: number };
type Menu = { categorias: string[]; quartos: { id: string; nome: string }[]; itens: Item[] };
type Priced = { local: string; itens: { nome: string; quantidade: number; total: number }[]; total: number; numero?: number; token?: string };
type Recent = { token: string; numero: number; at: string };
const RECENT_KEY = "vds-cardapio-pedidos";
const brl = (v: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);

function CardapioPage() {
  const [menu, setMenu] = useState<Menu | null>(null);
  const [error, setError] = useState("");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [nome, setNome] = useState(""); const [quarto, setQuarto] = useState(""); const [obs, setObs] = useState("");
  const [busy, setBusy] = useState(false); const [done, setDone] = useState<Priced | null>(null);
  const [recent, setRecent] = useState<Recent[]>([]);
  // Tracking links of this device's recent orders, so the guest can come back to change or cancel.
  useEffect(() => { try { const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]"); if (Array.isArray(v)) setRecent(v.filter((r): r is Recent => typeof r?.token === "string" && typeof r?.numero === "number").slice(0, 5)); } catch { /* ignore */ } }, []);
  useEffect(() => { fetch("/api/cardapio").then(r => r.ok ? r.json() : Promise.reject()).then(setMenu).catch(() => setError("Cardápio indisponível no momento.")); }, []);
  const lines = useMemo(() => Object.entries(cart).filter(([, q]) => q > 0), [cart]);
  const estimate = lines.reduce((s, [id, q]) => s + (menu?.itens.find(i => i.id === id)?.preco ?? 0) * q, 0);
  const change = (id: string, d: number) => setCart(c => ({ ...c, [id]: Math.max(0, Math.min(50, (c[id] ?? 0) + d)) }));

  async function submit(registrar: boolean) {
    setError("");
    if (nome.trim().length < 2) return setError("Informe seu nome.");
    if (!lines.length) return setError("Escolha ao menos um item.");
    setBusy(true);
    try {
      const res = await fetch("/api/cardapio", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nome, quarto_id: quarto || null, itens: lines.map(([id, quantidade]) => ({ id, quantidade })), observacoes: obs, registrar }) });
      const body = await res.json();
      if (!res.ok) throw Error(body.error ?? "Não foi possível enviar.");
      const priced = body as Priced;
      if (registrar) {
        setDone(priced); setCart({});
        if (priced.token && priced.numero) {
          const next = [{ token: priced.token, numero: priced.numero, at: new Date().toISOString() }, ...recent.filter(r => r.token !== priced.token)].slice(0, 5);
          setRecent(next);
          try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* storage unavailable */ }
        }
      }
      else {
        const text = orderWhatsappText(nome, priced.local, { lines: priced.itens.map(i => ({ id: "", name: i.nome, quantity: i.quantidade, unitPrice: 0, total: i.total })), total: priced.total }, obs);
        window.open(`https://wa.me/${POUSADA_WHATSAPP}?text=${encodeURIComponent(text)}`, "_blank", "noopener");
      }
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível enviar."); }
    finally { setBusy(false); }
  }

  return <div className="min-h-screen bg-background pb-40">
    <header className="border-b bg-card"><div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-4"><img src="/logo.png" alt="" className="h-10 w-10 rounded-full object-contain" /><div><h1 className="text-xl font-semibold">Cardápio Noturno</h1><p className="text-sm text-muted-foreground">Pousada Vale do Sol</p></div></div></header>
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-6">
      {done && <div role="status" className="rounded-lg border border-primary/40 bg-card p-4"><p className="font-semibold">Pedido nº {done.numero} recebido!</p><p className="text-sm text-muted-foreground">Total {brl(done.total)} · {done.local}. A cozinha já foi avisada.</p>{done.token && <Button asChild size="sm" className="mt-2"><Link to="/cardapio/pedido/$token" params={{ token: done.token }}>Acompanhar, alterar ou cancelar</Link></Button>}</div>}
      {recent.length > 0 && <section className="space-y-2 rounded-lg border bg-card p-4"><h2 className="font-semibold">Seus pedidos recentes</h2><ul className="flex flex-wrap gap-2">{recent.map(r => <li key={r.token}><Button asChild variant="outline" size="sm"><Link to="/cardapio/pedido/$token" params={{ token: r.token }}>Pedido nº {r.numero}</Link></Button></li>)}</ul></section>}
      {!menu && !error && <p className="text-muted-foreground">Carregando cardápio…</p>}
      {menu && menu.itens.length === 0 && <p className="text-muted-foreground">Nenhum item disponível agora.</p>}
      {menu?.categorias.map(cat => {
        const items = menu.itens.filter(i => i.categoria === cat);
        return items.length ? <section key={cat} className="space-y-2"><h2 className="text-lg font-semibold">{cat}</h2>
          {items.map(i => <div key={i.id} className="flex items-center justify-between gap-3 rounded-lg border bg-card p-3">
            <div className="min-w-0"><p className="font-medium">{i.nome}</p>{i.descricao && <p className="text-sm text-muted-foreground">{i.descricao}</p>}<p className="text-sm font-semibold text-primary">{brl(i.preco)}</p></div>
            <div className="flex shrink-0 items-center gap-2"><Button size="icon" variant="outline" aria-label={`Remover ${i.nome}`} onClick={() => change(i.id, -1)}><Minus className="h-4 w-4" /></Button><span className="w-6 text-center tabular-nums">{cart[i.id] ?? 0}</span><Button size="icon" variant="outline" aria-label={`Adicionar ${i.nome}`} onClick={() => change(i.id, 1)}><Plus className="h-4 w-4" /></Button></div>
          </div>)}</section> : null;
      })}
      {menu && <section className="space-y-3 rounded-lg border bg-card p-4"><h2 className="text-lg font-semibold">Seus dados</h2>
        <div className="grid gap-1.5"><Label htmlFor="nome">Nome</Label><Input id="nome" value={nome} onChange={e => setNome(e.target.value)} /></div>
        <div className="grid gap-1.5"><Label htmlFor="quarto">Quarto</Label><select id="quarto" className="h-10 rounded-md border bg-background px-3 text-sm" value={quarto} onChange={e => setQuarto(e.target.value)}><option value="">Não estou hospedado / balcão</option>{menu.quartos.map(q => <option key={q.id} value={q.id}>{q.nome}</option>)}</select></div>
        <div className="grid gap-1.5"><Label htmlFor="obs">Observações</Label><Textarea id="obs" value={obs} maxLength={400} onChange={e => setObs(e.target.value)} placeholder="Ex.: sem cebola" /></div>
      </section>}
    </main>
    {menu && <div className="fixed inset-x-0 bottom-0 border-t bg-card"><div className="mx-auto max-w-3xl space-y-2 px-4 py-3">
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex justify-between text-sm"><span>{lines.reduce((s, [, q]) => s + q, 0)} item(ns)</span><strong>{brl(estimate)}</strong></div>
      <div className="grid grid-cols-2 gap-2"><Button variant="outline" disabled={busy} onClick={() => void submit(false)}><MessageCircle className="h-4 w-4" />Enviar pelo WhatsApp</Button><Button disabled={busy} onClick={() => void submit(true)}><Send className="h-4 w-4" />Enviar para a cozinha</Button></div>
      <p className="text-xs text-muted-foreground">O total final é conferido pela pousada no envio.</p>
    </div></div>}
  </div>;
}
