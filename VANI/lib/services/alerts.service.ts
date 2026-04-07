import { query, queryOne } from "../db";

type AlertFilters = {
  domain?: "healthcare" | "finance";
  severity?: "low" | "medium" | "critical";
  acknowledged?: boolean;
  limit?: number;
};

const buildAlertTags = ({
  domain,
  alertType,
  sentToDoctor,
  sentToPatient,
  sentToEmergency,
}: {
  domain: "healthcare" | "finance";
  alertType: string | null;
  sentToDoctor: boolean;
  sentToPatient: boolean;
  sentToEmergency: boolean;
}) => {
  const tags = new Set<string>();
  if (domain === "healthcare") {
    if (sentToEmergency) tags.add("EMERGENCY");
    if (sentToDoctor) tags.add("DOCTOR");
    if (sentToPatient) tags.add("PATIENT");
    if (alertType === "critical_symptom") tags.add("PHARMACY");
  }
  if (domain === "finance") {
    tags.add("FINANCE");
    if (alertType === "escalation") tags.add("SYSTEM");
  }
  if (tags.size === 0) tags.add("SYSTEM");
  return [...tags];
};

export const getAlerts = async ({
  domain,
  severity,
  acknowledged,
  limit = 50,
}: AlertFilters = {}) => {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (severity) { conditions.push(`a.severity = ?`); params.push(severity); }
  if (typeof acknowledged === "boolean") {
    conditions.push(acknowledged ? `a.acknowledged_at IS NOT NULL` : `a.acknowledged_at IS NULL`);
  }
  if (domain) { conditions.push(`s.domain = ?`); params.push(domain); }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const alerts = await query<{
    id: number; session_id: number; alert_type: string | null; severity: string | null;
    trigger_text: string | null; message: string | null;
    sent_to_doctor: boolean; sent_to_patient: boolean | null; sent_to_emergency: boolean | null;
    acknowledged_at: Date | null; created_at: Date | null;
    session_domain: string; session_mode: string; session_status: string | null;
    user_id: number | null; user_name: string | null;
    patient_id: number | null; patient_name: string | null;
    customer_id: number | null; customer_name: string | null;
    sentiment_summary: string | null;
  }>(
    `SELECT a.id, a.session_id, a.alert_type, a.severity, a.trigger_text, a.message,
            a.sent_to_doctor, a.sent_to_patient, a.sent_to_emergency, a.acknowledged_at, a.created_at,
            s.domain AS session_domain, s.mode AS session_mode, s.status AS session_status,
            s.user_id, u.name AS user_name,
            s.patient_id, p.name AS patient_name,
            s.customer_id, c.name AS customer_name,
            sa.summary AS sentiment_summary
     FROM alerts a
     JOIN sessions s ON s.id = a.session_id
     LEFT JOIN users u ON u.id = s.user_id
     LEFT JOIN patients p ON p.id = s.patient_id
     LEFT JOIN customers c ON c.id = s.customer_id
     LEFT JOIN sentiment_analysis sa ON sa.session_id = s.id
     ${where}
     ORDER BY a.created_at DESC, a.id DESC
     LIMIT ?`,
    ...params, limit,
  );

  return alerts.map((a) => ({
    id: a.id,
    session_id: a.session_id,
    alert_type: a.alert_type,
    severity: a.severity,
    trigger_text: a.trigger_text,
    message: a.message,
    sent_to_doctor: a.sent_to_doctor,
    sent_to_patient: a.sent_to_patient,
    sent_to_emergency: a.sent_to_emergency,
    acknowledged_at: a.acknowledged_at,
    created_at: a.created_at,
    tags: buildAlertTags({
      domain: a.session_domain as "healthcare" | "finance",
      alertType: a.alert_type,
      sentToDoctor: Boolean(a.sent_to_doctor),
      sentToPatient: Boolean(a.sent_to_patient),
      sentToEmergency: Boolean(a.sent_to_emergency),
    }),
    subjectName: a.patient_name ?? a.customer_name ?? null,
    ownerName: a.user_name ?? null,
    sessions: {
      domain: a.session_domain,
      mode: a.session_mode,
      status: a.session_status,
      users: a.user_id ? { id: a.user_id, name: a.user_name } : null,
      patients: a.patient_id ? { id: a.patient_id, name: a.patient_name } : null,
      customers: a.customer_id ? { id: a.customer_id, name: a.customer_name } : null,
      sentiment_analysis: a.sentiment_summary ? { summary: a.sentiment_summary } : null,
    },
  }));
};

