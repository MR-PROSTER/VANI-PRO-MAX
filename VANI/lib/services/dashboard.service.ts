import { query, queryOne } from "../db";
import {
  buildDateRange,
  DashboardDomain,
  DateRangeInput,
} from "./basic.service";

type DashboardFilters = DateRangeInput & {
  domain?: DashboardDomain;
};

const getPreviousRange = ({ start, end }: { start: Date; end: Date }) => {
  const duration = end.getTime() - start.getTime();
  const previousEnd = new Date(start.getTime() - 1);
  const previousStart = new Date(previousEnd.getTime() - duration);
  return { previousStart, previousEnd };
};

const percentageChange = (current: number, previous: number) => {
  if (previous === 0) return current === 0 ? 0 : 100;
  return Number((((current - previous) / previous) * 100).toFixed(1));
};

// Builds domain + date WHERE fragment without prisma
const buildWhere = (domain: DashboardDomain, start: Date, end: Date, alias = "s") => {
  const clauses: string[] = [`${alias}.created_at >= ? AND ${alias}.created_at <= ?`];
  const params: unknown[] = [start, end];
  if (domain !== "all") { clauses.push(`${alias}.domain = ?`); params.push(domain); }
  return { where: clauses.join(" AND "), params };
};

// ─── Overview ────────────────────────────────────────────────────────────────

export const getDashboardOverview = async ({
  domain = "all",
  ...range
}: DashboardFilters = {}) => {
  const { start, end } = buildDateRange(range);
  const { previousStart, previousEnd } = getPreviousRange({ start, end });

  const { where: cur, params: curP } = buildWhere(domain, start, end);
  const { where: prev, params: prevP } = buildWhere(domain, previousStart, previousEnd);

  const [currentCount, previousCount, currentDur, previousDur, sentiment, patientCount, customerCount] =
    await Promise.all([
      queryOne<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM sessions s WHERE ${cur}`, ...curP),
      queryOne<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM sessions s WHERE ${prev}`, ...prevP),
      queryOne<{ avg: string | null }>(`SELECT AVG(duration_seconds) AS avg FROM sessions s WHERE ${cur}`, ...curP),
      queryOne<{ avg: string | null }>(`SELECT AVG(duration_seconds) AS avg FROM sessions s WHERE ${prev}`, ...prevP),
      queryOne<{ avg: string | null }>(
        `SELECT AVG(sa.cooperation_score) AS avg FROM sentiment_analysis sa
         JOIN sessions s ON s.id = sa.session_id WHERE ${cur}`, ...curP),
      queryOne<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM patients`),
      queryOne<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM customers`),
    ]);

  const curSessions = Number(currentCount?.cnt ?? 0);
  const prevSessions = Number(previousCount?.cnt ?? 0);
  const curDur = Number(currentDur?.avg ?? 0);
  const prevDur = Number(previousDur?.avg ?? 0);
  const pCount = Number(patientCount?.cnt ?? 0);
  const cCount = Number(customerCount?.cnt ?? 0);

  return {
    totalSessions: curSessions,
    totalSessionsChange: percentageChange(curSessions, prevSessions),
    averageDurationSeconds: Math.round(curDur),
    averageDurationChange: percentageChange(curDur, prevDur),
    satisfactionScore: Number(((Number(sentiment?.avg ?? 0) / 10) * 5).toFixed(1)),
    totalProfiles: domain === "healthcare" ? pCount : domain === "finance" ? cCount : pCount + cCount,
  };
};

// ─── Sessions Trend ──────────────────────────────────────────────────────────

