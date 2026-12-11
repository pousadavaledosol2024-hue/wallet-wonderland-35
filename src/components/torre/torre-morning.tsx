import { AlertTriangle, Banknote, BedDouble, CalendarDays, Wallet } from "lucide-react";
import { formatDate, money, plural } from "@/lib/management";
import {
  torreGuestsInHouse,
  torreLowStock,
  torreMonthlyRevenue,
  torreTodayStays,
  type ManagementData,
  type TorreHours,
} from "@/lib/torre-summary";

export function TorreMorning({
  data,
  today,
  hours,
}: {
  data: ManagementData;
  today: string;
  hours: TorreHours;
}) {
  const { arrivals, departures } = torreTodayStays(data.reservations, today);
  const guests = torreGuestsInHouse(data.reservations, today);
  const revenue = torreMonthlyRevenue(data.transactions);
  const lowStock = torreLowStock(data.ingredients);
  const lines = [
    {
      icon: BedDouble,
      text: `${plural(guests.guests, "hóspede na pousada", "hóspedes na pousada")} · ${plural(guests.stays, "estadia", "estadias")}`,
    },
    {
      icon: CalendarDays,
      text:
        `${plural(arrivals.length, "entrada", "entradas")} hoje` +
        (hours.checkin ? ` a partir das ${hours.checkin}` : "") +
        ` · ${plural(departures.length, "saída", "saídas")} hoje` +
        (hours.checkout ? ` até ${hours.checkout}` : ""),
    },
    {
      icon: Banknote,
      text: data.registers.length ? "Caixa aberto" : "Caixa fechado",
    },
    {
      icon: Wallet,
      text: `${money.format(revenue)} recebido no mês`,
    },
  ];
  return (
    <section
      id="resumo-da-manha"
      className="scroll-mt-4 space-y-4 rounded-xl border border-white/10 bg-[#101721] p-4 sm:p-6"
    >
      <div>
        <h2 className="text-xl font-bold text-[#EAF1F9]">Resumo da manhã</h2>
        <p className="mt-1 text-xs text-[#8FA3B8]">
          {formatDate(today)} · gerado a partir dos dados do Gestão
        </p>
      </div>
      <ul className="space-y-3">
        {lines.map((line) => (
          <li key={line.text} className="flex items-start gap-3 text-sm text-[#EAF1F9]">
            <line.icon className="mt-0.5 h-4 w-4 shrink-0 text-[#2AE892]" />
            <span>{line.text}</span>
          </li>
        ))}
        <li className="flex items-start gap-3 text-sm text-[#EAF1F9]">
          <AlertTriangle
            className={`mt-0.5 h-4 w-4 shrink-0 ${lowStock.length ? "text-[#F5B544]" : "text-[#2AE892]"}`}
          />
          <span>
            {lowStock.length
              ? `${plural(lowStock.length, "insumo abaixo do mínimo", "insumos abaixo do mínimo")}: ${lowStock.map((i) => i.name).join(", ")}`
              : "Nenhum insumo abaixo do nível mínimo."}
          </span>
        </li>
      </ul>
    </section>
  );
}
