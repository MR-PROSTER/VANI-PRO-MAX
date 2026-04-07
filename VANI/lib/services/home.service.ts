import { query, queryOne } from "../db";

export const getHomeWorkspaceSummary = async () => {
  const [healthcareSessions, financeSessions, activeAlerts, activePrograms, pendingCalls] =
    await Promise.all([
      queryOne<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM sessions WHERE domain = 'healthcare'`),
      queryOne<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM sessions WHERE domain = 'finance'`),
      queryOne<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM alerts WHERE acknowledged_at IS NULL`),
      queryOne<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM monitoring_programs WHERE status = 'active'`),
      queryOne<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM scheduled_calls WHERE status = 'pending'`),
    ]);

  return {
    healthcareSessions: Number(healthcareSessions?.cnt ?? 0),
    financeSessions: Number(financeSessions?.cnt ?? 0),
    activeAlerts: Number(activeAlerts?.cnt ?? 0),
    activePrograms: Number(activePrograms?.cnt ?? 0),
    pendingCalls: Number(pendingCalls?.cnt ?? 0),
  };
};

export const getHomeRecentActivity = async (limit = 8) => {
  const activities = await query<{
    id: number; domain: string; mode: string; status: string | null;
    user_id: number | null; patient_id: number | null; customer_id: number | null;
    created_at: Date | null;
    // joined
    user_name: string | null; user_email: string | null;
    patient_name: string | null;
    customer_name: string | null; customer_outstanding: string | null;
  }>(
    `SELECT s.id, s.domain, s.mode, s.status, s.user_id, s.patient_id, s.customer_id, s.created_at,
            u.name AS user_name, u.email AS user_email,
            p.name AS patient_name,
            c.name AS customer_name, c.outstanding_amount AS customer_outstanding
     FROM sessions s
     LEFT JOIN users u ON u.id = s.user_id
     LEFT JOIN patients p ON p.id = s.patient_id
     LEFT JOIN customers c ON c.id = s.customer_id
     ORDER BY s.created_at DESC
     LIMIT ?`,
    limit,
  );

  const sessionIds = activities.map((a) => a.id);
  if (sessionIds.length === 0) return [];

  const ph = sessionIds.map(() => "?").join(",");
  const [alertRows, callRows] = await Promise.all([
    query<{ session_id: number; id: number; alert_type: string | null; severity: string | null; created_at: Date | null }>(
      `SELECT session_id, id, alert_type, severity, created_at FROM alerts
       WHERE session_id IN (${ph}) ORDER BY created_at DESC`, ...sessionIds),
    query<{ session_id: number | null; id: number; scheduled_time: Date; status: string | null }>(
      `SELECT origin_session_id AS session_id, id, scheduled_time, status FROM scheduled_calls
       WHERE origin_session_id IN (${ph}) ORDER BY scheduled_time ASC`, ...sessionIds),
  ]);

  return activities.map((a) => ({
    id: a.id,
    domain: a.domain,
    mode: a.mode,
    status: a.status,
    user_id: a.user_id,
    patient_id: a.patient_id,
    customer_id: a.customer_id,
    created_at: a.created_at,
    users: a.user_id ? { id: a.user_id, name: a.user_name, email: a.user_email } : null,
    patients: a.patient_id ? { id: a.patient_id, name: a.patient_name } : null,
    customers: a.customer_id
      ? { id: a.customer_id, name: a.customer_name, outstanding_amount: a.customer_outstanding !== null ? Number(a.customer_outstanding) : null }
      : null,
    alerts: alertRows.filter((r) => r.session_id === a.id).slice(0, 1),
    scheduled_calls: callRows.filter((r) => r.session_id === a.id).slice(0, 1),
  }));
};

export const getWorkspaceOptions = async () => {
  const [healthcareLanguages, financeLanguages] = await Promise.all([
    query<{ language_detected: string | null }>(
      `SELECT DISTINCT language_detected FROM sessions WHERE domain = 'healthcare' AND language_detected IS NOT NULL`),
    query<{ language_detected: string | null }>(
      `SELECT DISTINCT language_detected FROM sessions WHERE domain = 'finance' AND language_detected IS NOT NULL`),
  ]);

  return {
    healthcare: {
      supportedLanguages: healthcareLanguages.map((r) => r.language_detected).filter(Boolean) as string[],
    },
    finance: {
      supportedLanguages: financeLanguages.map((r) => r.language_detected).filter(Boolean) as string[],
    },
  };
};

export const getHomePageData = async () => {
  const [summary, recentActivity, workspaceOptions] = await Promise.all([
    getHomeWorkspaceSummary(),
    getHomeRecentActivity(),
    getWorkspaceOptions(),
  ]);
  return { summary, recentActivity, workspaceOptions };
};
