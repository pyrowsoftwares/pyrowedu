import { corsHeaders, errorResponse, jsonResponse } from "../_shared/cors.ts";
import { requireAuthenticatedUser } from "../_shared/supabase.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const { client } = await requireAuthenticatedUser(req);
    const body = await req.json();

    const { student_id, school_fee_ids = [], van_fee_ids = [], due_date = null, notes = null } = body;
    if (!student_id) {
      return errorResponse("student_id is required", 400);
    }

    const { data, error } = await client.rpc("rpc_generate_invoice", {
      p_student_id: student_id,
      p_school_fee_ids: school_fee_ids,
      p_van_fee_ids: van_fee_ids,
      p_due_date: due_date,
      p_notes: notes,
    });

    if (error) {
      return errorResponse(error.message, 400);
    }

    return jsonResponse({ invoice: data }, 200);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Internal error";
    return errorResponse(msg, msg === "Unauthorized" ? 401 : 500);
  }
});
