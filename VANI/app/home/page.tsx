import { currentUser } from "@clerk/nextjs/server";
import { getHomePageData } from "@/lib/services/home.service";
import { upsertUserFromClerk } from "@/lib/services/basic.service";
import HomePageClient from "./HomePageClient";

type HomePageData = Awaited<ReturnType<typeof getHomePageData>>;

const fallbackHomePageData: HomePageData = {
  summary: {
    healthcareSessions: 0,
    financeSessions: 0,
    activeAlerts: 0,
    activePrograms: 0,
    pendingCalls: 0,
  },
  recentActivity: [],
  workspaceOptions: {
    healthcare: {
      supportedLanguages: [],
    },
    finance: {
      supportedLanguages: [],
    },
  },
};

const HomePage = async () => {
  let homePageData: HomePageData = fallbackHomePageData;

  // Sync Clerk identity → local users table (silent — never blocks the page)
  try {
    const clerkUser = await currentUser();
    if (clerkUser) {
      const email = clerkUser.emailAddresses[0]?.emailAddress ?? "";
      const name = [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(" ") || email;
      if (email) {
        await upsertUserFromClerk(email, name);
      }
    }
  } catch (err) {
    console.error("[Home] Failed to sync Clerk user to DB:", err);
  }

  try {
    homePageData = await getHomePageData();
  } catch (error) {
    console.error("[Home] Failed to load homepage data, rendering fallback.", error);
  }

  return <HomePageClient data={homePageData} />;
};

export default HomePage;
