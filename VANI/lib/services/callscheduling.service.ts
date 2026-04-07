import { query, queryOne } from "../db";

const startOfWeek = (value = new Date()) => {
  const date = new Date(value);
  const day = date.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  date.setDate(date.getDate() + diff);
  date.setHours(0, 0, 0, 0);
  return date;
};

const endOfWeek = (value = new Date()) => {
  const date = startOfWeek(value);
  date.setDate(date.getDate() + 6);
  date.setHours(23, 59, 59, 999);
  return date;
};

export const getWeeklyScheduledCallSummary = async (referenceDate = new Date()) => {
  const weekStart = startOfWeek(referenceDate);
  const weekEnd = endOfWeek(referenceDate);

  const calls = await query<{ scheduled_time: Date; status: string | null }>(
    `SELECT scheduled_time, status FROM scheduled_calls
     WHERE scheduled_time >= ? AND scheduled_time <= ?
     ORDER BY scheduled_time ASC`,
    weekStart, weekEnd,
  );

  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const summary = days.map((day, index) => ({
    day,
    date: new Date(weekStart.getTime() + index * 24 * 60 * 60 * 1000),
    totalCalls: 0, pendingCalls: 0, initiatedCalls: 0, completedCalls: 0, failedCalls: 0,
  }));

  for (const call of calls) {
    const jsDay = new Date(call.scheduled_time).getDay();
    const index = jsDay === 0 ? 6 : jsDay - 1;
    const slot = summary[index];
    if (!slot) continue;
    slot.totalCalls += 1;
    if (call.status === "pending") slot.pendingCalls += 1;
    if (call.status === "initiated") slot.initiatedCalls += 1;
    if (call.status === "completed") slot.completedCalls += 1;
    if (call.status === "failed") slot.failedCalls += 1;
  }

  return summary;
};

export const getUpcomingScheduledCalls = async (limit = 20) => {
  const now = new Date();
  const calls = await query<{
    id: number; customer_id: number | null; origin_session_id: number | null;
    phone_number: string | null; scheduled_time: Date; reason: string | null;
    status: string | null; created_at: Date | null;
    customer_name: string | null; customer_phone: string | null; customer_loan: string | null;
  }>(
    `SELECT sc.id, sc.customer_id, sc.origin_session_id, sc.phone_number, sc.scheduled_time,
            sc.reason, sc.status, sc.created_at,
            c.name AS customer_name, c.phone_number AS customer_phone, c.loan_account_number AS customer_loan
     FROM scheduled_calls sc
     LEFT JOIN customers c ON c.id = sc.customer_id
     WHERE sc.scheduled_time >= ?
     ORDER BY sc.scheduled_time ASC
     LIMIT ?`,
    now, limit,
  );

  const sessionIds = calls.map((c) => c.origin_session_id).filter(Boolean) as number[];
  let sessionMap: Record<number, unknown> = {};

  if (sessionIds.length > 0) {
    const ph = sessionIds.map(() => "?").join(",");
    const sessions = await query<{
      id: number; domain: string; mode: string; status: string | null; user_id: number | null;
      user_name: string | null; fr_payment_status: string | null; fr_created_at: Date | null;
      a_severity: string | null; a_created_at: Date | null; sa_summary: string | null;
    }>(
      `SELECT s.id, s.domain, s.mode, s.status, s.user_id, u.name AS user_name,
              fr.payment_status AS fr_payment_status, fr.created_at AS fr_created_at,
              a.severity AS a_severity, a.created_at AS a_created_at,
              sa.summary AS sa_summary
       FROM sessions s
       LEFT JOIN users u ON u.id = s.user_id
       LEFT JOIN finance_reports fr ON fr.session_id = s.id
       LEFT JOIN alerts a ON a.session_id = s.id
       LEFT JOIN sentiment_analysis sa ON sa.session_id = s.id
       WHERE s.id IN (${ph})`,
      ...sessionIds,
    );
    for (const s of sessions) {
      sessionMap[s.id] = {
        id: s.id, domain: s.domain, mode: s.mode, status: s.status, user_id: s.user_id,
        users: s.user_id ? { id: s.user_id, name: s.user_name } : null,
        finance_reports: s.fr_payment_status ? [{ payment_status: s.fr_payment_status, created_at: s.fr_created_at }] : [],
        alerts: s.a_severity ? [{ severity: s.a_severity, created_at: s.a_created_at }] : [],
        sentiment_analysis: s.sa_summary ? { summary: s.sa_summary } : null,
      };
    }
  }

  return calls.map((sc) => ({
    id: sc.id,
    customer_id: sc.customer_id,
    origin_session_id: sc.origin_session_id,
    phone_number: sc.phone_number,
    scheduled_time: sc.scheduled_time,
    reason: sc.reason,
    status: sc.status,
    created_at: sc.created_at,
    customers: sc.customer_id ? { id: sc.customer_id, name: sc.customer_name, phone_number: sc.customer_phone, loan_account_number: sc.customer_loan } : null,
    sessions: sc.origin_session_id ? (sessionMap[sc.origin_session_id] ?? null) : null,
  }));
};

