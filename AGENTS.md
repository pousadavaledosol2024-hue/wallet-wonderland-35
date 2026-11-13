<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Dashboard and calendar share React Query options and effect-scoped Realtime subscriptions; one data model keeps occupancy consistent across views.
- Monthly occupancy is embedded in Hospedagem using shared management data and Realtime; the legacy occupancy URL redirects there to avoid duplicate workflows.
- External gallery URLs are account-scoped settings, separate from private uploaded files; saving gallery URLs preserves other site settings, and preview signed URLs are never persisted.
- Site & Galeria fetches current account settings before showing the form, rebases untouched fields on refreshed data, and submits only explicit changes to the existing settings row to prevent stale blank drafts overwriting public-site data.
- Public availability exposes only room identifiers and blocked dates, never guest or payment data; booking conflict prevention runs in the database for every writer. Calendar blocks govern public bookability; room housekeeping status applies only to today, because it describes the room's current state, not future dates.
- External website integration must be verified against its actual deployed code before being reported as connected.
- Configuration and templates are account-scoped; user_roles stores protected roles and account ownership, and privileged account operations verify roles using the authenticated client before importing the admin client.
- External iCal imports use a pure-JavaScript parser, HTTPS provider allowlists, bounded fetches and the sync_ical_feed database reconciliation, run by a managed schedule route and an admin server function (no edge functions); overlapping events are reported, not imported. Exports omit guest information; per-feed links also omit that feed's own echoes.
- Website media uses native private storage with owner-folder write policies; the public site reads only gallery, cover, logo and room-linked photos through the narrow media proxy, never temporary signed URLs.
- Cash operations and order/check-out settlement run as account-authorized database RPCs with register row locks; transactions create one ledger movement and closed-shift receipts are immutable to preserve reconciliation.
- Cash and stock screens share operations query options and effect-scoped subscriptions; stock sectors use the same ingredients and movement model as PDV recipes.
- Stay pricing uses the single browser-safe pricing module; account-scoped tarifas_config owns breakfast bases/default and atomically mirrors them into site_settings for shared quote APIs, Realtime and revision checks. Check-in and both public APIs select the corresponding base before adjustments; legacy breakfast discounts apply only without explicit bases, and existing reservation totals remain unchanged.
- Management item controls use shared CrudActions confirmation dialogs; product removal archives the catalog entry, catalog deletion checks account/admin access, and immutable operational history exposes disabled controls rather than destructive writes.
- Manual unavailability is a reservations row with status 'bloqueio' and a block_reason, so the shared overlap guard, availability blocks, public APIs and iCal exports treat it as occupied without a parallel table; it is not guest occupancy or revenue.
- Reservation contact edits preserve dates and pricing; cancellation retains history and is limited to direct unstarted, unpaid reservations without orders, while imported reservations remain managed by their feed.
- Existing reservation check-in and payment confirmation use account-authorized row-locked RPCs; check-in atomically updates the assigned room and retains dates, totals and the shared availability block, while payment stores only the newly received balance as revenue.
- Public site APIs use a narrow account-scoped snapshot RPC and an HMAC-authorized, service-only booking RPC; signed quotes bind pricing and idempotency, while room locks and existing reservation triggers prevent concurrent overlap.
- Public API contracts and consumption instructions live in docs/public-site-api.md; anonymous responses never include private files, webhooks, arbitrary settings, guest records or payment proofs (the business PIX key is intentionally public).
- The /api compatibility routes recalculate prices and breakfast discounts server-side and reuse the account-scoped booking RPC; payment proofs live in a private bucket referenced by reservations and are opened only by admins through signed URLs.
- HR uses account/admin-authorized server functions, employee-linked read policies and private employee-folder documents; employee links never grant ERP roles, original punches are unrestricted and immutable, and payroll publication preserves preliminary snapshots.
- Schedule constraints run in the shared HR solver and payroll/vacation calculations in browser-safe tested rules; no UI-provided totals are authoritative and regulatory certification is not inferred from PDFs or employee acknowledgments.
- Manager legal attestations (CCT validation account-wide, point/payroll review per competência) live in one account-scoped HR settings entry via the tested compliance module; they only gate the warning banner and never claim certification.
- PDV sales settle through the account-authorized settle_pdv_sale RPC, which recomputes discount, surcharge and cash change from order items; thermal receipts are rendered from the stored order (tested receipt module) and printed via a body-level print root with a measured @page, so reprints match the settled sale.
- The public site is a separate project with its own backend; it reads and writes panel data only through the no-store `/api` routes (plan in docs/site-publico-sincronizacao.md), never shared keys or copied tables, so the panel stays the single source of truth.
- Reservation occupants (adults and children) link to FNRH guest records through the account-scoped reservation_guests table; the titular stays in sync with reservations.guest_id via trigger, and the reservation details dialog lists, links and unlinks occupants client-side under RLS.
- FNRH Digital submission runs server-side after check-in and on manual resend via fnrh.server.ts; the payload layout lives only in the tested src/lib/fnrh.ts adapter (provisional until the official spec), and missing credentials record 'aguardando_credenciais' instead of failing check-in.
