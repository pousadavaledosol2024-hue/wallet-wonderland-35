import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { WHATSAPP_MOMENTS, isValidWhatsAppPhone, type WhatsAppMoment } from "@/lib/whatsapp";

/**
 * WhatsApp Etapa A (1 clique via wa.me): registra o envio em
 * `whatsapp_outbox` antes de abrir o wa.me. O envio em si acontece no
 * navegador do operador — o painel não confirma a entrega; o registro é
 * "aberto para envio". Idempotência: mesmo momento para a mesma reserva
 * só gera uma linha ativa; um segundo clique devolve a linha existente.
 * Nenhuma função aqui envia mensagem por provedor (isso é a Etapa B).
 */
const momentSchema = z.enum(WHATSAPP_MOMENTS);

export const queueWhatsAppMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z
      .object({
        reservation_id: z.string().uuid(),
        moment: momentSchema,
        template_key: z.string().trim().min(1).max(80),
        phone: z.string().trim().min(10).max(16),
        message: z.string().trim().min(1).max(5000),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    const { data: account } = await context.supabase.rpc("account_owner");
    if (!account) throw Error("Sem permissão.");
    const { data: reservation, error: resError } = await context.supabase
      .from("reservations")
      .select("id,guest_id,guest_phone,status,check_out")
      .eq("id", data.reservation_id)
      .eq("user_id", account)
      .maybeSingle();
    if (resError || !reservation) throw Error("Reserva não encontrada.");
    if (!isValidWhatsAppPhone(data.phone)) throw Error("Telefone inválido.");
    const { data: existing, error: existingError } = await context.supabase
      .from("whatsapp_outbox")
      .select("id,status,created_at,sent_at")
      .eq("user_id", account)
      .eq("reservation_id", data.reservation_id)
      .eq("moment", data.moment)
      .in("status", ["preparado", "enviado"])
      .maybeSingle();
    if (existingError) throw Error("Não foi possível verificar o histórico.");
    if (existing) {
      return { ok: true as const, id: existing.id, duplicate: true, status: existing.status };
    }
    const { data: inserted, error } = await context.supabase
      .from("whatsapp_outbox")
      .insert({
        user_id: account,
        reservation_id: data.reservation_id,
        guest_id: reservation.guest_id,
        moment: data.moment as WhatsAppMoment,
        template_key: data.template_key,
        phone: data.phone.replace(/\D/g, ""),
        message: data.message,
        channel: "wa_me_manual",
        status: "preparado",
      })
      .select("id")
      .single();
    if (error || !inserted) throw Error("Não foi possível registrar o envio.");
    return { ok: true as const, id: inserted.id, duplicate: false, status: "preparado" };
  });

export const markWhatsAppSent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ context, data }) => {
    const { data: account } = await context.supabase.rpc("account_owner");
    if (!account) throw Error("Sem permissão.");
    const { data: updated, error } = await context.supabase
      .from("whatsapp_outbox")
      .update({ status: "enviado", sent_at: new Date().toISOString() })
      .eq("id", data.id)
      .eq("user_id", account)
      .eq("status", "preparado")
      .select("id")
      .single();
    if (error || !updated) throw Error("Não foi possível confirmar o envio.");
    return { ok: true as const };
  });

export const getWhatsAppOutbox = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: account } = await context.supabase.rpc("account_owner");
    if (!account) throw Error("Sem permissão.");
    const { data, error } = await context.supabase
      .from("whatsapp_outbox")
      .select("id,reservation_id,moment,template_key,phone,message,status,created_at,sent_at")
      .eq("user_id", account)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw Error("Não foi possível carregar o histórico.");
    return data ?? [];
  });

/** Telefone e opt-in de marketing por hóspede — o aniversário só pode ir para quem autorizou. */
export const getWhatsAppGuests = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: account } = await context.supabase.rpc("account_owner");
    if (!account) throw Error("Sem permissão.");
    const { data, error } = await context.supabase
      .from("guests")
      .select("id,phone,marketing_opt_in")
      .eq("user_id", account);
    if (error) throw Error("Não foi possível carregar os hóspedes.");
    return data ?? [];
  });
