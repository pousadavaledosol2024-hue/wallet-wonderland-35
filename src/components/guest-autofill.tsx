import { useEffect, useMemo, useRef, useState } from "react";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { UserCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { buildGuestDirectory, lookupGuests, type DirectoryCompany, type DirectoryGuest, type DirectorySnapshot, type DirectoryStay, type GuestCandidate } from "@/lib/guest-autofill";

/** Past guests, FNRH snapshots and partner employees visible to the signed-in staff member (RLS applies). */
export const guestDirectoryOptions = queryOptions({
  queryKey: ["guest-directory"],
  staleTime: 0,
  queryFn: async (): Promise<GuestCandidate[]> => {
    const [guests, snaps, stays] = await Promise.all([
      supabase.from("guests").select("id, full_name, trade_name, document, birth_date, nationality, address, phone, email, rg, rg_issuer, person_type, employer_id").limit(5000),
      supabase.from("reservation_guests").select("guest_id, fnrh_snapshot, created_at").not("fnrh_snapshot", "is", null).limit(5000),
      supabase.from("reservations").select("guest_id, guest_name, guest_document, guest_phone, guest_email, company_id, check_in, status").neq("status", "bloqueio").order("check_in", { ascending: false }).limit(5000),
    ]);
    const all = guests.data ?? [];
    const companies: DirectoryCompany[] = all.filter(g => g.person_type === "pj").map(g => ({ id: g.id, full_name: g.full_name, trade_name: g.trade_name }));
    return buildGuestDirectory(all as DirectoryGuest[], (snaps.data ?? []) as DirectorySnapshot[], (stays.data ?? []) as DirectoryStay[], companies);
  },
});

const fmtDate = (d: string) => d.split("-").reverse().join("/");
const fmtDoc = (d: string) => { const x = d.replace(/\D/g, ""); return x.length === 11 && x === d.replace(/[\s.-]/g, "") ? x.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4") : d; };

/**
 * Watches the typed name/CPF: a unique exact match fills the form once; several similar records show a
 * quick list to choose from. Nothing found keeps the form for manual entry.
 */
export function GuestAutofill({ name, document, onFill, label = "hóspede", className = "sm:col-span-2" }: { name: string; document: string; onFill: (c: GuestCandidate) => void; label?: string; className?: string }) {
  const { data: directory } = useQuery(guestDirectoryOptions);
  const [applied, setApplied] = useState<GuestCandidate | null>(null);
  const fill = useRef(onFill); fill.current = onFill;
  const result = useMemo(() => lookupGuests(directory ?? [], { name, document }), [directory, name, document]);
  const choose = (c: GuestCandidate) => { setApplied(c); fill.current(c); };
  useEffect(() => { const a = result.auto; if (a && a.key !== applied?.key) choose(a); }, [result.auto?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = result.list.filter(c => c.key !== applied?.key || result.list.length > 1);
  const showApplied = applied && result.list.some(c => c.key === applied.key);
  if (!showApplied && !list.length) return null;
  return <div className={`space-y-2 ${className}`}>
    {showApplied && <p role="status" className="flex items-start gap-2 rounded-md border border-primary/30 bg-primary/5 p-2 text-sm"><UserCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><span className="min-w-0">Ficha preenchida com o cadastro de <strong>{applied.full_name}</strong>{applied.lastStay ? ` (última estadia em ${fmtDate(applied.lastStay)})` : ""}. Revise ou ajuste os campos antes de salvar.</span></p>}
    {list.length > 0 && !(showApplied && list.length === 1) && <div className="rounded-md border bg-card p-2">
      <p className="px-1 pb-1 text-xs text-muted-foreground">{list.length > 1 ? `Cadastros parecidos — escolha o ${label} certo:` : `Cadastro encontrado — toque para preencher:`}</p>
      <ul className="max-h-56 space-y-1 overflow-y-auto" aria-label="Sugestões de cadastro">
        {list.map(c => <li key={c.key}><button type="button" onClick={() => choose(c)} className={`grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted ${applied?.key === c.key ? "bg-muted" : ""}`}>
          <span className="min-w-0"><span className="block truncate font-medium">{c.full_name}</span><span className="block truncate text-xs text-muted-foreground">{[c.document && `CPF/Doc ${fmtDoc(c.document)}`, c.birth_date && `nasc. ${fmtDate(c.birth_date)}`, c.phone].filter(Boolean).join(" · ") || "Sem documento"}</span></span>
          <span className="flex shrink-0 flex-col items-end gap-1">{c.companyName && <Badge variant="outline" className="max-w-40 truncate">{c.employee ? "Colab. " : ""}{c.companyName}</Badge>}{c.lastStay && <span className="text-xs text-muted-foreground">{fmtDate(c.lastStay)}</span>}</span>
        </button></li>)}
      </ul>
    </div>}
  </div>;
}

/** Candidate value when present, otherwise what is already typed, so reviewing never loses manual input. */
export const keepTyped = (typed: string, found: string) => found.trim() ? found : typed;
