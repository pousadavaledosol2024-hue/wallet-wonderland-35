import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const externalInboxOptions = queryOptions({
  queryKey: ["external-fnrh-inbox"],
  queryFn: async () => {
    const { data, error } = await supabase.from("external_fnrh_submissions").select("*").eq("status", "pendente").order("created_at");
    if (error) throw Error("Não foi possível carregar as fichas externas.");
    return data ?? [];
  },
  staleTime: 15000,
  refetchInterval: 60000,
});