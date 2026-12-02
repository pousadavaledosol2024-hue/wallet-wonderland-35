import { createServerFn } from "@tanstack/react-start";
import { notFound } from "@tanstack/react-router";
import { z } from "zod";
import { guestCancel, guestChange, loadGuestOrder } from "./menu-orders.server";

// Public: the unguessable tracking token from the order confirmation is the guest's only credential.
const token = z.string().uuid();
const line = z.union([
  z.object({ item_id: z.string().uuid(), quantity: z.number().int().min(1).max(50) }).strict(),
  z.object({ product_id: z.string().uuid(), quantity: z.number().int().min(1).max(50) }).strict(),
]);

export const getGuestOrder = createServerFn({ method: "POST" })
  .inputValidator(input => z.object({ token }).parse(input))
  .handler(async ({ data }) => {
    const order = await loadGuestOrder(data.token);
    if (!order) throw notFound();
    return order;
  });

export const changeGuestOrder = createServerFn({ method: "POST" })
  .inputValidator(input => z.object({ token, items: z.array(line).min(1).max(40), notes: z.string().trim().max(400) }).parse(input))
  .handler(({ data }) => guestChange(data.token, data.items, data.notes));

export const cancelGuestOrder = createServerFn({ method: "POST" })
  .inputValidator(input => z.object({ token }).parse(input))
  .handler(({ data }) => guestCancel(data.token));
