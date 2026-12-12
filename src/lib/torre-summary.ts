import type { Tables } from "@/integrations/supabase/types";
import { maskGuestName } from "./guests";
import {
  blocksDates,
  displayGuestName,
  formatDate,
  isBlock,
  isUnnamedChannelStay,
  money,
  plural,
  type Reservation,
} from "./management";

/**
 * Torre de controle (v1, somente leitura): funções puras sobre os dados já
 * carregados por `managementOptions`. Nenhuma query nova, nenhuma escrita.
 * Os números usam as mesmas definições da Visão Geral e da DRE, para a Torre
 * nunca divergir das telas existentes.
 */
export type ManagementData = {
  rooms: Tables<"rooms">[];
  reservations: Tables<"reservations">[];
  transactions: Tables<"transactions">[];
  orders: Tables<"orders">[];
  ingredients: Tables<"ingredients">[];
  registers: Tables<"cash_registers">[];
};

export type TorreHours = { checkin: string | null; checkout: string | null };

/** Ocupação real das suítes (mesma conta da Visão Geral: quarto com status "ocupado"). */
export function torreOccupancy(rooms: ManagementData["rooms"]) {
  const total = rooms.length;
  const occupied = rooms.filter((r) => r.status === "ocupado").length;
  return { occupied, total, percent: total ? Math.round((occupied / total) * 100) : 0 };
}

/** Entradas e saídas de hoje; bloqueios nunca contam como chegada ou saída. */
export function torreTodayStays(reservations: ManagementData["reservations"], today: string) {
  const active = reservations.filter((r) => blocksDates(r) && !isBlock(r));
  return {
    arrivals: active.filter((r) => r.check_in === today),
    departures: active.filter((r) => r.check_out === today),
  };
}

/** Receita do mês em regime de caixa (mesma definição do "Recebido" da DRE). */
export function torreMonthlyRevenue(transactions: ManagementData["transactions"]) {
  return transactions
    .filter((t) => t.type === "receita" && t.status === "pago")
    .reduce((sum, t) => sum + Number(t.amount), 0);
}

/** Hóspedes na pousada agora (estadias com status "hospedado" cobrindo hoje). */
export function torreGuestsInHouse(reservations: ManagementData["reservations"], today: string) {
  const stays = reservations.filter(
    (r) => r.status === "hospedado" && r.check_in <= today && r.check_out >= today,
  );
  return { stays: stays.length, guests: stays.reduce((sum, r) => sum + (r.guests_count ?? 0), 0) };
}

/** Insumos abaixo do nível mínimo (mesma regra da Visão Geral). */
export function torreLowStock(ingredients: ManagementData["ingredients"]) {
  return ingredients.filter((i) => Number(i.stock_quantity) <= Number(i.min_stock));
}

const timeFmt = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const dateFmt = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
});
const dayFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
/** Hora local (HH:MM) de um instante, no fuso da pousada. */
export const torreClock = (at: Date) => timeFmt.format(at);
/** Carimbo de um evento: hora se for hoje, data se for de outro dia. */
export function torreEventStamp(iso: string, today: string) {
  const at = new Date(iso);
  return Number.isNaN(at.getTime())
    ? ""
    : dayFmt.format(at) === today
      ? timeFmt.format(at)
      : dateFmt.format(at);
}

export type TorreRoutine = {
  id: string;
  time: string;
  title: string;
  subtitle: string;
  done: boolean;
};

/**
 * Nome de hóspede na Torre vai mascarado (LGPD): primeiro nome + iniciais.
 * O rótulo de reserva de canal sem nome não é nome de pessoa e fica como está.
 */
const maskedStayName = (
  r: Pick<Reservation, "guest_name" | "guest_id" | "import_feed_id" | "source" | "status">,
) => (isUnnamedChannelStay(r) ? displayGuestName(r) : maskGuestName(displayGuestName(r)));

const stayNames = (
  stays: Pick<Reservation, "guest_name" | "guest_id" | "import_feed_id" | "source" | "status">[],
) => {
  const names = stays.map(maskedStayName);
  return names.length <= 2
    ? names.join(", ")
    : `${names.slice(0, 2).join(", ")} e mais ${names.length - 2}`;
};

/**
 * Rotinas de hoje, derivadas só de dados reais. Itens sem fonte (campanhas,
 * lembrete de silêncio) não existem aqui. A conferência do caixa só aparece
 * com o caixa aberto; a FNRH só aparece com ficha pendente em estadia
 * hospedada. Horários de check-in/check-out vêm das configurações.
 */
