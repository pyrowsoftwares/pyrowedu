import { corsHeaders, errorResponse, jsonResponse } from "../_shared/cors.ts";
import { requireAuthenticatedUser } from "../_shared/supabase.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const { client } = await requireAuthenticatedUser(req);
    const { month, year, due_date = null } = await req.json();

    if (!month || !year || month < 1 || month > 12) {
      return errorResponse("Valid month (1-12) and year are required", 400);
    }

    const { data, error } = await client.rpc("rpc_generate_monthly_van_fees", {
      p_month: Number(month),
      p_year: Number(year),
      p_due_date: due_date,
    });

    if (error) {
      return errorResponse(error.message, 400);
    }

    return jsonResponse(data, 200);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Internal error";
    return errorResponse(msg, msg === "Unauthorized" ? 401 : 500);
  }
});
