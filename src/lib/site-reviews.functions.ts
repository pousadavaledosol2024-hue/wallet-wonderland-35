import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { siteReviewSchema } from "@/lib/site-reviews";

const reviewInput = z.object({
  id: z.string().uuid().optional(),
  autor: siteReviewSchema.shape.autor,
  nota: siteReviewSchema.shape.nota,
  data: siteReviewSchema.shape.data,
  texto: siteReviewSchema.shape.texto,
  fonte: siteReviewSchema.shape.fonte,
  ordem: siteReviewSchema.shape.ordem,
  visivel: siteReviewSchema.shape.visivel,
});

export const listSiteReviews = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data: account } = await context.supabase.rpc("account_owner");
  if (!account) throw Error("Sem permissão.");
  const { data, error } = await context.supabase.from("site_reviews").select("id,autor,nota,data,texto,fonte,ordem,visivel").eq("user_id", account).order("ordem", { ascending: true }).order("data", { ascending: false });
  if (error) throw Error("Não foi possível carregar as avaliações.");
  return data ?? [];
});

export const saveSiteReview = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((data) => reviewInput.parse(data)).handler(async ({ context, data }) => {
  const { data: account } = await context.supabase.rpc("account_owner");
  if (!account) throw Error("Sem permissão.");
  const { id, ...values } = data;
  const result = id
    ? await context.supabase.from("site_reviews").update(values).eq("id", id).eq("user_id", account)
    : await context.supabase.from("site_reviews").insert({ ...values, user_id: account });
  if (result.error) throw Error("Não foi possível salvar a avaliação.");
  return { ok: true };
});

export const deleteSiteReview = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((data) => z.object({ id: z.string().uuid() }).parse(data)).handler(async ({ context, data }) => {
  const { data: account } = await context.supabase.rpc("account_owner");
  if (!account) throw Error("Sem permissão.");
  const { error } = await context.supabase.from("site_reviews").delete().eq("id", data.id).eq("user_id", account);
  if (error) throw Error("Não foi possível excluir a avaliação.");
  return { ok: true };
});
