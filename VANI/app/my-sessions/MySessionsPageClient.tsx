"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ChevronLeft,
  Search,
  X,
  Activity,
  CheckCircle2,
  Clock,
  Bell,
  BellRing,
  Mic,
  PhoneCall,
  Bot,
  AlertTriangle,
  Calendar,
  Timer,
  Globe,
  FileText,
} from "lucide-react";
import type { UserSession, UserSessionsStats } from "@/lib/services/sessions.service";

interface MySessionsPageClientProps {
  initialSessions: UserSession[];
  stats: UserSessionsStats;
  userName: string;
}

type FilterOption = "All" | "Healthcare" | "Finance" | "Completed" | "Pending Review";

const LANGUAGE_LABELS: Record<string, string> = {
  hi: "Hindi",
  en: "English",
  kn: "Kannada",
  ta: "Tamil",
  te: "Telugu",
  mr: "Marathi",
  bn: "Bengali",
  gu: "Gujarati",
};

const MODE_CONFIG: Record<string, { label: string; icon: React.ReactNode; color: string }> = {
  recording: {
    label: "Recording",
    icon: <Mic size={12} />,
    color: "text-blue-400 bg-blue-500/15 border-blue-500/25",
  },
  ai_call: {
    label: "AI Call",
    icon: <Bot size={12} />,
    color: "text-purple-400 bg-purple-500/15 border-purple-500/25",
  },
  manual_call: {
    label: "Manual Call",
    icon: <PhoneCall size={12} />,
    color: "text-emerald-400 bg-emerald-500/15 border-emerald-500/25",
  },
};

const STATUS_CONFIG: Record<string, { label: string; color: string }> = {
  active: { label: "Active", color: "text-green-400 bg-green-500/15 border-green-500/25" },
  completed: { label: "Completed", color: "text-sky-400 bg-sky-500/15 border-sky-500/25" },
  pending_review: { label: "Pending Review", color: "text-amber-400 bg-amber-500/15 border-amber-500/25" },
  approved: { label: "Approved", color: "text-teal-400 bg-teal-500/15 border-teal-500/25" },
};