export const getPastScheduledCalls = async (limit = 20) => {
  const now = new Date();
  const calls = await query<{
    id: number; customer_id: number | null; origin_session_id: number | null;
    phone_number: string | null; scheduled_time: Date; reason: string | null;
    status: string | null; created_at: Date | null;
    customer_name: string | null; customer_phone: string | null; customer_loan: string | null;
  }>(
    `SELECT sc.id, sc.customer_id, sc.origin_session_id, sc.phone_number, sc.scheduled_time,
            sc.reason, sc.status, sc.created_at,
            c.name AS customer_name, c.phone_number AS customer_phone, c.loan_account_number AS customer_loan
     FROM scheduled_calls sc
     LEFT JOIN customers c ON c.id = sc.customer_id
     WHERE sc.status IN ('completed', 'failed') OR sc.scheduled_time < ?
     ORDER BY sc.scheduled_time DESC
     LIMIT ?`,
    now, limit,
  );

  const sessionIds = calls.map((c) => c.origin_session_id).filter(Boolean) as number[];
  let sessionMap: Record<number, unknown> = {};

  if (sessionIds.length > 0) {
    const ph = sessionIds.map(() => "?").join(",");
    const sessions = await query<{
      id: number; domain: string; mode: string; status: string | null; user_id: number | null;
      user_name: string | null; fr_payment_status: string | null;
      a_severity: string | null;
    }>(
      `SELECT s.id, s.domain, s.mode, s.status, s.user_id, u.name AS user_name,
              fr.payment_status AS fr_payment_status, a.severity AS a_severity
       FROM sessions s
       LEFT JOIN users u ON u.id = s.user_id
       LEFT JOIN finance_reports fr ON fr.session_id = s.id
       LEFT JOIN alerts a ON a.session_id = s.id
       WHERE s.id IN (${ph})`,
      ...sessionIds,
    );
    for (const s of sessions) {
      sessionMap[s.id] = {
        id: s.id, domain: s.domain, mode: s.mode, status: s.status,
        users: s.user_id ? { id: s.user_id, name: s.user_name } : null,
        finance_reports: s.fr_payment_status ? [{ payment_status: s.fr_payment_status }] : [],
        alerts: s.a_severity ? [{ severity: s.a_severity }] : [],
      };
    }
  }

  return calls.map((sc) => ({
    id: sc.id, customer_id: sc.customer_id, origin_session_id: sc.origin_session_id,
    phone_number: sc.phone_number, scheduled_time: sc.scheduled_time, reason: sc.reason,
    status: sc.status, created_at: sc.created_at,
    customers: sc.customer_id ? { id: sc.customer_id, name: sc.customer_name, phone_number: sc.customer_phone, loan_account_number: sc.customer_loan } : null,
    sessions: sc.origin_session_id ? (sessionMap[sc.origin_session_id] ?? null) : null,
  }));
};

export const getScheduledCallById = async (scheduledCallId: number) => {
  const call = await queryOne<{
    id: number; customer_id: number | null; origin_session_id: number | null;
    phone_number: string | null; scheduled_time: Date; reason: string | null;
    status: string | null; created_at: Date | null;
  }>(`SELECT * FROM scheduled_calls WHERE id = ?`, scheduledCallId);

  if (!call) return null;

  const [customer, session] = await Promise.all([
    call.customer_id ? queryOne<{ id: number; name: string; phone_number: string | null; loan_account_number: string | null }>(
      `SELECT id, name, phone_number, loan_account_number FROM customers WHERE id = ?`, call.customer_id) : null,
    call.origin_session_id ? (async () => {
      const s = await queryOne<{ id: number; domain: string; mode: string; status: string | null; user_id: number | null }>(
        `SELECT id, domain, mode, status, user_id FROM sessions WHERE id = ?`, call.origin_session_id);
      if (!s) return null;
      const [users, transcripts, sentiment, finance_reports, alerts] = await Promise.all([
        s.user_id ? queryOne<{ id: number; name: string }>(`SELECT id, name FROM users WHERE id = ?`, s.user_id) : null,
        query(`SELECT * FROM transcripts WHERE session_id = ? ORDER BY timestamp_seconds ASC`, s.id),
        queryOne(`SELECT * FROM sentiment_analysis WHERE session_id = ?`, s.id),
        query(`SELECT * FROM finance_reports WHERE session_id = ? ORDER BY created_at DESC`, s.id),
        query(`SELECT * FROM alerts WHERE session_id = ? ORDER BY created_at DESC`, s.id),
      ]);
      return { ...s, users, transcripts, sentiment_analysis: sentiment, finance_reports, alerts };
    })() : null,
  ]);

  return { ...call, customers: customer, sessions: session };
};

export const getCallsSchedulingPageData = async (referenceDate = new Date()) => {
  const [weekSummary, upcomingCalls, pastCalls] = await Promise.all([
    getWeeklyScheduledCallSummary(referenceDate),
    getUpcomingScheduledCalls(),
    getPastScheduledCalls(),
  ]);
  return { weekSummary, upcomingCalls, pastCalls };
};