export const getDashboardSessionsTrend = async ({
  domain = "all",
  ...range
}: DashboardFilters = {}) => {
  const { start, end } = buildDateRange(range);
  const { where, params } = buildWhere(domain, start, end);

  const sessions = await query<{
    created_at: Date | null; domain: string; mode: string; status: string | null; duration_seconds: number | null;
  }>(
    `SELECT created_at, domain, mode, status, duration_seconds FROM sessions s WHERE ${where} ORDER BY created_at ASC`,
    ...params,
  );

  const grouped = new Map<string, {
    date: string; totalSessions: number; healthcareSessions: number; financeSessions: number;
    aiSessions: number; manualSessions: number; durations: number[];
  }>();

  for (const s of sessions) {
    const date = s.created_at ? new Date(s.created_at).toISOString().slice(0, 10) : "unknown";
    const cur = grouped.get(date) ?? { date, totalSessions: 0, healthcareSessions: 0, financeSessions: 0, aiSessions: 0, manualSessions: 0, durations: [] };
    cur.totalSessions += 1;
    if (s.domain === "healthcare") cur.healthcareSessions += 1;
    if (s.domain === "finance") cur.financeSessions += 1;
    if (s.mode === "ai_call") cur.aiSessions += 1;
    if (s.mode === "manual_call" || s.mode === "recording") cur.manualSessions += 1;
    if (s.duration_seconds) cur.durations.push(s.duration_seconds);
    grouped.set(date, cur);
  }

  return [...grouped.values()].map((e) => ({
    date: e.date,
    totalSessions: e.totalSessions,
    healthcareSessions: e.healthcareSessions,
    financeSessions: e.financeSessions,
    aiSessions: e.aiSessions,
    manualSessions: e.manualSessions,
    averageDurationSeconds: e.durations.length > 0
      ? Math.round(e.durations.reduce((s, v) => s + v, 0) / e.durations.length)
      : 0,
  }));
};

// ─── Language Distribution ───────────────────────────────────────────────────

export const getDashboardLanguageDistribution = async ({
  domain = "all",
  ...range
}: DashboardFilters = {}) => {
  const { start, end } = buildDateRange(range);
  const { where, params } = buildWhere(domain, start, end);

  const sessions = await query<{ language_detected: string | null; domain: string }>(
    `SELECT language_detected, domain FROM sessions s WHERE ${where}`,
    ...params,
  );

  const distribution = new Map<string, { language: string; sessions: number; healthcareSessions: number; financeSessions: number }>();

  for (const s of sessions) {
    const language = s.language_detected ?? "unknown";
    const cur = distribution.get(language) ?? { language, sessions: 0, healthcareSessions: 0, financeSessions: 0 };
    cur.sessions += 1;
    if (s.domain === "healthcare") cur.healthcareSessions += 1;
    if (s.domain === "finance") cur.financeSessions += 1;
    distribution.set(language, cur);
  }

  return [...distribution.values()].sort((a, b) => b.sessions - a.sessions);
};

// ─── Sentiment Trend ─────────────────────────────────────────────────────────

export const getDashboardSentimentTrend = async ({
  domain = "all",
  ...range
}: DashboardFilters = {}) => {
  const { start, end } = buildDateRange(range);
  const { where, params } = buildWhere(domain, start, end);

  const rows = await query<{
    overall_sentiment: string | null; stress_level: string | null;
    cooperation_score: number | null; created_at: Date | null;
  }>(
    `SELECT sa.overall_sentiment, sa.stress_level, sa.cooperation_score, sa.created_at
     FROM sentiment_analysis sa JOIN sessions s ON s.id = sa.session_id WHERE ${where} ORDER BY sa.created_at ASC`,
    ...params,
  );

  const stressMap = { low: 1, medium: 2, high: 3 } as const;
  const grouped = new Map<string, {
    date: string; positive: number; neutral: number; negative: number; frustrated: number;
    cooperationValues: number[]; stressValues: number[];
  }>();

  for (const row of rows) {
    const date = row.created_at ? new Date(row.created_at).toISOString().slice(0, 10) : "unknown";
    const cur = grouped.get(date) ?? { date, positive: 0, neutral: 0, negative: 0, frustrated: 0, cooperationValues: [], stressValues: [] };
    if (row.overall_sentiment === "positive") cur.positive += 1;
    else if (row.overall_sentiment === "neutral") cur.neutral += 1;
    else if (row.overall_sentiment === "negative") cur.negative += 1;
    else if (row.overall_sentiment === "frustrated") cur.frustrated += 1;
    if (typeof row.cooperation_score === "number") cur.cooperationValues.push(row.cooperation_score);
    if (row.stress_level && row.stress_level in stressMap) cur.stressValues.push(stressMap[row.stress_level as keyof typeof stressMap]);
    grouped.set(date, cur);
  }

  return [...grouped.values()].map((e) => ({
    date: e.date,
    positive: e.positive, neutral: e.neutral, negative: e.negative, frustrated: e.frustrated,
    averageCooperation: e.cooperationValues.length > 0
      ? Number((e.cooperationValues.reduce((s, v) => s + v, 0) / e.cooperationValues.length).toFixed(1)) : 0,
    averageStressScore: e.stressValues.length > 0
      ? Number((e.stressValues.reduce((s, v) => s + v, 0) / e.stressValues.length).toFixed(1)) : 0,
  }));
};

