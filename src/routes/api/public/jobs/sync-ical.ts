import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/** Scheduled import of channel calendars. Handles up to PER_RUN least recently attempted feeds in parallel so every feed refreshes each run within the scheduler's time budget. */
const PER_RUN = 8;
export const Route = createFileRoute("/api/public/jobs/sync-ical")({ server: { handlers: {
  POST: async ({ request }) => {
    const authFailure = await authenticateCronRequest(request);
    if (authFailure) return authFailure;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: feeds, error } = await supabaseAdmin.from("ical_feeds").select("id,import_url").eq("active", true).neq("import_url", "").order("last_attempted_at", { ascending: true, nullsFirst: true }).limit(PER_RUN);
    if (error) return Response.json({ error: "Não foi possível listar os calendários." }, { status: 503 });
    const ids = (feeds ?? []).map((f) => f.id);
    if (ids.length) await supabaseAdmin.from("ical_feeds").update({ last_attempted_at: new Date().toISOString() }).in("id", ids);
    const { syncFeed } = await import("@/lib/ical-sync.server");
    const results = await Promise.all((feeds ?? []).map(async (feed) => ({ id: feed.id, ...(await syncFeed(supabaseAdmin, feed, undefined, 5_000)) })));
    return Response.json({ synced: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length });
  },
} } });
