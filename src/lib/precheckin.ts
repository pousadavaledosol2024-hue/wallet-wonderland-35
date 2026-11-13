/** Browser-safe helpers for the public pre-check-in link. */
export const precheckinPath = (token: string) => `/pre-checkin/${token}`;
export function precheckinWhatsApp(phone: string | null | undefined, url: string, name: string) {
  const digits = (phone ?? "").replace(/\D/g, "");
  const number = digits.length === 10 || digits.length === 11 ? `55${digits}` : digits;
  const text = `Olá, ${name.split(" ")[0]}! Para agilizar sua chegada na Pousada Vale do Sol, preencha a ficha (FNRH) de todos os hóspedes neste link: ${url}`;
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}
/** Returns the first FNRH problem of a pre-check-in occupant, or null. */
export function occupantProblem(p: { full_name: string; document: string; birth_date: string; nationality: string }, today: string) {
  if (!p.full_name.trim()) return "Informe o nome completo.";
  if (!p.birth_date) return `Informe a data de nascimento de ${p.full_name}.`;
  if (p.birth_date > today) return `Data de nascimento inválida para ${p.full_name}.`;
  if (!p.nationality.trim()) return `Informe a nacionalidade de ${p.full_name}.`;
  const age = Number(today.slice(0, 4)) - Number(p.birth_date.slice(0, 4)) - (today.slice(5) < p.birth_date.slice(5) ? 1 : 0);
  if (age >= 18 && !p.document.trim()) return `Informe o documento de ${p.full_name}.`;
  return null;
}
