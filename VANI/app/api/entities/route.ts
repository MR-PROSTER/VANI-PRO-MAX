import { NextRequest, NextResponse } from "next/server";
import { getPatients, getCustomers, getMockPatients, getMockCustomers } from "@/lib/services/sessions.service";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const domain = searchParams.get("domain") as "healthcare" | "finance" | null;

  if (!domain || (domain !== "healthcare" && domain !== "finance")) {
    return NextResponse.json({ error: "Invalid domain" }, { status: 400 });
  }

  try {
    const data = domain === "healthcare" ? await getPatients() : await getCustomers();
    return NextResponse.json({ data });
  } catch (error) {
    console.error("[/api/entities] DB error, falling back to mock:", error);
    const fallback = domain === "healthcare" ? getMockPatients() : getMockCustomers();
    return NextResponse.json({ data: fallback });
  }
}