export const getAlertCounts = async () => {
  const [critical, medium, low, acknowledged] = await Promise.all([
    queryOne<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM alerts WHERE severity = 'critical' AND acknowledged_at IS NULL`),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM alerts WHERE severity = 'medium' AND acknowledged_at IS NULL`),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM alerts WHERE severity = 'low' AND acknowledged_at IS NULL`),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM alerts WHERE acknowledged_at IS NOT NULL`),
  ]);
  const c = Number(critical?.cnt ?? 0);
  const m = Number(medium?.cnt ?? 0);
  const l = Number(low?.cnt ?? 0);
  return { critical: c, medium: m, low: l, acknowledged: Number(acknowledged?.cnt ?? 0), totalOpen: c + m + l };
};

export const getAlertTrend = async (days = 7) => {
  const start = new Date();
  start.setDate(start.getDate() - (days - 1));
  start.setHours(0, 0, 0, 0);

  const alerts = await query<{ created_at: Date | null; severity: string | null; acknowledged_at: Date | null }>(
    `SELECT created_at, severity, acknowledged_at FROM alerts WHERE created_at >= ? ORDER BY created_at ASC`,
    start,
  );

  const trend = new Map<string, { date: string; total: number; critical: number; medium: number; low: number; acknowledged: number }>();

  for (const alert of alerts) {
    const date = alert.created_at ? new Date(alert.created_at).toISOString().slice(0, 10) : "unknown";
    const current = trend.get(date) ?? { date, total: 0, critical: 0, medium: 0, low: 0, acknowledged: 0 };
    current.total += 1;
    if (alert.severity === "critical") current.critical += 1;
    else if (alert.severity === "medium") current.medium += 1;
    else if (alert.severity === "low") current.low += 1;
    if (alert.acknowledged_at) current.acknowledged += 1;
    trend.set(date, current);
  }

  return [...trend.values()];
};

export const getLatestCriticalAlert = async () => {
  const alert = await queryOne<{
    id: number; session_id: number; severity: string | null; alert_type: string | null;
    message: string | null; created_at: Date | null;
  }>(
    `SELECT id, session_id, severity, alert_type, message, created_at
     FROM alerts WHERE severity = 'critical' ORDER BY created_at DESC LIMIT 1`,
  );

  if (!alert) return null;

  const [session, transcripts] = await Promise.all([
    queryOne<{ id: number; domain: string; mode: string; status: string | null; user_id: number | null; patient_id: number | null; customer_id: number | null }>(
      `SELECT id, domain, mode, status, user_id, patient_id, customer_id FROM sessions WHERE id = ?`, alert.session_id),
    query<{ id: number; speaker_label: string | null; speaker_role: string | null; text: string; timestamp_seconds: string | null }>(
      `SELECT id, speaker_label, speaker_role, text, timestamp_seconds FROM transcripts WHERE session_id = ? ORDER BY timestamp_seconds ASC LIMIT 5`, alert.session_id),
  ]);

  const [users, patients, customers] = await Promise.all([
    session?.user_id ? queryOne<{ id: number; name: string }>(`SELECT id, name FROM users WHERE id = ?`, session.user_id) : null,
    session?.patient_id ? queryOne<{ id: number; name: string }>(`SELECT id, name FROM patients WHERE id = ?`, session.patient_id) : null,
    session?.customer_id ? queryOne<{ id: number; name: string }>(`SELECT id, name FROM customers WHERE id = ?`, session.customer_id) : null,
  ]);

  return { ...alert, sessions: { ...session, users, patients, customers, transcripts } };
};

export const getAlertsPageData = async (filters: AlertFilters = {}) => {
  const [counts, alerts, trend, latestCritical] = await Promise.all([
    getAlertCounts(),
    getAlerts(filters),
    getAlertTrend(),
    getLatestCriticalAlert(),
  ]);
  return { counts, alerts, trend, latestCritical };
};
