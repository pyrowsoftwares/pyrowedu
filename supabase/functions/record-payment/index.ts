import { corsHeaders, errorResponse, jsonResponse } from "../_shared/cors.ts";
import { requireAuthenticatedUser } from "../_shared/supabase.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const { client } = await requireAuthenticatedUser(req);
    const body = await req.json();

    const {
      student_id,
      invoice_id = null,
      amount,
      payment_method = "cash",
      reference_number = null,
      idempotency_key,
      notes = null,
      school_fee_id = null,
      van_fee_id = null,
    } = body;

    if (!student_id || !amount || Number(amount) <= 0) {
      return errorResponse("Valid student_id and positive amount are required", 400);
    }
    if (!idempotency_key) {
      return errorResponse("idempotency_key is required for payment safety", 400);
    }

    const { data, error } = await client.rpc("rpc_record_payment", {
      p_student_id: student_id,
      p_invoice_id: invoice_id,
      p_amount: Number(amount),
      p_payment_method: payment_method,
      p_reference_number: reference_number,
      p_idempotency_key: idempotency_key,
      p_notes: notes,
      p_school_fee_id: school_fee_id,
      p_van_fee_id: van_fee_id,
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
