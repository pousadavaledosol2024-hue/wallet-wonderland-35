import { isOtaReservation, type OtaReservation } from "@/lib/ota-reservation";
import { isOtaPayment } from "@/lib/payment-methods";

export function checkoutAmounts(reservation: OtaReservation & { total_amount: number; paid_amount: number }, enteredTotal: string, method: string, consumption: number) {
  const needsOtaTotal = reservation.total_amount === 0 && isOtaReservation(reservation);
  const total = needsOtaTotal ? Number(enteredTotal.replace(",", ".")) : reservation.total_amount;
  const valid = Number.isFinite(total) && total >= reservation.paid_amount && (!needsOtaTotal || (total > 0 && total <= 1000000));
  const accommodation = valid ? Math.max(0, Math.round((total - reservation.paid_amount) * 100) / 100) : 0;
  return { needsOtaTotal, total, valid, accommodation, platform: isOtaPayment(method) ? accommodation : 0, counter: (isOtaPayment(method) ? 0 : accommodation) + consumption };
}