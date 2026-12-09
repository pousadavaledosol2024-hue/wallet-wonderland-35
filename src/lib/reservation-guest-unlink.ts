/**
 * Desvincular um hóspede de uma reserva (regras puras, sem acesso a banco).
 *
 * Por que a forma do update importa: o trigger `link_reservation_guest`
 * dispara em UPDATE de guest_name/guest_document/guest_email/guest_phone e
 * religaria um hóspede a partir dos campos digitados (documento ou e-mail).
 * Por isso, ao desvincular o titular SEM sucessor, o update toca SOMENTE
 * `guest_id` (para null): o trigger de vínculo não dispara e o trigger
 * `sync_reservation_primary_guest` apaga a linha primária antiga.
 * Com sucessor que tenha documento ou e-mail, os campos digitados são
 * sincronizados com os dados dele, para o trigger de vínculo encontrar o
 * sucessor (e não o hóspede removido). Com sucessor sem documento nem
 * e-mail, só `guest_id` muda — sincronizar o nome criaria um cadastro
 * duplicado no trigger. O cadastro do hóspede removido nunca é apagado.
 */

export type UnlinkLink = {
  id: string;
  guest_id: string;
  is_primary: boolean;
  created_at: string;
};

export type UnlinkGuestIdentity = {
  full_name: string;
  document: string | null;
  phone: string | null;
  email: string | null;
};

export type UnlinkUpdate =
  | { kind: "link"; linkId: string; promotedName: null }
  | {
      kind: "primary";
      guestId: string | null;
      /** Campos digitados só são sincronizados quando há sucessor com documento ou e-mail. */
      guestName?: string;
      guestDocument?: string | null;
      guestPhone?: string | null;
      guestEmail?: string | null;
      promotedName: string | null;
    };

export type UnlinkableReservation = {
  status: string;
  import_feed_id?: string | null;
};

/**
 * O titular só pode ser desvinculado antes do check-in (pre_reserva ou
 * confirmada); depois do check-in a FNRH já foi enviada com ele. A reserva
 * pode ser direta OU importada do canal: o desvincular só mexe no vínculo
 * local (reservations.guest_id / reservation_guests) e não altera os dados
 * do canal — exceção deliberada à regra "imported reservations remain
 * managed by their feed" (AGENTS.md), decidida pelo usuário para corrigir
 * um titular errado numa reserva importada. Por isso `import_feed_id` não
 * entra na decisão: importada e direta seguem a mesma regra de status.
 */
export function canUnlinkGuest(reservation: UnlinkableReservation): boolean {
  return ["pre_reserva", "confirmada"].includes(reservation.status);
}

/** O primeiro outro hóspede vinculado, pelo mais antigo; null quando não há. */
export function pickUnlinkSuccessor(
  links: UnlinkLink[],
  removedGuestId: string,
): UnlinkLink | null {
  const remaining = links
    .filter((l) => l.guest_id !== removedGuestId)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  return remaining[0] ?? null;
}

/**
 * Decide o que o desvincular deve alterar. Retorna null quando o hóspede
 * não está vinculado à reserva. Nunca descreve apagar o cadastro do
 * hóspede (`guests`): só a linha de vínculo (`reservation_guests`) ou a
 * coluna `guest_id` da reserva. `successorGuest` é o cadastro do sucessor
 * escolhido por `pickUnlinkSuccessor` (null quando não há sucessor).
 */
export function buildUnlinkUpdate(
  links: UnlinkLink[],
  removedGuestId: string,
  successorGuest: UnlinkGuestIdentity | null,
): UnlinkUpdate | null {
  const link = links.find((l) => l.guest_id === removedGuestId);
  if (!link) return null;
  if (!link.is_primary) return { kind: "link", linkId: link.id, promotedName: null };
  const successor = pickUnlinkSuccessor(links, removedGuestId);
  if (!successor) return { kind: "primary", guestId: null, promotedName: null };
  const hasIdentity = Boolean(successorGuest?.document?.trim() || successorGuest?.email?.trim());
  if (!hasIdentity || !successorGuest) {
    return {
      kind: "primary",
      guestId: successor.guest_id,
      promotedName: successorGuest?.full_name ?? null,
    };
  }
  return {
    kind: "primary",
    guestId: successor.guest_id,
    guestName: successorGuest.full_name,
    guestDocument: successorGuest.document,
    guestPhone: successorGuest.phone,
    guestEmail: successorGuest.email,
    promotedName: successorGuest.full_name,
  };
}
