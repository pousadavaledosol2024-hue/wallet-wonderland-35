import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { externalStaySchema, linkTokenSchema, formattedAddress, withOrigin, type ExternalStay } from "@/lib/external-fnrh";
import { submitFnrh } from "@/lib/fnrh.server";
import type { Json } from "@/integrations/supabase/types";

export const getExternalFnrhLink = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data: account } = await context.supabase.rpc("account_owner");
  if (!account) throw Error("Sem acesso à pousada.");
  let { data: row } = await context.supabase.from("external_fnrh_links").select("token, active").eq("user_id", account).maybeSingle();
  if (!row) {
    const { data: admin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (!admin) throw Error("Peça ao gestor para gerar o primeiro link FNRH.");
    const result = await context.supabase.from("external_fnrh_links").insert({ user_id: account }).select("token, active").single();
    row = result.data;
    if (!row && result.error?.code === "23505") row = (await context.supabase.from("external_fnrh_links").select("token, active").eq("user_id", account).single()).data;
  }
  if (!row?.active) throw Error("Link FNRH indisponível.");
  return { token: row.token };
});

async function publicLink(token: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: link } = await supabaseAdmin.from("external_fnrh_links").select("id, user_id").eq("token", token).eq("active", true).maybeSingle();
  if (!link) throw Error("Link inválido ou desativado. Solicite um novo link à pousada.");
  return { sb: supabaseAdmin, link };
}

export const getExternalFnrh = createServerFn({ method: "POST" })
  .inputValidator(input => z.object({ token: linkTokenSchema, receipt: z.string().uuid().optional() }).strict().parse(input))
  .handler(async ({ data }) => {
    const { sb, link } = await publicLink(data.token);
    const { data: rooms, error } = await sb.from("rooms").select("id, name, capacity").eq("user_id", link.user_id).order("name");
    if (error) throw Error("Não foi possível carregar as acomodações.");
    let saved: { status: string; form: ExternalStay } | null = null;
    if (data.receipt) {
      const { data: row } = await sb.from("external_fnrh_submissions").select("payload, status").eq("link_id", link.id).eq("receipt", data.receipt).maybeSingle();
      if (row) saved = { status: row.status, form: row.payload as unknown as ExternalStay };
    }
    return { rooms: rooms ?? [], saved };
  });

/** Resolves Brazilian postal data server-side; the browser's address is never trusted for IBGE. */
export const findFnrhCep = createServerFn({ method: "POST" })
  .inputValidator(input => z.object({ token: linkTokenSchema, cep: z.string().regex(/^\d{8}$/) }).strict().parse(input))
  .handler(async ({ data }) => {
    await publicLink(data.token);
    return lookup(data.cep);
  });

async function lookup(cep: string) {
  try {
    const response = await fetch(`https://viacep.com.br/ws/${cep}/json/`, { signal: AbortSignal.timeout(6000), cache: "no-store" });
    const body = z.object({ ibge: z.string().regex(/^\d{7}$/), uf: z.string().length(2), localidade: z.string().max(120), logradouro: z.string().max(150), bairro: z.string().max(120) }).parse(await response.json());
    if (!response.ok) throw Error();
    return { ibge: Number(body.ibge), state: body.uf, city: body.localidade, street: body.logradouro, district: body.bairro };
  } catch { throw Error(`CEP ${cep}: não foi possível consultar o endereço. Confira o CEP ou tente novamente.`); }
}

export const saveExternalFnrh = createServerFn({ method: "POST" })
  .inputValidator(input => z.object({ token: linkTokenSchema, receipt: z.string().uuid(), form: externalStaySchema }).strict().parse(input))
  .handler(async ({ data }) => {
    const { sb } = await publicLink(data.token);
    const places = new Map<string, Awaited<ReturnType<typeof lookup>>>();
    for (const person of data.form.people) {
      if (person.address.country !== "BR") continue;
      const cep = person.address.cep.replace(/\D/g, "");
      if (!places.has(cep)) places.set(cep, await lookup(cep));
    }
    const payload = { ...withOrigin(data.form), people: data.form.people.map(p => {
      const place = places.get(p.address.cep.replace(/\D/g, ""));
      const address = place ? { ...p.address, city: place.city, state: place.state, street: p.address.street || place.street, district: p.address.district || place.district, ibge: place.ibge } : p.address;
      return { ...p, address, flatAddress: formattedAddress(address), fnrh_data: { address, previous: p.previous, next: p.next } };
    }) };
    const { data: result, error } = await sb.rpc("receive_external_fnrh", { _token: data.token, _receipt: data.receipt, _payload: payload as unknown as Json });
    if (error) throw Error(error.message.includes("excede") || error.message.includes("Muitas fichas") ? error.message : "Não foi possível receber as fichas. Confira os dados e tente novamente.");
    return z.object({ status: z.string(), receipt: z.string().uuid() }).parse(result);
  });

export const resolveExternalFnrh = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(input => z.object({ id: z.string().uuid(), reservationId: z.string().uuid().nullable(), roomId: z.string().uuid().nullable(), dismiss: z.boolean() }).strict().parse(input))
  .handler(async ({ context, data }) => {
    const { data: id, error } = await context.supabase.rpc("resolve_external_fnrh", { _submission: data.id, ...(data.reservationId ? { _reservation: data.reservationId } : {}), ...(data.roomId ? { _room: data.roomId } : {}), _dismiss: data.dismiss });
    if (error) throw Error(error.message);
    if (id) {
      const { data: r } = await context.supabase.from("reservations").select("user_id, status").eq("id", id).single();
      // Preserve the active rule: before arrival it stays pending; an already checked-in stay sends now.
      if (r?.status === "hospedado") await submitFnrh(context.supabase, r.user_id, id, "checkin").catch(() => null);
    }
    return { id };
  });