function formatDuration(seconds: number | null): string {
  if (!seconds) return "—";
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function SessionCard({ session }: { session: UserSession }) {
  const isHealthcare = session.domain === "healthcare";
  const entityName = session.patientName ?? session.customerName ?? "Anonymous";
  const modeConfig = MODE_CONFIG[session.mode] ?? { label: session.mode, icon: <FileText size={12} />, color: "text-[#9d9d9d] bg-[#1a1a1a] border-[#2c2c2c]" };
  const statusConfig = STATUS_CONFIG[session.status ?? "active"] ?? { label: session.status ?? "Unknown", color: "text-[#9d9d9d] bg-[#1a1a1a] border-[#2c2c2c]" };

  return (
    <div
      className={`group relative rounded-2xl border bg-[#0a0a0a] p-5 transition-all duration-200 hover:bg-[#0f0e10] hover:shadow-lg ${
        session.hasCriticalAlert
          ? "border-red-500/30 hover:border-red-500/50"
          : "border-[#1f1f1f] hover:border-[#2c2c2c]"
      }`}
    >
      {/* Top Row */}
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-2">
          {/* Domain Badge */}
          <span
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold border ${
              isHealthcare
                ? "text-teal-400 bg-teal-500/15 border-teal-500/25"
                : "text-amber-400 bg-amber-500/15 border-amber-500/25"
            }`}
          >
            {isHealthcare ? "Healthcare" : "Finance"}
          </span>
          {/* Mode Badge */}
          <span
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium border ${modeConfig.color}`}
          >
            {modeConfig.icon}
            {modeConfig.label}
          </span>
        </div>

        {/* Alert Indicator */}
        {session.alertCount > 0 && (
          <span
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold border ${
              session.hasCriticalAlert
                ? "text-red-400 bg-red-500/15 border-red-500/25"
                : "text-orange-400 bg-orange-500/15 border-orange-500/25"
            }`}
          >
            {session.hasCriticalAlert ? <AlertTriangle size={11} /> : <Bell size={11} />}
            {session.alertCount}
          </span>
        )}
      </div>

      {/* Entity Name + Session ID */}
      <div className="mb-3">
        <h3 className="text-base font-bold text-white font-oxanium leading-tight">{entityName}</h3>
        <p className="text-xs text-[#5a5a5a] font-mono mt-0.5">Session #{session.id}</p>
      </div>

      {/* Sentiment Summary */}
      {session.sentimentSummary && (
        <p className="text-xs text-[#7a7a7a] font-lexend leading-relaxed mb-3 line-clamp-2">
          {session.sentimentSummary}
        </p>
      )}

      {/* Metadata Row */}
      <div className="flex flex-wrap items-center gap-3 mt-auto pt-3 border-t border-[#161616]">
        {/* Status */}
        <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium border ${statusConfig.color}`}>
          {statusConfig.label}
        </span>

        {/* Duration */}
        {session.duration_seconds && (
          <span className="inline-flex items-center gap-1 text-xs text-[#5a5a5a] font-mono">
            <Timer size={11} />
            {formatDuration(session.duration_seconds)}
          </span>
        )}

        {/* Language */}
        {session.language_detected && (
          <span className="inline-flex items-center gap-1 text-xs text-[#5a5a5a]">
            <Globe size={11} />
            {LANGUAGE_LABELS[session.language_detected] ?? session.language_detected.toUpperCase()}
          </span>
        )}

        {/* Date */}
        <span className="inline-flex items-center gap-1 text-xs text-[#5a5a5a] ml-auto">
          <Calendar size={11} />
          {formatDate(session.created_at)}
        </span>
      </div>
    </div>
  );
}

function SkeletonSessionCard() {
  return (
    <div className="rounded-2xl border border-[#1a1a1a] bg-[#0a0a0a] p-5 animate-pulse">
      <div className="flex items-center gap-2 mb-3">
        <div className="h-6 w-20 rounded-lg bg-[#1a1a1a]" />
        <div className="h-6 w-24 rounded-lg bg-[#1a1a1a]" />
      </div>
      <div className="h-5 w-32 rounded bg-[#1a1a1a] mb-1" />
      <div className="h-3 w-16 rounded bg-[#141414] mb-3" />
      <div className="h-3 w-full rounded bg-[#141414] mb-1" />
      <div className="h-3 w-3/4 rounded bg-[#141414] mb-4" />
      <div className="flex gap-2 pt-3 border-t border-[#161616]">
        <div className="h-5 w-16 rounded-md bg-[#1a1a1a]" />
        <div className="h-5 w-12 rounded bg-[#141414] ml-auto" />
      </div>
    </div>
  );
}

export default function MySessionsPageClient({
  initialSessions,
  stats,
  userName,
}: MySessionsPageClientProps) {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<FilterOption>("All");
  const [loading] = useState(false);

  const filters: FilterOption[] = ["All", "Healthcare", "Finance", "Completed", "Pending Review"];

  const filteredSessions = useMemo(() => {
    return initialSessions.filter((s) => {
      // Search
      const q = searchQuery.toLowerCase();
      const matchesSearch =
        !q ||
        String(s.id).includes(q) ||
        (s.patientName?.toLowerCase().includes(q) ?? false) ||
        (s.customerName?.toLowerCase().includes(q) ?? false) ||
        (s.language_detected?.toLowerCase().includes(q) ?? false) ||
        (s.mode?.toLowerCase().includes(q) ?? false);

      if (!matchesSearch) return false;

      // Filter
      if (activeFilter === "All") return true;
      if (activeFilter === "Healthcare") return s.domain === "healthcare";
      if (activeFilter === "Finance") return s.domain === "finance";
      if (activeFilter === "Completed") return s.status === "completed" || s.status === "approved";
      if (activeFilter === "Pending Review") return s.status === "pending_review";
      return true;
    });
  }, [initialSessions, searchQuery, activeFilter]);

  return (
    <div className="h-[95vh] w-full flex flex-col bg-black font-lexend overflow-y-auto">
      <div className="h-full w-full flex flex-col items-center p-4">

        {/* Page Header */}
        <div className="w-full flex items-start justify-between mb-4">
          <div className="flex flex-col gap-2">
            <button
              onClick={() => router.push("/home")}
              className="w-fit p-2 rounded-lg hover:bg-[#1a1a1a] transition-colors"
            >
              <ChevronLeft size={24} className="text-[#9d9d9d]" />
            </button>
            <div>
              <h1 className="text-2xl font-bold text-white font-oxanium">My Sessions</h1>
              <p className="text-sm text-[#9d9d9d] font-lexend mt-1">
                All recordings and calls by {userName}
              </p>
            </div>
          </div>
        </div>

        {/* Stats Bar */}
        <div className="w-full grid grid-cols-3 gap-4 mb-4">
          <div className="bg-[#0f0e10] rounded-xl p-4 border border-[#1f1f1f] flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#1a1a2e] text-blue-400">
              <Activity size={20} />
            </span>
            <div>
              <div className="text-3xl font-bold text-white font-oxanium">{stats.total}</div>
              <div className="text-xs text-[#9d9d9d] font-mono uppercase mt-0.5">Total Sessions</div>
            </div>
          </div>
          <div className="bg-[#0f0e10] rounded-xl p-4 border border-[#1f1f1f] flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#0d1f18] text-teal-400">
              <CheckCircle2 size={20} />
            </span>
            <div>
              <div className="text-3xl font-bold text-white font-oxanium">{stats.completed}</div>
              <div className="text-xs text-[#9d9d9d] font-mono uppercase mt-0.5">Completed</div>
            </div>
          </div>
          <div className="bg-[#0f0e10] rounded-xl p-4 border border-[#1f1f1f] flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#1f1a0d] text-amber-400">
              <Clock size={20} />
            </span>
            <div>
              <div className="text-3xl font-bold text-white font-oxanium">{stats.pendingReview}</div>
              <div className="text-xs text-[#9d9d9d] font-mono uppercase mt-0.5">Pending Review</div>
            </div>
          </div>
        </div>

        {/* Search + Filter Bar */}
        <div className="w-full flex flex-col gap-3 mb-4">
          {/* Search */}
          <div className="relative">
            <Search
              size={20}
              className="absolute left-4 top-1/2 -translate-y-1/2 text-[#6b6b6b]"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by patient, customer, session ID or language..."
              className="w-full bg-[#0f0e10] border border-[#1f1f1f] rounded-xl pl-12 pr-12 py-3 text-white font-lexend text-sm placeholder-[#6b6b6b] outline-none focus:border-[#2c2c2c] transition-colors"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-4 top-1/2 -translate-y-1/2 text-[#6b6b6b] hover:text-white transition-colors"
              >
                <X size={18} />
              </button>
            )}
          </div>

          {/* Filter Pills */}
          <div className="flex items-center gap-2">
            {filters.map((filter) => (
              <button
                key={filter}
                onClick={() => setActiveFilter(filter)}
                className={`px-4 py-2 rounded-xl text-sm font-semibold transition-all duration-200 ${
                  activeFilter === filter
                    ? "bg-[#2b7fff] text-white shadow-sm"
                    : "bg-[#0f0e10] text-[#9d9d9d] border border-[#1f1f1f] hover:border-[#2c2c2c] hover:text-white"
                }`}
              >
                {filter}
              </button>
            ))}
          </div>
        </div>

        {/* Grid */}
        <div className="w-full flex-1 overflow-y-auto">
          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[...Array(6)].map((_, i) => (
                <SkeletonSessionCard key={i} />
              ))}
            </div>
          ) : filteredSessions.length === 0 ? (
            /* Empty State */
            <div className="w-full flex items-center justify-center py-16">
              <div className="bg-[#0f0e10] border border-[#1f1f1f] rounded-2xl p-12 text-center max-w-md">
                <BellRing size={64} className="text-[#6b6b6b] mx-auto mb-4" />
                <h2 className="text-white font-bold font-oxanium text-xl mb-2">
                  {searchQuery ? "No sessions found" : "No sessions yet"}
                </h2>
                <p className="text-[#6b6b6b] text-sm font-lexend mb-6">
                  {searchQuery
                    ? "Try adjusting your search or filter criteria"
                    : "Start a new recording or AI call to create your first session"}
                </p>
                {!searchQuery && (
                  <button
                    onClick={() => router.push("/voice")}
                    className="w-full py-3 bg-[#2b7fff] hover:bg-[#1e66d4] text-white rounded-xl font-outfit font-semibold transition-all duration-200 hover:scale-[1.02] flex items-center justify-center gap-2"
                  >
                    <Mic size={20} />
                    Start Recording
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mt-4">
              {filteredSessions.map((session) => (
                <SessionCard key={session.id} session={session} />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