// ─── Condition Breakdown ─────────────────────────────────────────────────────

export const getDashboardConditionBreakdown = async ({
  ...range
}: DateRangeInput = {}) => {
  const { start, end } = buildDateRange(range);

  const reports = await query<{ severity: string | null; visit_type: string | null; diagnosis: string | null }>(
    `SELECT severity, visit_type, diagnosis FROM healthcare_reports WHERE created_at >= ? AND created_at <= ?`,
    start, end,
  );

  const summary = {
    mild: 0, moderate: 0, severe: 0, firstVisit: 0, followUp: 0, emergency: 0,
    topDiagnoses: new Map<string, number>(),
  };

  for (const r of reports) {
    if (r.severity === "mild") summary.mild += 1;
    else if (r.severity === "moderate") summary.moderate += 1;
    else if (r.severity === "severe") summary.severe += 1;
    if (r.visit_type === "first_visit") summary.firstVisit += 1;
    else if (r.visit_type === "follow_up") summary.followUp += 1;
    else if (r.visit_type === "emergency") summary.emergency += 1;
    if (r.diagnosis) summary.topDiagnoses.set(r.diagnosis, (summary.topDiagnoses.get(r.diagnosis) ?? 0) + 1);
  }

  return {
    severityBreakdown: { mild: summary.mild, moderate: summary.moderate, severe: summary.severe },
    visitTypeBreakdown: { firstVisit: summary.firstVisit, followUp: summary.followUp, emergency: summary.emergency },
    topDiagnoses: [...summary.topDiagnoses.entries()]
      .map(([diagnosis, count]) => ({ diagnosis, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5),
  };
};

// ─── Payment Distribution ─────────────────────────────────────────────────────

export const getDashboardPaymentDistribution = async ({
  ...range
}: DateRangeInput = {}) => {
  const { start, end } = buildDateRange(range);

  const reports = await query<{ payment_status: string | null; amount_paid: string | null; next_action: string | null }>(
    `SELECT payment_status, amount_paid, next_action FROM finance_reports WHERE created_at >= ? AND created_at <= ?`,
    start, end,
  );

  const summary = { paid: 0, unpaid: 0, partial: 0, promised: 0, totalCollected: 0, followUp: 0, legal: 0, resolved: 0, writeOff: 0 };
  for (const r of reports) {
    if (r.payment_status === "paid") summary.paid += 1;
    else if (r.payment_status === "unpaid") summary.unpaid += 1;
    else if (r.payment_status === "partial") summary.partial += 1;
    else if (r.payment_status === "promised") summary.promised += 1;
    summary.totalCollected += Number(r.amount_paid ?? 0);
    if (r.next_action === "write_off") summary.writeOff += 1;
    else if (r.next_action === "follow_up") summary.followUp += 1;
    else if (r.next_action === "legal") summary.legal += 1;
    else if (r.next_action === "resolved") summary.resolved += 1;
  }
  return summary;
};

// ─── Snapshots ───────────────────────────────────────────────────────────────

export const getDashboardSnapshots = async ({
  domain = "all",
  ...range
}: DashboardFilters = {}) => {
  const { start, end } = buildDateRange(range);
  const domainClause = domain === "all" ? "" : `AND domain = ?`;
  const params: unknown[] = domain === "all" ? [start, end] : [start, end, domain];

  return query(
    `SELECT * FROM analytics_snapshots WHERE snapshot_date >= ? AND snapshot_date <= ? ${domainClause} ORDER BY snapshot_date ASC`,
    ...params,
  );
};

// ─── Empty state + Page data ─────────────────────────────────────────────────

export const getEmptyDashboardOverview = () => ({
  totalSessions: 0, totalSessionsChange: 0,
  averageDurationSeconds: 0, averageDurationChange: 0,
  satisfactionScore: 0, totalProfiles: 0,
});

export const getDashboardPageData = async (filters: DashboardFilters = {}) => {
  const [overview, sessionsTrend, languageDistribution, sentimentTrend, conditionBreakdown, paymentDistribution, snapshots] =
    await Promise.all([
      getDashboardOverview(filters),
      getDashboardSessionsTrend(filters),
      getDashboardLanguageDistribution(filters),
      getDashboardSentimentTrend(filters),
      getDashboardConditionBreakdown(filters),
      getDashboardPaymentDistribution(filters),
      getDashboardSnapshots(filters),
    ]);

  return { overview, sessionsTrend, languageDistribution, sentimentTrend, conditionBreakdown, paymentDistribution, snapshots };
};
