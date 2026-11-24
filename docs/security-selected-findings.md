# Selected security fixes — 24 November 2026

## Rules

- Public bookings must not change somebody else's saved guest identity, even when the visitor supplies a known e-mail or document.
- Guest-room charges require authority over the stay or explicit staff approval.
- Administrators must not approve changes to their own salary or payroll without independent authorization.
- Existing paid, closed and sent records remain unchanged; no historical backfill is performed.

## Checked paths

Each entry below was inspected in source or exercised. This review is limited to the four findings selected by the user.

| Path | Result |
| --- | --- |
| Public compatibility booking `/api/reservas` | Fixed: no shared guest enrichment; submitted details are written to its reservation's occupant snapshot. |
| Signed booking `/api/public/reservations` and `create_public_pre_reservation` | Both use the fixed guest-linking trigger; a signed stay quote does not prove ownership of a guest identity. |
| `link_reservation_guest` | Public matches only link. Shared identity updates require an authenticated staff account matching the reservation account. |
| `sync_reservation_primary_guest` | Public bookings get isolated snapshots; contact/document re-linking keeps the correct occupant association. Sent snapshots are preserved. |
| Manual check-in, counter reservations and contact management | Their authenticated account clients remain allowed to edit shared guest records. Reception edits were exercised against the running app. |
| Reservation occupant reads and government transmission | Prefer the reservation snapshot; already sent government protocols remain unchanged. Transmission regression tests use mocked government responses. |
| Clients/FNRH administration | Direct account-scoped staff edits remain governed by existing row policies; no permission changes. |
| External FNRH intake and resolution | Uses reservation-scoped snapshots and existing account-authorized reconciliation; matched guest records are not overwritten by intake. |
| Automatic iCal job and guest-linking trigger import branch | Imported reservations do not update the shared guest registry; scheduling remains unchanged. |
| Public company registration `/api/empresas` | Existing employee guests are skipped, not overwritten. |
| Legacy token pre-check-in and company employee form `/api/empresa/$token` | Separate paths can still write shared identity. Not changed under the user's four-finding-only limit; require additional scope approval. New public-booking snapshots avoid the legacy shared-write branch for newly created stays. |
| Public menu `/api/cardapio`, kitchen orders, point-of-sale and stay checkout | Identified the selected room-charge path. Awaiting approval before requiring staff approval; no change to existing or closed orders. |
| HR employee form, access linking and `saveEmployee` | Identified the selected self-salary path. Awaiting approval for independent-administrator authorization; existing roles and salaries remain unchanged. |
| HR payroll form, `closePayroll`, shared calculation and employee portal | Identified the selected self-payroll path. Awaiting approval; published payroll, adjustments and employee access remain unchanged. |

## Verification

- Guest identity regression tests exercise account/reservation-scoped writes and reject missing links or failed writes.
- Database regression checks use disposable fixtures in a rolled-back transaction: public matches preserve shared identity, submitted snapshots exclude private data, R$287.90 is preserved and sent snapshots remain unchanged.
- Reception edits were checked using an authenticated app session. No test data was transmitted to the government or to the configured notification service.
- Only the corrected selected finding is marked fixed. All other selected or unselected findings remain active and unignored.
- Publication is still required for the changed public booking handler to reach the live domain.