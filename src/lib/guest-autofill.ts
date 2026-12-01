/** Browser-safe guest lookup for autofilling reservation/check-in forms from past guests and partner employees. */
import { normalizeDocument } from "@/lib/guests";

export type DirectoryGuest = {
  id: string; full_name: string; document: string | null; birth_date: string | null; nationality: string | null;
  address: string | null; phone: string | null; email: string | null; rg: string | null; rg_issuer: string | null;
  person_type: string; employer_id: string | null;
};
export type DirectorySnapshot = { guest_id: string; fnrh_snapshot: unknown; created_at: string };
export type DirectoryStay = { guest_id: string | null; guest_name: string; guest_document: string | null; guest_phone: string | null; guest_email: string | null; company_id: string | null; check_in: string; status: string };
export type DirectoryCompany = { id: string; full_name: string; trade_name: string | null };

export type GuestCandidate = {
  key: string; guestId: string | null; full_name: string; document: string; birth_date: string; nationality: string;
  phone: string; email: string; cep: string; address: string; rg: string; rg_issuer: string;
  companyId: string; companyName: string; employee: boolean; lastStay: string | null;
};
export type GuestLookup = { auto: GuestCandidate | null; list: GuestCandidate[] };

/** Lowercase, accent-free, single-spaced text for name comparisons. */
export const normalizeName = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
const docKey = (doc: string | null | undefined) => normalizeDocument(doc ?? "");
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Splits the stored "address — CEP 00000-000" format back into its parts. */
export function splitAddress(address: string | null | undefined): { address: string; cep: string } {
  const a = (address ?? "").trim();
  const m = /^(.*?)\s*[—–-]\s*CEP\s*([\d.\-\s]{8,10})$/i.exec(a);
  return m ? { address: (m[1] ?? "").trim(), cep: (m[2] ?? "").replace(/\s/g, "") } : { address: a, cep: "" };
}

function snapshotAddress(snap: Record<string, unknown>): { address: string; cep: string } | null {
  const data = snap["fnrh_data"]; if (!data || typeof data !== "object") return null;
  const a = (data as Record<string, unknown>)["address"]; if (!a || typeof a !== "object") return null;
  const r = a as Record<string, unknown>;
  const street = [str(r["street"]), str(r["number"])].filter(Boolean).join(", ");
  const line = [[street, str(r["complement"])].filter(Boolean).join(" "), str(r["district"]), [str(r["city"]), str(r["state"])].filter(Boolean).join("/")].filter(Boolean).join(" - ");
  return line ? { address: line, cep: str(r["cep"]) } : null;
}

const CHECKED_IN = ["hospedado", "finalizada"];

