import { currentUser } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import {
  getUserIdByEmail,
  getUserSessions,
  getUserSessionsStats,
  getMockUserSessions,
  getMockUserSessionsStats,
} from "@/lib/services/sessions.service";
import MySessionsPageClient from "./MySessionsPageClient";

export default async function MySessionsPage() {
  const clerkUser = await currentUser();

  if (!clerkUser) {
    redirect("/sign-in");
  }

  const primaryEmail =
    clerkUser.emailAddresses.find(
      (e) => e.id === clerkUser.primaryEmailAddressId
    )?.emailAddress ?? clerkUser.emailAddresses[0]?.emailAddress;

  let sessions = getMockUserSessions();
  let stats = getMockUserSessionsStats();

  try {
    if (primaryEmail) {
      const userId = await getUserIdByEmail(primaryEmail);
      if (userId !== null) {
        const [fetchedSessions, fetchedStats] = await Promise.all([
          getUserSessions(userId),
          getUserSessionsStats(userId),
        ]);
        sessions = fetchedSessions;
        stats = fetchedStats;
      }
    }
  } catch (error) {
    console.error("[MySessionsPage] Failed to fetch sessions:", error);
    // Fall through to mock data already set above
  }

  return (
    <MySessionsPageClient
      initialSessions={sessions}
      stats={stats}
      userName={clerkUser.firstName ?? "You"}
    />
  );
}
