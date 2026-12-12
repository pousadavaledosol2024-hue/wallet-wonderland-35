import { Link } from "@tanstack/react-router";
import { Banknote, BedDouble, Bot, ShieldCheck, Users, Utensils, Wallet } from "lucide-react";
import { money, plural } from "@/lib/management";
import {
  torreGuestsInHouse,
  torreMonthlyRevenue,
  torreTodayStays,
  type ManagementData,
} from "@/lib/torre-summary";

const NUCLEI = [
  {
    name: "Reservas & Vendas",
    subtitle: "SDR · Cotação",
    color: "#2AE892",
    icon: BedDouble,
    to: "/hospedagem",
  },
  {
    name: "Financeiro & PDV",
    subtitle: "Caixa · Consumo",
    color: "#F5B544",
    icon: Wallet,
    to: "/financeiro",
  },
  {
    name: "Recepção 24h",
    subtitle: "Concierge · FNRH",
    color: "#38BDF8",
    icon: Users,
    to: "/clientes",
  },
  {
    name: "Caixa",
    subtitle: "Turno · Fechamento",
    color: "#A78BFA",
    icon: Banknote,
    to: "/caixa",
  },
  {
    name: "Lanchonete/PDV",
    subtitle: "Pedidos · Consumo",
    color: "#60A5FA",
    icon: Utensils,
    to: "/pdv",
  },
] as const;

export function TorreOrgChart({ data, today }: { data: ManagementData; today: string }) {
  const { arrivals } = torreTodayStays(data.reservations, today);
  const guests = torreGuestsInHouse(data.reservations, today);
  const revenue = torreMonthlyRevenue(data.transactions);
  const counters: Record<(typeof NUCLEI)[number]["name"], string> = {
    "Reservas & Vendas": plural(arrivals.length, "chegada hoje", "chegadas hoje"),
    "Financeiro & PDV": `Recebido ${money.format(revenue)} no mês`,
    "Recepção 24h": plural(guests.guests, "hóspede na pousada", "hóspedes na pousada"),
    Caixa: data.registers.length ? "Aberto" : "Fechado",
    "Lanchonete/PDV": plural(data.orders.length, "comanda aberta", "comandas abertas"),
  };
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold text-[#EAF1F9]">Sua central de agentes</h2>
        <span className="rounded-full border border-[#2AE892]/40 px-3 py-1 text-xs font-medium text-[#2AE892]">
          ● 5 núcleos disponíveis
        </span>
      </div>
      <div className="torre-dots space-y-4 rounded-xl border border-white/10 bg-[#101721] p-4 sm:p-6">
        <p className="text-xs font-semibold tracking-[0.2em] text-[#8FA3B8]">
          ORQUESTRAÇÃO OPERACIONAL
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-[#0B0F18] p-4">
            <ShieldCheck className="h-5 w-5 shrink-0 text-[#2AE892]" />
            <div>
              <p className="font-semibold text-[#EAF1F9]">Gestor / Aprovador</p>
              <p className="text-xs text-[#8FA3B8]">Decisões sob seu controle</p>
            </div>
          </div>
          <div className="flex items-start gap-3 rounded-xl border border-[#2AE892]/60 bg-[#0B0F18] p-4">
            <Bot className="h-5 w-5 shrink-0 text-[#2AE892]" />
            <div>
              <p className="font-semibold text-[#EAF1F9]">Central Operacional IA</p>
              <p className="text-xs text-[#8FA3B8]">Triagem · preparação · conferência</p>
            </div>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {NUCLEI.map((nucleus) => (
            <Link
              key={nucleus.name}
              to={nucleus.to}
              className="rounded-xl border border-white/10 bg-[#0B0F18] p-4 transition-colors hover:border-white/25"
            >
              <nucleus.icon className="h-5 w-5" style={{ color: nucleus.color }} />
              <p className="mt-3 font-semibold" style={{ color: nucleus.color }}>
                {nucleus.name}
              </p>
              <p className="text-xs text-[#8FA3B8]">{nucleus.subtitle}</p>
              <p className="mt-2 text-xs text-[#EAF1F9]">{counters[nucleus.name]}</p>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
