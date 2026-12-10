import { Link } from "@tanstack/react-router";
import { ArrowUpRight, BedDouble, CheckCircle2, Wallet } from "lucide-react";
import { torreActivity, torreEventStamp, type ManagementData } from "@/lib/torre-summary";

const KIND_ICON = {
  reserva: BedDouble,
  receita: Wallet,
  despesa: Wallet,
} as const;

const KIND_COLOR = {
  reserva: "#38BDF8",
  receita: "#2AE892",
  despesa: "#F5B544",
} as const;

export function TorreActivity({ data, today }: { data: ManagementData; today: string }) {
  const items = torreActivity(data, 5);
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold text-[#EAF1F9]">Atividade recente</h2>
        <Link to="/financeiro" className="text-sm text-[#2AE892] hover:underline">
          Ver histórico <ArrowUpRight className="inline h-4 w-4" />
        </Link>
      </div>
      <div className="rounded-xl border border-white/10 bg-[#101721] p-2">
        {items.length === 0 ? (
          <p className="px-3 py-6 text-sm text-[#8FA3B8]">
            Nenhuma atividade registrada neste mês.
          </p>
        ) : (
          items.map((item) => {
            const Icon = KIND_ICON[item.kind];
            return (
              <div key={item.id} className="flex items-start gap-3 rounded-lg px-3 py-3">
                <span
                  className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
                  style={{ backgroundColor: `${KIND_COLOR[item.kind]}22` }}
                >
                  <Icon className="h-4 w-4" style={{ color: KIND_COLOR[item.kind] }} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-[#EAF1F9]">{item.title}</span>
                  <span className="block truncate text-xs text-[#8FA3B8]">{item.subtitle}</span>
                </span>
                <span className="shrink-0 text-xs text-[#8FA3B8]">
                  {torreEventStamp(item.at, today)}
                </span>
              </div>
            );
          })
        )}
      </div>
      <div className="flex items-start gap-3 rounded-xl border border-[#2AE892]/40 bg-[#101721] p-4">
        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#2AE892]" />
        <p className="text-sm text-[#EAF1F9]">
          <strong>Você está no controle.</strong>{" "}
          <span className="text-[#8FA3B8]">Ações críticas só avançam com sua aprovação.</span>
        </p>
      </div>
    </section>
  );
}
