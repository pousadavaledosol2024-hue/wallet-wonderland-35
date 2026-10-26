export type Guest = { id: string; full_name: string; document: string | null; document_type: string; birth_date: string | null; nationality: string; address: string | null; phone: string | null; email: string | null; rg: string | null; rg_issuer: string | null; marketing_opt_in: boolean; notes: string | null };
export type GuestStay = { guest_id: string | null; check_in: string; check_out: string; status: string };
export type Audience = "todos" | "recentes" | "aniversariantes" | "manual";

export function normalizeDocument(doc: string): string {
  const t = doc.trim(); const digits = t.replace(/\D/g, "");
  if (!t) return "";
  return digits.length === 11 && !/[a-z]/i.test(t) ? digits : t.replace(/\s+/g, "").toUpperCase();
}

/** Returns guests in the chosen audience; promotional lists include only guests who authorized marketing. */
export function selectAudience(guests: Guest[], stays: GuestStay[], audience: Audience, today: Date, manual: Set<string>): Guest[] {
  const consented = guests.filter((g) => g.marketing_opt_in);
  if (audience === "manual") return consented.filter((g) => manual.has(g.id));
  if (audience === "aniversariantes") return consented.filter((g) => g.birth_date && Number(g.birth_date.slice(5, 7)) === today.getMonth() + 1);
  if (audience === "recentes") {
    const limit = new Date(today); limit.setMonth(limit.getMonth() - 6);
    const from = limit.toISOString().slice(0, 10), to = today.toISOString().slice(0, 10);
    const ids = new Set(stays.filter((s) => s.guest_id && ["hospedado", "finalizada"].includes(s.status) && s.check_in <= to && s.check_out >= from).map((s) => s.guest_id));
    return consented.filter((g) => ids.has(g.id));
  }
  return consented;
}

export const fillPromo = (text: string, g: Pick<Guest, "full_name">) => text.replaceAll("[Nome do Cliente]", g.full_name.split(" ")[0] ?? g.full_name);
export const whatsappLink = (phone: string, text: string) => { const d = phone.replace(/\D/g, ""); return `https://wa.me/${d.length <= 11 ? "55" + d : d}?text=${encodeURIComponent(text)}`; };
