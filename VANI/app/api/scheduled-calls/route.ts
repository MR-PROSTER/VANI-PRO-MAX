import { NextRequest, NextResponse } from "next/server";
import { execute, query } from "@/lib/db";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    const {
      phone_number,
      reason,
      recurrence,       // "daily" | "alternate"
      startDate,        // ISO date string "YYYY-MM-DD"
      endDate,          // ISO date string "YYYY-MM-DD"
      scheduledHour,    // 0–23
      scheduledMinute,  // 0–59
      customer_id,      // optional
      patient_id,       // optional
    } = body;

    if (!phone_number || !recurrence || !startDate || !endDate) {
      return NextResponse.json(
        { error: "phone_number, recurrence, startDate and endDate are required" },
        { status: 400 },
      );
    }

    const start = new Date(startDate);
    const end = new Date(endDate);
    if (isNaN(start.getTime()) || isNaN(end.getTime()) || start > end) {
      return NextResponse.json({ error: "Invalid date range" }, { status: 400 });
    }

    const hour = Number(scheduledHour ?? 9);
    const minute = Number(scheduledMinute ?? 0);

    // Build list of scheduled timestamps
    const timestamps: Date[] = [];
    const cursor = new Date(start);
    cursor.setHours(hour, minute, 0, 0);

    while (cursor <= end) {
      timestamps.push(new Date(cursor));
      cursor.setDate(cursor.getDate() + (recurrence === "alternate" ? 2 : 1));
    }

    if (timestamps.length === 0) {
      return NextResponse.json({ error: "No valid dates generated" }, { status: 400 });
    }

    // Insert each scheduled call
    for (const ts of timestamps) {
      await execute(
        `INSERT INTO scheduled_calls
           (customer_id, patient_id, phone_number, scheduled_time, reason, status)
         VALUES (?, ?, ?, ?, ?, 'pending')`,
        customer_id ?? null,
        patient_id ?? null,
        phone_number,
        ts,
        reason ?? null,
      );
    }

    return NextResponse.json({
      success: true,
      scheduledCount: timestamps.length,
      message: `${timestamps.length} call(s) scheduled successfully`,
    });
  } catch (error) {
    console.error("[POST /api/scheduled-calls]", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
