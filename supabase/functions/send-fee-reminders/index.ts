import { corsHeaders, errorResponse, jsonResponse } from "../_shared/cors.ts";
import { requireAuthenticatedUser } from "../_shared/supabase.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const { client, user } = await requireAuthenticatedUser(req);
    const { title = "Fee Payment Reminder", message } = await req.json();

    const { data: profile } = await client
      .from("user_profiles")
      .select("school_id")
      .eq("id", user.id)
      .single();

    if (!profile?.school_id) {
      return errorResponse("School not found for user", 400);
    }

    // Find students with pending school fees or van fees
    const { data: pendingSchool } = await client
      .from("student_fee_assignments")
      .select("student_id, balance_amount, students(first_name, last_name)")
      .gt("balance_amount", 0);

    const { data: pendingVan } = await client
      .from("van_fee_records")
      .select("student_id, balance_amount, students(first_name, last_name)")
      .gt("balance_amount", 0);

    const studentMap = new Map<string, { name: string; total: number }>();
    for (const row of pendingSchool ?? []) {
      const s = row.students as unknown as { first_name: string; last_name: string } | null;
      const prev = studentMap.get(row.student_id) ?? {
        name: s ? `${s.first_name} ${s.last_name}` : "Student",
        total: 0,
      };
      prev.total += Number(row.balance_amount);
      studentMap.set(row.student_id, prev);
    }
    for (const row of pendingVan ?? []) {
      const s = row.students as unknown as { first_name: string; last_name: string } | null;
      const prev = studentMap.get(row.student_id) ?? {
        name: s ? `${s.first_name} ${s.last_name}` : "Student",
        total: 0,
      };
      prev.total += Number(row.balance_amount);
      studentMap.set(row.student_id, prev);
    }

    if (studentMap.size === 0) {
      return jsonResponse({ sent: 0, message: "No pending fee balances found." }, 200);
    }

    const notificationRows = [
      {
        school_id: profile.school_id,
        target_role: "parent",
        title,
        message:
          message ||
          `Fee payment reminder issued for ${studentMap.size} student(s) with outstanding balances.`,
        category: "fee_reminder",
        created_by: user.id,
      },
    ];

    const { error: insertErr } = await client.from("notifications").insert(notificationRows);
    if (insertErr) {
      return errorResponse(insertErr.message, 400);
    }

    return jsonResponse({
      sent: studentMap.size,
      students: Array.from(studentMap.entries()).map(([id, info]) => ({
        student_id: id,
        name: info.name,
        outstanding: info.total,
      })),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Internal error";
    return errorResponse(msg, msg === "Unauthorized" ? 401 : 500);
  }
});
