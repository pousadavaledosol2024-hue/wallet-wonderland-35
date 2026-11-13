/** Browser-safe rules for walk-in ("Balcão") reservations. */
export const OCCUPYING = ["pre_reserva", "confirmada", "hospedado", "bloqueio"];
export const COUNTER_SOURCE = "Balcão";
export const PAYMENT_METHODS = ["Dinheiro", "Pix", "Cartão de crédito", "Cartão de débito", "Transferência"] as const;
export const TRAVEL_PURPOSES = ["Lazer/Férias", "Negócios/Trabalho", "Congresso/Feira", "Parentes/Amigos", "Estudos", "Saúde", "Religião", "Compras", "Outro"] as const;

type Stay = { room_id: string; status: string; check_in: string; check_out: string };

/** True when no occupying reservation, block or iCal import overlaps [from, to) in the room. */
export function isRoomFree(roomId: string, stays: Stay[], from: string, to: string): boolean {
  if (!from || !to || to <= from) return false;
  return !stays.some(s => s.room_id === roomId && OCCUPYING.includes(s.status) && s.check_in < to && s.check_out > from);
}

/** Validates the stay dates for the chosen initial status. */
export function stayProblem(from: string, to: string, status: "confirmada" | "hospedado", today: string): string | null {
  if (!from || !to) return "Informe as datas de entrada e saída.";
  if (to <= from) return "A saída deve ser após a entrada.";
  if (status === "hospedado" && !(from <= today && today < to)) return "Check-in realizado exige que hoje esteja dentro do período da estadia.";
  if (status === "confirmada" && to <= today) return "A estadia já terminou.";
  return null;
}

/** Payment kind for the received amount: none, deposit (sinal) or full. */
export function counterPaymentKind(total: number, paid: number): "nenhum" | "sinal" | "integral" {
  if (paid < 0 || paid > total) throw Error("O valor pago deve estar entre zero e o total.");
  return paid === 0 ? "nenhum" : paid === total ? "integral" : "sinal";
}
