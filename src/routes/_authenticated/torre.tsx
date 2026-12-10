import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { AdminHeader } from "@/components/admin-header";
import { TorreActivity } from "@/components/torre/torre-activity";
import { TorreHeader } from "@/components/torre/torre-header";
import { TorreMorning } from "@/components/torre/torre-morning";
import { TorreOrgChart } from "@/components/torre/torre-orgchart";
import { TorreRoutines } from "@/components/torre/torre-routines";
import { configOptions } from "@/lib/admin-config";
import { managementOptions, stayHours, todayISO, useManagementRealtime } from "@/lib/management";

export const Route = createFileRoute("/_authenticated/torre")({
  loader: ({ context }) => context.queryClient.ensureQueryData(managementOptions),
  head: () => ({
    meta: [
      { title: "Torre — Pousada Vale do Sol" },
      {
        name: "description",
        content:
          "Torre de controle da pousada: ocupação, chegadas e saídas de hoje, receita do mês e rotinas do dia.",
      },
      { property: "og:title", content: "Torre — Pousada Vale do Sol" },
      { property: "og:description", content: "Operação da Pousada Vale do Sol em uma só tela." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: TorrePage,
});

/**
 * Torre de controle (v1, somente leitura): o visual da Torre com os dados
 * reais do Gestão. Nenhuma escrita, nenhuma fila de aprovações — só leitura
 * de `managementOptions`, a mesma fonte da Visão Geral.
 */
function TorrePage() {
  const { data } = useSuspenseQuery(managementOptions);
  const connection = useManagementRealtime();
  const { data: config } = useQuery(configOptions);
  /** Check-in/check-out hours come from Site & Galeria settings, never hardcoded. */
  const hours = stayHours(config?.settings as Record<string, string> | undefined);
  const today = todayISO();
  return (
    <div className="torre-dark min-h-screen bg-background text-foreground">
      <AdminHeader />
      <main className="mx-auto max-w-6xl space-y-8 px-4 py-7">
        <TorreHeader data={data} today={today} connection={connection} />
        <TorreOrgChart data={data} today={today} />
        <TorreMorning data={data} today={today} hours={hours} />
        <TorreRoutines data={data} today={today} hours={hours} />
        <TorreActivity data={data} today={today} />
      </main>
    </div>
  );
}
