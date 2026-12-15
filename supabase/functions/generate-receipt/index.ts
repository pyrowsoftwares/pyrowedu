import { corsHeaders, errorResponse, jsonResponse } from "../_shared/cors.ts";
import { requireAuthenticatedUser } from "../_shared/supabase.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const { client } = await requireAuthenticatedUser(req);
    const { payment_id } = await req.json();
    if (!payment_id) {
      return errorResponse("payment_id is required", 400);
    }

    const { data: receipt, error } = await client
      .from("receipts")
      .select(`
        *,
        students(admission_number, first_name, last_name, classes(name), sections(name)),
        invoices(invoice_number, invoice_type, total_amount, paid_amount, balance_amount),
        schools(name, address, phone, email)
      `)
      .eq("payment_id", payment_id)
      .single();

    if (error) {
      return errorResponse(error.message, 404);
    }

    return jsonResponse({ receipt }, 200);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Internal error";
    return errorResponse(msg, msg === "Unauthorized" ? 401 : 500);
  }
});
