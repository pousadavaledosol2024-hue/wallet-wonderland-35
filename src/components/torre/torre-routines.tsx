import { CheckCircle2, ChevronRight } from "lucide-react";
import { torreRoutines, type ManagementData, type TorreHours } from "@/lib/torre-summary";

export function TorreRoutines({
  data,
  today,
  hours,
}: {
  data: ManagementData;
  today: string;
  hours: TorreHours;
}) {
  const routines = torreRoutines(data, today, hours);
  const done = routines.filter((r) => r.done).length;
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold text-[#EAF1F9]">Rotinas de hoje</h2>
        <span className="rounded-full border border-white/10 px-3 py-1 text-xs font-medium text-[#8FA3B8]">
          {done}/{routines.length}
        </span>
      </div>
      <ol className="space-y-1 rounded-xl border border-white/10 bg-[#101721] p-2">
        {routines.map((routine) => (
          <li key={routine.id} className="flex items-center gap-3 rounded-lg px-3 py-3">
            <span className="w-12 shrink-0 text-sm font-semibold text-[#8FA3B8]">
              {routine.time || "—"}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium text-[#EAF1F9]">{routine.title}</span>
              <span className="block truncate text-xs text-[#8FA3B8]">{routine.subtitle}</span>
            </span>
            {routine.done ? (
              <CheckCircle2 className="h-5 w-5 shrink-0 text-[#2AE892]" aria-label="Concluída" />
            ) : (
              <ChevronRight className="h-5 w-5 shrink-0 text-[#8FA3B8]" aria-label="Pendente" />
            )}
          </li>
        ))}
      </ol>
      <p className="text-xs text-[#8FA3B8]">Horário de Brasília · dados do Gestão</p>
    </section>
  );
}
