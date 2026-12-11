import { z } from "zod";

/** Avaliações do Google copiadas para o painel e exibidas no site público. */

export const siteReviewSchema = z.object({
  id: z.string().uuid().optional(),
  autor: z.string().trim().min(1, "Informe o autor da avaliação.").max(120),
  nota: z.number().int("A nota precisa ser um número inteiro.").min(1, "A nota vai de 1 a 5 estrelas.").max(5, "A nota vai de 1 a 5 estrelas."),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data da avaliação."),
  texto: z.string().trim().min(1, "Informe o texto da avaliação.").max(2000),
  fonte: z.string().trim().min(1).max(80).default("Google"),
  ordem: z.number().int().min(0).default(0),
  visivel: z.boolean().default(true),
});

export type SiteReviewInput = z.infer<typeof siteReviewSchema>;
export type SiteReview = Required<Omit<SiteReviewInput, "id">> & { id: string };
export type PublicReview = { id: string; autor: string; nota: number; data: string; texto: string; fonte: string; ordem: number };

/** Contrato público de GET /api/avaliacoes: só os campos que o site exibe. */
export function toPublicReview(review: SiteReview): PublicReview {
  return { id: review.id, autor: review.autor, nota: review.nota, data: review.data, texto: review.texto, fonte: review.fonte, ordem: review.ordem };
}

/** Ordem de exibição no site: menor ordem primeiro; empate, data mais recente. */
export function sortPublicReviews(reviews: PublicReview[]): PublicReview[] {
  return [...reviews].sort((a, b) => a.ordem - b.ordem || (a.data < b.data ? 1 : a.data > b.data ? -1 : 0));
}

/** Só as visíveis, já na ordem do site — a mesma regra do endpoint público. */
export function publicSiteReviews(reviews: SiteReview[]): PublicReview[] {
  return sortPublicReviews(reviews.filter((r) => r.visivel).map(toPublicReview));
}
