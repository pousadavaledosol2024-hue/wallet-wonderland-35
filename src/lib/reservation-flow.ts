import { isOtaPayment } from "@/lib/payment-methods";
export type StayState = { status: string; check_in: string; check_out: string };

export function canCheckIn(reservation: StayState, roomStatus: string | undefined, today: string) {
  // Check-in vale até o dia da saída (inclusive): o hóspede que chega de madrugada no dia da saída ainda está no período da reserva.
  return ["pre_reserva", "confirmada"].includes(reservation.status) && roomStatus === "disponivel" && reservation.check_in <= today && today <= reservation.check_out;
}

export function paymentStatus(total: number, paid: number, method?: string | null) {
  if (total > 0 && paid >= total && isOtaPayment(method)) return "Pago via OTA (Repasse Plataforma)";
  return paid >= total && (total > 0 || paid > 0) ? "Pago" : paid > 0 ? "Sinal Pago" : "Pendente";
}

export function paymentAmount(total: number, paid: number, kind: "integral" | "sinal", amount: number) {
  const remaining = Math.round((total - paid) * 100) / 100;
  const value = kind === "integral" ? remaining : Math.round(amount * 100) / 100;
  if (!Number.isFinite(value) || value <= 0 || value > remaining || (kind === "sinal" && value === remaining)) throw Error("Informe um sinal menor que o saldo ou selecione Pago integral.");
  return value;
}