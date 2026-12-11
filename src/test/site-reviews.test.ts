import { describe, it, expect } from "vitest";
import { siteReviewSchema, toPublicReview, sortPublicReviews, publicSiteReviews, type SiteReview } from "@/lib/site-reviews";

const base = { autor: "Maria Silva", nota: 5, data: "2026-12-01", texto: "Lugar maravilhoso!", fonte: "Google", ordem: 0, visivel: true };
const row = (overrides: Partial<SiteReview> = {}): SiteReview => ({ id: "11111111-1111-4111-8111-111111111111", ...base, ...overrides });

describe("Avaliações do site — validação", () => {
  it("aceita uma avaliação válida com os padrões fonte Google e visível", () => {
    const parsed = siteReviewSchema.parse({ autor: "João", nota: 4, data: "2026-11-20", texto: "Ótimo!" });
    expect(parsed.fonte).toBe("Google");
    expect(parsed.visivel).toBe(true);
    expect(parsed.ordem).toBe(0);
  });
  it("rejeita nota 0 e nota 6", () => {
    expect(siteReviewSchema.safeParse({ ...base, nota: 0 }).success).toBe(false);
    expect(siteReviewSchema.safeParse({ ...base, nota: 6 }).success).toBe(false);
    expect(siteReviewSchema.safeParse({ ...base, nota: 4.5 }).success).toBe(false);
  });
  it("aceita as notas de 1 a 5", () => {
    for (const nota of [1, 2, 3, 4, 5]) expect(siteReviewSchema.safeParse({ ...base, nota }).success).toBe(true);
  });
  it("rejeita autor e texto vazios e data fora do formato", () => {
    expect(siteReviewSchema.safeParse({ ...base, autor: "  " }).success).toBe(false);
    expect(siteReviewSchema.safeParse({ ...base, texto: "" }).success).toBe(false);
    expect(siteReviewSchema.safeParse({ ...base, data: "01/12/2026" }).success).toBe(false);
  });
});

describe("Avaliações do site — contrato público de GET /api/avaliacoes", () => {
  it("expõe só os campos do contrato, sem user_id nem visivel", () => {
    expect(toPublicReview(row())).toEqual({ id: "11111111-1111-4111-8111-111111111111", autor: "Maria Silva", nota: 5, data: "2026-12-01", texto: "Lugar maravilhoso!", fonte: "Google", ordem: 0 });
  });
  it("ordena por ordem crescente e desempata pela data mais recente", () => {
    const sorted = sortPublicReviews([
      toPublicReview(row({ id: "22222222-2222-4222-8222-222222222222", ordem: 1, data: "2026-12-05" })),
      toPublicReview(row({ id: "33333333-3333-4333-8333-333333333333", ordem: 0, data: "2026-11-01" })),
      toPublicReview(row({ id: "44444444-4444-4444-8444-444444444444", ordem: 0, data: "2026-12-02" })),
    ]);
    expect(sorted.map(r => r.id)).toEqual(["44444444-4444-4444-8444-444444444444", "33333333-3333-4333-8333-333333333333", "22222222-2222-4222-8222-222222222222"]);
  });
  it("filtra as ocultas e mantém a ordem do site", () => {
    const listed = publicSiteReviews([
      row({ id: "22222222-2222-4222-8222-222222222222", ordem: 1, visivel: false }),
      row({ id: "33333333-3333-4333-8333-333333333333", ordem: 0 }),
    ]);
    expect(listed.map(r => r.id)).toEqual(["33333333-3333-4333-8333-333333333333"]);
  });
});
