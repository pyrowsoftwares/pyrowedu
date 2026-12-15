import { corsHeaders, errorResponse, jsonResponse } from "../_shared/cors.ts";
import { requireAuthenticatedUser } from "../_shared/supabase.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const { client } = await requireAuthenticatedUser(req);
    const { start_date, end_date } = await req.json();

    let paymentQuery = client
      .from("payments")
      .select("amount, payment_method, status, payment_date")
      .eq("status", "completed");

    if (start_date) paymentQuery = paymentQuery.gte("payment_date", start_date);
    if (end_date) paymentQuery = paymentQuery.lte("payment_date", end_date);

    const [{ data: payments }, { data: schoolFees }, { data: vanFees }] = await Promise.all([
      paymentQuery,
      client.from("student_fee_assignments").select("net_amount, paid_amount, balance_amount"),
      client.from("van_fee_records").select("net_amount, paid_amount, balance_amount"),
    ]);

    const totalCollected = (payments ?? []).reduce((acc, p) => acc + Number(p.amount), 0);
    const schoolFeeCollected = (schoolFees ?? []).reduce((acc, f) => acc + Number(f.paid_amount), 0);
    const schoolFeePending = (schoolFees ?? []).reduce((acc, f) => acc + Number(f.balance_amount), 0);
    const vanFeeCollected = (vanFees ?? []).reduce((acc, f) => acc + Number(f.paid_amount), 0);
    const vanFeePending = (vanFees ?? []).reduce((acc, f) => acc + Number(f.balance_amount), 0);

    const byMethod: Record<string, number> = {};
    for (const p of payments ?? []) {
      byMethod[p.payment_method] = (byMethod[p.payment_method] ?? 0) + Number(p.amount);
    }

    return jsonResponse({
      summary: {
        total_collected: totalCollected,
        school_fee_collected: schoolFeeCollected,
        school_fee_pending: schoolFeePending,
        van_fee_collected: vanFeeCollected,
        van_fee_pending: vanFeePending,
        total_pending: schoolFeePending + vanFeePending,
        by_payment_method: byMethod,
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Internal error";
    return errorResponse(msg, msg === "Unauthorized" ? 401 : 500);
  }
});
