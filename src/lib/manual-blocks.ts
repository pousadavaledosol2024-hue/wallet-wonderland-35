import { z } from "zod";

/** Reasons for manual unavailability; stored as stable codes, shown with these labels. */
export const blockReasons = { uso_proprio: "Uso próprio", proprietario: "Bloqueio de proprietário", manutencao: "Manutenção", outros: "Outros" } as const;
export type BlockReason = keyof typeof blockReasons;
const iso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.").refine((v) => { const d = new Date(`${v}T00:00:00Z`); return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === v; }, "Data inválida.");
export const manualBlockSchema = z.object({
  id: z.string().uuid().optional(),
  room_id: z.string().uuid("Selecione a acomodação."),
  check_in: iso,
  check_out: iso,
  reason: z.enum(Object.keys(blockReasons) as [BlockReason, ...BlockReason[]], { message: "Selecione o motivo." }),
  notes: z.string().trim().max(500).default(""),
}).superRefine((v, ctx) => {
  const nights = (Date.parse(v.check_out) - Date.parse(v.check_in)) / 86400000;
  if (nights < 1) ctx.addIssue({ code: "custom", path: ["check_out"], message: "A data final deve ser depois da data inicial." });
  if (nights > 730) ctx.addIssue({ code: "custom", path: ["check_out"], message: "O bloqueio pode ter no máximo 2 anos." });
  if (v.reason === "outros" && !v.notes) ctx.addIssue({ code: "custom", path: ["notes"], message: "Descreva o motivo quando escolher Outros." });
});
export type ManualBlockInput = z.input<typeof manualBlockSchema>;
export const blockTitle = (reason: string | null | undefined) => `Indisponível · ${blockReasons[(reason ?? "outros") as BlockReason] ?? "Outros"}`;
