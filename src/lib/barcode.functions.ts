import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { barcodeProblem, normalizeBarcode } from "./barcode";
import { lookupBarcodeOnlineServer } from "./barcode.server";

/** Looks up a product description for a barcode in free public product databases (signed-in staff only). */
export const lookupBarcodeOnline = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ barcode: z.string().max(32) }).transform((d) => ({ barcode: normalizeBarcode(d.barcode) })).refine((d) => d.barcode && !barcodeProblem(d.barcode), "Código de barras inválido.").parse(input))
  .handler(async ({ data }) => lookupBarcodeOnlineServer(data.barcode));
