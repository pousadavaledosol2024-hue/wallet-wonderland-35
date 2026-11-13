import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { submitFnrh } from "@/lib/fnrh.server";

export const resendFnrh = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(input => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { data: account } = await context.supabase.rpc("account_owner");
    if (!account) throw Error("Sem permissão.");
    return submitFnrh(context.supabase, account, data.id, "manual");
  });
