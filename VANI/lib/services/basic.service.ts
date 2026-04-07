import { execute, query, queryOne } from "../db";

export type DashboardDomain = "all" | "healthcare" | "finance";

export type DateRangeInput = {
  startDate?: Date;
  endDate?: Date;
  days?: number;
};

export const DEFAULT_DASHBOARD_DAYS = 7;

export const parseJsonArray = (value?: string | null): string[] => {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
};

export const toTitleCase = (value: string) =>
  value
    .split("_")
    .filter(Boolean)
    .map((part) => part[0]?.toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");

export const buildDateRange = ({
  startDate,
  endDate,
  days = DEFAULT_DASHBOARD_DAYS,
}: DateRangeInput = {}) => {
  const end = endDate ? new Date(endDate) : new Date();
  end.setHours(23, 59, 59, 999);
  const start = startDate
    ? new Date(startDate)
    : new Date(end.getTime() - (days - 1) * 24 * 60 * 60 * 1000);
  start.setHours(0, 0, 0, 0);
  return { start, end };
};

// Returns partial WHERE fragments (start, end, domainClause) for building raw SQL
export const buildSessionDateRange = (
  domain: DashboardDomain = "all",
  range?: DateRangeInput,
) => {
  const { start, end } = buildDateRange(range);
  const domainClause = domain === "all" ? "" : `AND s.domain = '${domain}'`;
  return { start, end, domainClause };
};

// ─── User queries ─────────────────────────────────────────────────────────────

interface DbUser {
  id: number;
  name: string;
  email: string;
  role: string;
  organisation: string | null;
  fcm_token: string | null;
  created_at: Date | null;
  password_hash: string | null;
}

export const getAllUsers = async (): Promise<DbUser[]> => {
  return query<DbUser>(`SELECT * FROM users ORDER BY created_at ASC`);
};

/**
 * Called on every login. Inserts a new row if the email doesn't exist yet,
 * or updates the name if it does. password_hash is left NULL (Clerk manages auth).
 * Default role is 'bank_agent' — gets updated to 'doctor' if the user picks healthcare.
 */
export const upsertUserFromClerk = async (email: string, name: string): Promise<DbUser | null> => {
  await execute(
    `INSERT INTO users (name, email, password_hash, role)
     VALUES (?, ?, NULL, 'bank_agent')
     ON DUPLICATE KEY UPDATE name = VALUES(name)`,
    name,
    email,
  );
  return queryOne<DbUser>(`SELECT * FROM users WHERE email = ?`, email);
};

/** Updates the role column for the given email when the user picks a domain. */
export const updateUserRole = async (email: string, role: "doctor" | "bank_agent"): Promise<void> => {
  await execute(`UPDATE users SET role = ? WHERE email = ?`, role, email);
};


export const getUsersByRole = async (role?: "doctor" | "bank_agent" | "admin"): Promise<DbUser[]> => {
  if (role) {
    return query<DbUser>(
      `SELECT * FROM users WHERE role = ? ORDER BY role ASC, name ASC`,
      role,
    );
  }
  return query<DbUser>(`SELECT * FROM users ORDER BY role ASC, name ASC`);
};

// ─── Patients list ────────────────────────────────────────────────────────────

export const getPatientsList = async () => {
  const patients = await query<{
    id: number; name: string; phone_number: string | null; age: number | null;
    blood_group: string | null; insurance_id: string | null; chronic_conditions: string | null;
    created_at: Date | null;
  }>(`SELECT id, name, phone_number, age, blood_group, insurance_id, chronic_conditions, created_at
      FROM patients ORDER BY name ASC`);

  const patientIds = patients.map((p) => p.id);
  if (patientIds.length === 0) return patients.map((p) => ({ ...p, healthcare_reports: [], sessions: [] }));

  const placeholders = patientIds.map(() => "?").join(",");

  const reports = await query<{ id: number; patient_id: number; severity: string | null; created_at: Date | null }>(
    `SELECT id, patient_id, severity, created_at FROM healthcare_reports
     WHERE patient_id IN (${placeholders}) ORDER BY created_at DESC`,
    ...patientIds,
  );

  const sessions = await query<{
    id: number; patient_id: number; created_at: Date | null;
    user_id: number | null; user_name: string | null; user_email: string | null;
  }>(
    `SELECT s.id, s.patient_id, s.created_at, s.user_id, u.name AS user_name, u.email AS user_email
     FROM sessions s LEFT JOIN users u ON u.id = s.user_id
     WHERE s.patient_id IN (${placeholders}) ORDER BY s.created_at DESC`,
    ...patientIds,
  );

  return patients.map((p) => ({
    ...p,
    healthcare_reports: reports.filter((r) => r.patient_id === p.id).slice(0, 1),
    sessions: sessions.filter((s) => s.patient_id === p.id).slice(0, 1).map((s) => ({
      ...s,
      users: s.user_id ? { id: s.user_id, name: s.user_name, email: s.user_email } : null,
    })),
  }));
};

// ─── Customers list ───────────────────────────────────────────────────────────

export const getCustomersList = async () => {
  const customers = await query<{
    id: number; name: string; phone_number: string | null;
    loan_account_number: string | null; outstanding_amount: string | null;
    due_date: Date | null; created_at: Date | null;
  }>(`SELECT * FROM customers ORDER BY due_date ASC`);

  const ids = customers.map((c) => c.id);
  if (ids.length === 0) return customers.map((c) => ({ ...c, finance_reports: [], scheduled_calls: [] }));

  const ph = ids.map(() => "?").join(",");

  const reports = await query<{ id: number; customer_id: number | null; payment_status: string | null; created_at: Date | null }>(
    `SELECT id, customer_id, payment_status, created_at FROM finance_reports
     WHERE customer_id IN (${ph}) ORDER BY created_at DESC`,
    ...ids,
  );

  const calls = await query<{ id: number; customer_id: number | null; scheduled_time: Date; status: string | null }>(
    `SELECT id, customer_id, scheduled_time, status FROM scheduled_calls
     WHERE customer_id IN (${ph}) ORDER BY scheduled_time ASC`,
    ...ids,
  );

  return customers.map((c) => ({
    ...c,
    outstanding_amount: c.outstanding_amount !== null ? Number(c.outstanding_amount) : null,
    finance_reports: reports.filter((r) => r.customer_id === c.id).slice(0, 1),
    scheduled_calls: calls.filter((sc) => sc.customer_id === c.id).slice(0, 1),
  }));
};

// ─── Session by ID ────────────────────────────────────────────────────────────

export const getSessionById = async (sessionId: number) => {
  const session = await queryOne<{
    id: number; domain: string; mode: string; status: string | null;
    user_id: number | null; patient_id: number | null; customer_id: number | null;
    language_detected: string | null; duration_seconds: number | null;
    created_at: Date | null; completed_at: Date | null;
  }>(`SELECT * FROM sessions WHERE id = ?`, sessionId);

  if (!session) return null;

  const [users, patients, customers, transcripts, sentiment, healthcareReports, financeReports, alerts, monitoring, scheduledCalls] =
    await Promise.all([
      session.user_id ? queryOne<{ id: number; name: string; email: string; role: string }>(
        `SELECT id, name, email, role FROM users WHERE id = ?`, session.user_id) : Promise.resolve(null),
      session.patient_id ? queryOne<{ id: number; name: string; phone_number: string | null; age: number | null }>(
        `SELECT id, name, phone_number, age FROM patients WHERE id = ?`, session.patient_id) : Promise.resolve(null),
      session.customer_id ? queryOne<{ id: number; name: string; loan_account_number: string | null }>(
        `SELECT id, name, loan_account_number FROM customers WHERE id = ?`, session.customer_id) : Promise.resolve(null),
      query<{ id: number; speaker_label: string | null; speaker_role: string | null; text: string; timestamp_seconds: string | null }>(
        `SELECT id, speaker_label, speaker_role, text, timestamp_seconds FROM transcripts WHERE session_id = ? ORDER BY timestamp_seconds ASC`, sessionId),
      queryOne<{ id: number; overall_sentiment: string | null; stress_level: string | null; cooperation_score: number | null; summary: string | null }>(
        `SELECT id, overall_sentiment, stress_level, cooperation_score, summary FROM sentiment_analysis WHERE session_id = ?`, sessionId),
      query(`SELECT * FROM healthcare_reports WHERE session_id = ?`, sessionId),
      query(`SELECT * FROM finance_reports WHERE session_id = ?`, sessionId),
      query(`SELECT * FROM alerts WHERE session_id = ? ORDER BY created_at DESC`, sessionId),
      query(`SELECT * FROM monitoring_programs WHERE origin_session_id = ?`, sessionId),
      query(`SELECT * FROM scheduled_calls WHERE origin_session_id = ?`, sessionId),
    ]);

  return {
    ...session,
    users,
    patients,
    customers,
    transcripts,
    sentiment_analysis: sentiment,
    healthcare_reports: healthcareReports,
    finance_reports: financeReports,
    alerts,
    monitoring_programs: monitoring,
    scheduled_calls: scheduledCalls,
  };
};

// ─── Search ───────────────────────────────────────────────────────────────────

export const searchPatients = async (searchQuery: string) => {
  const q = `%${searchQuery}%`;
  return query<{ id: number; name: string; phone_number: string | null; insurance_id: string | null }>(
    `SELECT id, name, phone_number, insurance_id FROM patients
     WHERE name LIKE ? OR phone_number LIKE ? OR insurance_id LIKE ?
     ORDER BY name ASC LIMIT 20`,
    q, q, q,
  );
};

export const searchCustomers = async (searchQuery: string) => {
  const q = `%${searchQuery}%`;
  return query<{ id: number; name: string; phone_number: string | null; loan_account_number: string | null; due_date: Date | null }>(
    `SELECT id, name, phone_number, loan_account_number, due_date FROM customers
     WHERE name LIKE ? OR phone_number LIKE ? OR loan_account_number LIKE ?
     ORDER BY due_date ASC LIMIT 20`,
    q, q, q,
  );
};

// ─── Recent sessions ──────────────────────────────────────────────────────────

export const getRecentSessions = async (limit = 10) => {
  const sessions = await query<{
    id: number; domain: string; mode: string; status: string | null;
    user_id: number | null; patient_id: number | null; customer_id: number | null;
    created_at: Date | null;
  }>(`SELECT id, domain, mode, status, user_id, patient_id, customer_id, created_at
      FROM sessions ORDER BY created_at DESC LIMIT ?`, limit);

  return Promise.all(
    sessions.map(async (s) => {
      const [users, patients, customers, alerts] = await Promise.all([
        s.user_id ? queryOne<{ id: number; name: string; email: string }>(`SELECT id, name, email FROM users WHERE id = ?`, s.user_id) : null,
        s.patient_id ? queryOne<{ id: number; name: string }>(`SELECT id, name FROM patients WHERE id = ?`, s.patient_id) : null,
        s.customer_id ? queryOne<{ id: number; name: string }>(`SELECT id, name FROM customers WHERE id = ?`, s.customer_id) : null,
        query<{ id: number; severity: string | null; created_at: Date | null }>(
          `SELECT id, severity, created_at FROM alerts WHERE session_id = ? ORDER BY created_at DESC LIMIT 1`, s.id),
      ]);
      return { ...s, users, patients, customers, alerts };
    }),
  );
};
