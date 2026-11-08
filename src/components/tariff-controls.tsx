import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Save, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { tariffDraft, tariffSchema } from "@/lib/tariff-config";
import { saveTariffs } from "@/lib/admin-config.functions";

export function TariffControls({ settings, fallback, admin }: { settings: Record<string, string>; fallback: number; admin: boolean }) {
  const [draft, setDraft] = useState(() => tariffDraft(settings, fallback));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const save = useServerFn(saveTariffs);
  const qc = useQueryClient();
  useEffect(() => { if (!dirty) setDraft(tariffDraft(settings, fallback)); }, [settings, fallback, dirty]);
  const change = (key: keyof typeof draft, value: string) => { setDraft(d => ({ ...d, [key]: value })); setDirty(true); };
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = tariffSchema.safeParse(draft);
    if (!parsed.success) { toast.error(parsed.error.issues[0]?.message ?? "Confira as tarifas."); return; }
    setBusy(true);
    try {
      await save({ data: parsed.data });
      await qc.invalidateQueries({ queryKey: ["admin-config"] });
      setDirty(false);
      toast.success("Tarifas salvas.");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível salvar as tarifas."); }
    finally { setBusy(false); }
  }
  return <section className="space-y-4 border-y py-5" aria-label="Controle de tarifas">
    <h3 className="flex items-center gap-2 font-display text-xl font-semibold"><SlidersHorizontal className="h-5 w-5 text-primary" />Tarifas e reajustes</h3>
    <form onSubmit={submit} className="space-y-4">
      <fieldset disabled={!admin || busy} className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-2"><Label htmlFor="tariff-base-com">Diária base com café por pessoa (R$)</Label><Input id="tariff-base-com" inputMode="decimal" value={draft.base_rate_with_breakfast} onChange={e => change("base_rate_with_breakfast", e.target.value)} /></div>
        <div className="space-y-2"><Label htmlFor="tariff-base-sem">Diária base sem café por pessoa (R$)</Label><Input id="tariff-base-sem" inputMode="decimal" value={draft.base_rate_without_breakfast} onChange={e => change("base_rate_without_breakfast", e.target.value)} /></div>
        <div className="space-y-2"><Label>Modalidade padrão nas simulações</Label><Select value={draft.breakfast_default} onValueChange={v => change("breakfast_default", v)}><SelectTrigger aria-label="Modalidade padrão nas simulações"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="com">Com Café da Manhã</SelectItem><SelectItem value="sem">Sem Café da Manhã</SelectItem></SelectContent></Select></div>
        {([
          ["extra_adult_discount", "extra_adult_discount_type", "Desconto por adulto adicional / diária"],
          ["desconto_promocional", "desconto_promocional_tipo", "Desconto promocional / estadia"],
          ["maintenance_value", "maintenance_type", "Reajuste de manutenção / pessoa / diária"],
        ] as const).map(([key, mode, label]) => <div key={key} className="space-y-2">
          <Label htmlFor={`tariff-${key}`}>{label}</Label>
          <div className="flex gap-2"><Input id={`tariff-${key}`} className="min-w-0" inputMode="decimal" value={draft[key]} onChange={e => change(key, e.target.value)} />
            <Select value={draft[mode]} onValueChange={v => change(mode, v)}><SelectTrigger className="w-20 shrink-0" aria-label={`Unidade: ${label}`}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="percentual">%</SelectItem><SelectItem value="valor">R$</SelectItem></SelectContent></Select>
          </div>
        </div>)}
      </fieldset>
      <Button type="submit" disabled={!admin || !dirty || busy}><Save className="mr-2 h-4 w-4" />{busy ? "Salvando…" : "Salvar tarifas"}</Button>
    </form>
  </section>;
}