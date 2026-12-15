import { corsHeaders, errorResponse, jsonResponse } from "../_shared/cors.ts";
import { requireAuthenticatedUser } from "../_shared/supabase.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const { client } = await requireAuthenticatedUser(req);
    const { payment_id, amount, reason, refund_method = "bank_transfer" } = await req.json();

    if (!payment_id || !amount || !reason) {
      return errorResponse("payment_id, amount, and reason are required", 400);
    }

    const { data, error } = await client.rpc("rpc_process_refund", {
      p_payment_id: payment_id,
      p_amount: Number(amount),
      p_reason: reason,
      p_refund_method: refund_method,
    });

    if (error) {
      return errorResponse(error.message, 400);
    }

    return jsonResponse({ refund: data }, 200);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Internal error";
    return errorResponse(msg, msg === "Unauthorized" ? 401 : 500);
  }
});