/** Merges guest records, their latest FNRH snapshot and past stays into one candidate per person. */
export function buildGuestDirectory(guests: DirectoryGuest[], snapshots: DirectorySnapshot[], stays: DirectoryStay[], companies: DirectoryCompany[]): GuestCandidate[] {
  const companyName = new Map(companies.map(c => [c.id, c.trade_name || c.full_name]));
  const latestSnap = new Map<string, DirectorySnapshot>();
  for (const s of snapshots) { const cur = latestSnap.get(s.guest_id); if (s.fnrh_snapshot && typeof s.fnrh_snapshot === "object" && (!cur || s.created_at > cur.created_at)) latestSnap.set(s.guest_id, s); }
  const sortedStays = [...stays].sort((a, b) => b.check_in.localeCompare(a.check_in));
  const out: GuestCandidate[] = []; const docs = new Set<string>();
  for (const g of guests) {
    if (g.person_type === "pj" || !g.full_name.trim()) continue;
    const snap = (latestSnap.get(g.id)?.fnrh_snapshot ?? {}) as Record<string, unknown>;
    const pick = (field: keyof DirectoryGuest) => str(g[field]) || str(snap[field]);
    const own = splitAddress(g.address); const fromSnap = snapshotAddress(snap);
    const mine = sortedStays.filter(s => s.guest_id === g.id);
    const last = mine.find(s => CHECKED_IN.includes(s.status)) ?? mine[0];
    const companyId = g.employer_id ?? mine.find(s => s.company_id)?.company_id ?? "";
    const document = pick("document");
    if (docKey(document)) docs.add(docKey(document));
    out.push({
      key: `g:${g.id}`, guestId: g.id, full_name: g.full_name.trim(), document, birth_date: pick("birth_date"), nationality: pick("nationality") || "Brasileira",
      phone: pick("phone"), email: pick("email"), rg: pick("rg"), rg_issuer: pick("rg_issuer"),
      address: own.address || fromSnap?.address || "", cep: own.cep || fromSnap?.cep || "",
      companyId, companyName: companyName.get(companyId) ?? "", employee: Boolean(g.employer_id), lastStay: last?.check_in ?? null,
    });
  }
  // Older stays whose guest record is missing still offer their contact data.
  for (const s of sortedStays) {
    const key = docKey(s.guest_document);
    if (s.guest_id || !key || docs.has(key) || !s.guest_name.trim()) continue;
    docs.add(key);
    out.push({ key: `r:${key}`, guestId: null, full_name: s.guest_name.trim(), document: s.guest_document ?? "", birth_date: "", nationality: "Brasileira", phone: s.guest_phone ?? "", email: s.guest_email ?? "", cep: "", address: "", rg: "", rg_issuer: "", companyId: s.company_id ?? "", companyName: companyName.get(s.company_id ?? "") ?? "", employee: false, lastStay: s.check_in });
  }
  return out;
}

/** True when the candidate's name or document matches what was typed (accents, case and CPF punctuation ignored). */
export function candidateMatches(c: Pick<GuestCandidate, "full_name" | "document">, query: string): boolean {
  const digits = query.replace(/\D/g, ""), name = normalizeName(query);
  if (digits.length >= 3 && digits.length === query.replace(/[\s.\-/]/g, "").length) return c.document.replace(/\D/g, "").startsWith(digits);
  if (!name) return false;
  const target = normalizeName(c.full_name);
  return name.split(" ").every(t => target.includes(t)) || (docKey(query) !== "" && docKey(c.document) === docKey(query));
}

const MAX = 8;
/**
 * Finds candidates for the typed document or name. A unique exact CPF/document match fills the form
 * automatically; so does a unique exact full name (two or more words) when no other document was typed.
 * Partial or ambiguous input only returns a list to choose from.
 */
export function lookupGuests(directory: GuestCandidate[], input: { name: string; document: string }): GuestLookup {
  const key = docKey(input.document);
  if (key) {
    const exact = directory.filter(c => docKey(c.document) === key);
    if (exact.length) return { auto: exact.length === 1 ? exact[0]! : null, list: exact.slice(0, MAX) };
    const digits = input.document.replace(/\D/g, "");
    if (digits.length >= 4 && digits.length < 11 && !/[a-z]/i.test(input.document)) {
      const partial = directory.filter(c => c.document.replace(/\D/g, "").startsWith(digits));
      if (partial.length) return { auto: null, list: partial.slice(0, MAX) };
    }
  }
  const name = normalizeName(input.name);
  if (name.length < 3) return { auto: null, list: [] };
  const tokens = name.split(" ");
  const scored = directory.map(c => {
    const target = normalizeName(c.full_name), words = target.split(" ");
    if (!tokens.every(t => words.some(w => w.startsWith(t)) || target.includes(t))) return null;
    return { c, score: target === name ? 0 : target.startsWith(name) ? 1 : 2 };
  }).filter((x): x is { c: GuestCandidate; score: number } => x !== null).sort((a, b) => a.score - b.score || (b.c.lastStay ?? "").localeCompare(a.c.lastStay ?? "") || a.c.full_name.localeCompare(b.c.full_name));
  const exact = scored.filter(s => s.score === 0);
  const auto = exact.length === 1 && tokens.length >= 2 && (!key || key === docKey(exact[0]!.c.document)) ? exact[0]!.c : null;
  return { auto, list: scored.slice(0, MAX).map(s => s.c) };
}