export function torreRoutines(
  data: ManagementData,
  today: string,
  hours: TorreHours,
  now: Date = new Date(),
) {
  const checkinTime = hours.checkin ?? "";
  const checkoutTime = hours.checkout ?? "";
  const nowHHMM = timeFmt.format(now);
  const past = (hhmm: string) => hhmm !== "" && nowHHMM >= hhmm;
  // Cancelada nunca é entrada/saída do dia (mesma regra do cartão "Hoje");
  // finalizada fica, porque marca o check-out já concluído na rotina.
  const staysToday = data.reservations.filter((r) => !isBlock(r) && r.status !== "cancelada");
  const arrivalsToday = staysToday.filter((r) => r.check_in === today);
  const departuresToday = staysToday.filter((r) => r.check_out === today);
  const checkinDone =
    arrivalsToday.length > 0 &&
    arrivalsToday.every((r) => r.status === "hospedado" || r.status === "finalizada");
  const checkoutDone =
    departuresToday.length > 0 &&
    departuresToday.every((r) => r.status === "finalizada");
  const pendingFnrh = data.reservations.filter(
    (r) => r.status === "hospedado" && (r.fnrh_status === "pendente" || r.fnrh_status === "erro"),
  );

  const routines: TorreRoutine[] = [
    {
      id: "resumo",
      time: "07:30",
      title: "Resumo da manhã",
      subtitle: "Números do dia prontos nesta tela",
      done: past("07:30"),
    },
    {
      id: "checkout",
      time: checkoutTime,
      title: "Check-out",
      subtitle:
        departuresToday.length === 0
          ? "Nenhuma saída prevista hoje"
          : `${plural(departuresToday.length, "saída", "saídas")} · ${stayNames(departuresToday)}`,
      done: checkoutDone,
    },
    {
      id: "checkin",
      time: checkinTime,
      title: "Check-in",
      subtitle:
        arrivalsToday.length === 0
          ? "Nenhuma entrada prevista hoje"
          : `${plural(arrivalsToday.length, "entrada", "entradas")} · ${stayNames(arrivalsToday)}`,
      done: checkinDone,
    },
  ];
  if (pendingFnrh.length > 0) {
    routines.push({
      id: "fnrh",
      time: checkinTime,
      title: "FNRH pendente",
      subtitle: plural(
        pendingFnrh.length,
        "hóspede com ficha pendente",
        "hóspedes com ficha pendente",
      ),
      done: false,
    });
  }
  if (data.registers.length > 0) {
    routines.push({
      id: "caixa",
      time: "18:00",
      title: "Fechamento do caixa",
      subtitle: "Caixa aberto — conferir e fechar",
      done: false,
    });
  }
  return routines.sort((a, b) => a.time.localeCompare(b.time));
}

export type TorreActivityItem = {
  id: string;
  kind: "reserva" | "receita" | "despesa";
  title: string;
  subtitle: string;
  at: string;
};

/**
 * Descrição de lançamento pode trazer o nome completo do hóspede
 * (ex.: "Pagamento da reserva — NOME COMPLETO"). Mascara os nomes conhecidos
 * das reservas e, por segurança, um trecho final com cara de nome completo
 * após "—" mesmo quando a reserva não está mais na lista.
 */
const maskActivityDescription = (description: string, knownNames: string[]) => {
  let text = description;
  for (const full of knownNames) {
    if (full.trim().split(/\s+/).length < 2) continue;
    const escaped = full.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    text = text.replace(new RegExp(escaped, "gi"), maskGuestName(full));
  }
  const dash = text.lastIndexOf(" — ");
  if (dash >= 0) {
    const tail = text.slice(dash + 3).trim();
    const words = tail.split(/\s+/).filter(Boolean);
    if (words.length >= 3 && /^[\p{L} .'-]+$/u.test(tail)) {
      text = `${text.slice(0, dash + 3)}${maskGuestName(tail)}`;
    }
  }
  return text;
};

const reservationTitle = (r: ManagementData["reservations"][number]) => {
  const name = maskedStayName(r);
  switch (r.status) {
    case "pre_reserva":
      return `Pré-reserva de ${name} registrada`;
    case "confirmada":
      return `Reserva de ${name} confirmada`;
    case "hospedado":
      return `Check-in de ${name}`;
    case "finalizada":
      return `Estadia de ${name} finalizada`;
    case "cancelada":
      return `Reserva de ${name} cancelada`;
    default:
      return `Reserva de ${name}`;
  }
};

/** Atividade recente: últimos eventos reais com carimbo de tempo (criação da reserva ou do lançamento). */
export function torreActivity(data: ManagementData, limit = 5): TorreActivityItem[] {
  const roomName = (id: string) => data.rooms.find((r) => r.id === id)?.name ?? "Quarto";
  const knownNames = data.reservations.map((r) => r.guest_name ?? "").filter(Boolean);
  const events: TorreActivityItem[] = [];
  for (const r of data.reservations) {
    if (isBlock(r)) continue;
    events.push({
      id: `res-${r.id}`,
      kind: "reserva",
      title: reservationTitle(r),
      subtitle: `${roomName(r.room_id)} · ${formatDate(r.check_in)} → ${formatDate(r.check_out)}`,
      at: r.created_at,
    });
  }
  for (const t of data.transactions) {
    events.push({
      id: `tx-${t.id}`,
      kind: t.type === "receita" ? "receita" : "despesa",
      title:
        t.type === "receita"
          ? `Recebimento registrado — ${money.format(Number(t.amount))}`
          : `Pagamento registrado — ${money.format(Number(t.amount))}`,
      subtitle: maskActivityDescription(t.description, knownNames),
      at: t.created_at,
    });
  }
  return events
    .filter((e) => e.at && !Number.isNaN(new Date(e.at).getTime()))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, limit);
}
