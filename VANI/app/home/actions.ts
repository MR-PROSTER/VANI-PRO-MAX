"use server";

import { currentUser } from "@clerk/nextjs/server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { updateUserRole } from "@/lib/services/basic.service";

export async function selectDomain(domain: "healthcare" | "finance") {
  // Persist role choice to the local DB
  try {
    const clerkUser = await currentUser();
    if (clerkUser) {
      const email = clerkUser.emailAddresses[0]?.emailAddress ?? "";
      if (email) {
        const role = domain === "healthcare" ? "doctor" : "bank_agent";
        await updateUserRole(email, role);
      }
    }
  } catch (err) {
    console.error("[selectDomain] Failed to update user role:", err);
  }

  const cookieStore = await cookies();
  cookieStore.set("selected_domain", domain, {
    maxAge: 60 * 60 * 24 * 30, // 30 days
    path: "/",
  });
  redirect("/sessions");
}
