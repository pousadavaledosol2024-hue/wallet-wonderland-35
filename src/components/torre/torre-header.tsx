import {
  ArrowDownLeft,
  ArrowUpRight,
  Bot,
  CalendarDays,
  Sparkles,
  Users,
  Wallet,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { money, plural } from "@/lib/management";
import {
  torreMonthlyRevenue,
  torreOccupancy,
  torreTodayStays,
  type ManagementData,
} from "@/lib/torre-summary";

export function TorreHeader({
  data,
  today,
  connection,
}: {
  data: ManagementData;
  today: string;
  connection: string;
}) {
  const occupancy = torreOccupancy(data.rooms);
  const { arrivals, departures } = torreTodayStays(data.reservations, today);
  const revenue = torreMonthlyRevenue(data.transactions);
  const moves = arrivals.length + departures.length;
  const cards = [
    {
      label: "Núcleos disponíveis",
      value: "5 / 5",
      detail: "Atalhos para as seções do Gestão",
      icon: Bot,
      color: "#2AE892",
    },
    {
      label: "Hoje",
      value: String(moves),
      detail:
        moves === 0
          ? "Nenhuma entrada ou saída hoje"
          : `${plural(arrivals.length, "entrada", "entradas")} · ${plural(departures.length, "saída", "saídas")}`,
      icon: CalendarDays,
      color: "#F5B544",
    },
    {
      label: "Ocupação atual",
      value: `${occupancy.percent}%`,
      detail: `${occupancy.occupied} de ${plural(occupancy.total, "suíte ocupada", "suítes ocupadas")}`,
      icon: Users,
      color: "#38BDF8",
    },
    {
      label: "Receita registrada",
      value: money.format(revenue),
      detail: "Recebido no mês · regime de caixa",
      icon: Wallet,
      color: "#2AE892",
    },
  ];
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold tracking-[0.2em] text-[#8FA3B8]">
            POUSADA VALE DO SOL
          </p>
          <h1 className="mt-1 text-3xl font-bold text-[#EAF1F9]">Torre de controle</h1>
          <p className="mt-1 text-sm text-[#8FA3B8]">
            Sua operação conectada. Cada decisão, no lugar certo.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge
            variant="outline"
            className="gap-2 border-[#2AE892]/40 text-[#EAF1F9]"
            title={
              connection === "Ao vivo"
                ? "Sincronização em tempo real ativa — reservas, pedidos e caixa atualizam sozinhos nesta tela."
                : "Sincronização em tempo real reconectando — os dados podem estar desatualizados."
            }
          >
            <span
              className={`h-2 w-2 rounded-full ${connection === "Ao vivo" ? "bg-[#2AE892]" : "bg-[#F5B544]"}`}
            />
            {connection}
          </Badge>
          <Button asChild className="bg-[#2AE892] text-[#0B0F18] hover:bg-[#2AE892]/90">
            <a href="#resumo-da-manha">
              <Sparkles className="mr-2 h-4 w-4" /> Resumo do dia
            </a>
          </Button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {cards.map((card) => (
          <div key={card.label} className="rounded-xl border border-white/10 bg-[#101721] p-4">
            <div className="flex items-start justify-between gap-2">
              <p className="text-sm text-[#8FA3B8]">{card.label}</p>
              <card.icon className="h-4 w-4 shrink-0" style={{ color: card.color }} />
            </div>
            <p className="my-3 break-words text-3xl font-bold text-[#EAF1F9]">{card.value}</p>
            <p className="flex items-center gap-1 text-xs text-[#8FA3B8]">
              {card.label === "Hoje" && arrivals.length > 0 && (
                <ArrowDownLeft className="h-3 w-3 text-[#2AE892]" />
              )}
              {card.label === "Hoje" && departures.length > 0 && (
                <ArrowUpRight className="h-3 w-3 text-[#F5B544]" />
              )}
              {card.detail}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
