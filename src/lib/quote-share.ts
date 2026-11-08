/** Browser-safe formatting for sharing a simulated quote (WhatsApp, e-mail, clipboard). */
export type ShareQuote = {
  roomName: string;
  checkIn: string; // YYYY-MM-DD
  checkOut: string; // YYYY-MM-DD
  nights: number;
  adults: number;
  children: number;
  pets: number;
  breakfast: boolean;
  total: number;
  totalWithoutBreakfast?: number;
};

const money = (v: number) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function brDate(iso: string) {
  const [y, m, d] = iso.split("-");
  return y && m && d ? `${d}/${m}/${y}` : iso;
}

export function quoteMessage(q: ShareQuote) {
  return [
    "Olá! Segue a cotação da sua reserva na Pousada Vale do Sol:",
    "",
    `🏨 Acomodação: ${q.roomName}`,
    `📅 Período: ${brDate(q.checkIn)} até ${brDate(q.checkOut)} (${plural(q.nights, "noite", "noites")})`,
    `👥 Hóspedes: ${plural(q.adults, "Adulto", "Adultos")}, ${plural(q.children, "Criança", "Crianças")}, ${plural(q.pets, "Pet", "Pets")}`,
    ...(q.totalWithoutBreakfast === undefined
      ? [`☕ Café da Manhã: ${q.breakfast ? "Com Café" : "Sem Café"}`, `💰 Valor Total: R$ ${money(q.total)}`]
      : [`💰 Valor Total COM café da manhã: R$ ${money(q.total)}`, `💰 Valor Total SEM café da manhã: R$ ${money(q.totalWithoutBreakfast)}`]),
    "",
    "Deseja confirmar a sua pré-reserva? Basta responder a esta mensagem!",
  ].join("\n");
}

/** Accepts a Brazilian number with DDD (10–11 digits) or a full number with country code; returns digits for wa.me or null. */
export function whatsappNumber(input: string) {
  let digits = input.replace(/\D/g, "").replace(/^0+/, "");
  if (digits.length === 10 || digits.length === 11) digits = `55${digits}`;
  return digits.length >= 12 && digits.length <= 15 ? digits : null;
}

export function whatsappLink(phone: string, message: string) {
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

export const validEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()) && v.trim().length <= 254;

export function mailtoLink(email: string, q: ShareQuote) {
  const subject = `Cotação da sua reserva - Pousada Vale do Sol (${brDate(q.checkIn)} a ${brDate(q.checkOut)})`;
  return `mailto:${encodeURIComponent(email.trim()).replace("%40", "@")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(quoteMessage(q))}`;
}
