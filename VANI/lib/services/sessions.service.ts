import { query, queryOne } from "../db";

export interface PatientWithReports {
  id: number;
  name: string;
  phone_number: string | null;
  age: number | null;
  gender: string | null;
  blood_group: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  known_allergies: string | null;
  chronic_conditions: string | null;
  current_medications: string | null;
  past_surgeries: string | null;
  family_history: string | null;
  insurance_id: string | null;
  created_at: string;
  healthcare_reports?: { severity?: string | null }[];
}

export interface Customer {
  id: number;
  name: string;
  phone_number: string | null;
  loan_account_number: string | null;
  outstanding_amount: number | null;
  due_date: string | null;
  created_at: string;
}

export const getPatients = async (): Promise<PatientWithReports[]> => {
  const patients = await query<{
    id: number; name: string; phone_number: string | null; age: number | null;
    gender: string | null; blood_group: string | null;
    emergency_contact_name: string | null; emergency_contact_phone: string | null;
    known_allergies: string | null; chronic_conditions: string | null;
    current_medications: string | null; past_surgeries: string | null;
    family_history: string | null; insurance_id: string | null; created_at: Date | null;
  }>(`SELECT * FROM patients ORDER BY created_at DESC`);

  if (patients.length === 0) return [];

  const ids = patients.map((p) => p.id);
  const ph = ids.map(() => "?").join(",");
  const reports = await query<{ patient_id: number; severity: string | null; created_at: Date | null }>(
    `SELECT patient_id, severity, created_at FROM healthcare_reports
     WHERE patient_id IN (${ph}) ORDER BY created_at DESC`,
    ...ids,
  );

  const reportsByPatient: Record<number, { severity: string | null }[]> = {};
  for (const r of reports) {
    if (!reportsByPatient[r.patient_id]) reportsByPatient[r.patient_id] = [];
    if (reportsByPatient[r.patient_id].length < 1) reportsByPatient[r.patient_id].push({ severity: r.severity });
  }

  return patients.map((p) => ({
    ...p,
    created_at: p.created_at?.toISOString() ?? new Date(0).toISOString(),
    healthcare_reports: reportsByPatient[p.id] ?? [],
  }));
};

export const getCustomers = async (): Promise<Customer[]> => {
  const customers = await query<{
    id: number; name: string; phone_number: string | null;
    loan_account_number: string | null; outstanding_amount: string | null;
    due_date: Date | null; created_at: Date | null;
  }>(`SELECT id, name, phone_number, loan_account_number, outstanding_amount, due_date, created_at
      FROM customers ORDER BY created_at DESC`);

  return customers.map((c) => ({
    id: c.id,
    name: c.name,
    phone_number: c.phone_number,
    loan_account_number: c.loan_account_number,
    outstanding_amount: c.outstanding_amount !== null ? Number(c.outstanding_amount) : null,
    due_date: c.due_date ? new Date(c.due_date).toISOString() : null,
    created_at: c.created_at?.toISOString() ?? new Date(0).toISOString(),
  }));
};

export const getPatientsCount = async (): Promise<number> => {
  const row = await queryOne<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM patients`);
  return Number(row?.cnt ?? 0);
};

export const getCustomersCount = async (): Promise<number> => {
  const row = await queryOne<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM customers`);
  return Number(row?.cnt ?? 0);
};

export const getActiveSessionsCount = async (domain: "healthcare" | "finance"): Promise<number> => {
  const row = await queryOne<{ cnt: number }>(
    `SELECT COUNT(*) AS cnt FROM sessions WHERE domain = ? AND status = 'active'`, domain);
  return Number(row?.cnt ?? 0);
};

export const getPendingReportsCount = async (): Promise<number> => {
  const row = await queryOne<{ cnt: number }>(
    `SELECT COUNT(*) AS cnt FROM sessions WHERE domain = 'healthcare' AND status = 'pending_review'`);
  return Number(row?.cnt ?? 0);
};

export const getCallsTodayCount = async (): Promise<number> => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const row = await queryOne<{ cnt: number }>(
    `SELECT COUNT(*) AS cnt FROM scheduled_calls WHERE scheduled_time >= ?`, today);
  return Number(row?.cnt ?? 0);
};

export const getPendingFollowUpsCount = async (): Promise<number> => {
  const row = await queryOne<{ cnt: number }>(
    `SELECT COUNT(*) AS cnt FROM scheduled_calls WHERE status = 'pending'`);
  return Number(row?.cnt ?? 0);
};

// ─── User sessions ────────────────────────────────────────────────────────────

export interface UserSession {
  id: number;
  domain: string;
  mode: string;
  status: string | null;
  language_detected: string | null;
  duration_seconds: number | null;
  created_at: string;
  completed_at: string | null;
  patientName: string | null;
  customerName: string | null;
  alertCount: number;
  hasCriticalAlert: boolean;
  sentimentSummary: string | null;
}

export interface UserSessionsStats {
  total: number;
  completed: number;
  pendingReview: number;
}

export const getUserIdByEmail = async (email: string): Promise<number | null> => {
  const row = await queryOne<{ id: number }>(`SELECT id FROM users WHERE email = ? LIMIT 1`, email);
  return row?.id ?? null;
};

export const getUserSessions = async (userId: number): Promise<UserSession[]> => {
  const sessions = await query<{
    id: number; domain: string; mode: string; status: string | null;
    language_detected: string | null; duration_seconds: number | null;
    created_at: Date | null; completed_at: Date | null;
    patient_name: string | null; customer_name: string | null;
    sentiment_summary: string | null;
  }>(
    `SELECT s.id, s.domain, s.mode, s.status, s.language_detected, s.duration_seconds,
            s.created_at, s.completed_at,
            p.name AS patient_name, c.name AS customer_name,
            sa.summary AS sentiment_summary
     FROM sessions s
     LEFT JOIN patients p ON p.id = s.patient_id
     LEFT JOIN customers c ON c.id = s.customer_id
     LEFT JOIN sentiment_analysis sa ON sa.session_id = s.id
     WHERE s.user_id = ?
     ORDER BY s.created_at DESC`,
    userId,
  );

  if (sessions.length === 0) return [];

  const ids = sessions.map((s) => s.id);
  const ph = ids.map(() => "?").join(",");
  const alerts = await query<{ session_id: number; severity: string | null }>(
    `SELECT session_id, severity FROM alerts WHERE session_id IN (${ph})`, ...ids);

  const alertMap: Record<number, { count: number; hasCritical: boolean }> = {};
  for (const a of alerts) {
    if (!alertMap[a.session_id]) alertMap[a.session_id] = { count: 0, hasCritical: false };
    alertMap[a.session_id].count += 1;
    if (a.severity === "critical") alertMap[a.session_id].hasCritical = true;
  }

  return sessions.map((s) => ({
    id: s.id,
    domain: s.domain,
    mode: s.mode,
    status: s.status,
    language_detected: s.language_detected,
    duration_seconds: s.duration_seconds,
    created_at: s.created_at?.toISOString() ?? new Date(0).toISOString(),
    completed_at: s.completed_at?.toISOString() ?? null,
    patientName: s.patient_name,
    customerName: s.customer_name,
    alertCount: alertMap[s.id]?.count ?? 0,
    hasCriticalAlert: alertMap[s.id]?.hasCritical ?? false,
    sentimentSummary: s.sentiment_summary,
  }));
};

export const getUserSessionsStats = async (userId: number): Promise<UserSessionsStats> => {
  const [total, completed, pendingReview] = await Promise.all([
    queryOne<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM sessions WHERE user_id = ?`, userId),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM sessions WHERE user_id = ? AND status = 'completed'`, userId),
    queryOne<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM sessions WHERE user_id = ? AND status = 'pending_review'`, userId),
  ]);
  return {
    total: Number(total?.cnt ?? 0),
    completed: Number(completed?.cnt ?? 0),
    pendingReview: Number(pendingReview?.cnt ?? 0),
  };
};

// ─── Mock data ────────────────────────────────────────────────────────────────

export const getMockPatients = (): PatientWithReports[] => [
  { id: 1, name: "Ravi Kumar", phone_number: "+91 98765 43210", age: 45, gender: "male", blood_group: "O+", emergency_contact_name: "Sunita Kumar", emergency_contact_phone: "+91 98765 43211", known_allergies: '["Penicillin","Dust"]', chronic_conditions: '["Diabetes","Hypertension"]', current_medications: '["Metformin 500mg"]', past_surgeries: "[]", family_history: "Father had heart disease", insurance_id: "HDFC-INS-00123", created_at: new Date().toISOString(), healthcare_reports: [{ severity: "critical" }] },
  { id: 2, name: "Priya Sharma", phone_number: "+91 87654 32109", age: 32, gender: "female", blood_group: "A+", emergency_contact_name: "Amit Sharma", emergency_contact_phone: "+91 87654 32108", known_allergies: '["Peanuts"]', chronic_conditions: '["Asthma"]', current_medications: '["Albuterol inhaler"]', past_surgeries: '["Appendectomy 2019"]', family_history: "Mother has diabetes", insurance_id: "ICICI-INS-00456", created_at: new Date().toISOString(), healthcare_reports: [{ severity: "opd" }] },
  { id: 3, name: "Suresh Patel", phone_number: "+91 76543 21098", age: 58, gender: "male", blood_group: "B+", emergency_contact_name: "Kiran Patel", emergency_contact_phone: "+91 76543 21097", known_allergies: "null", chronic_conditions: '["Heart Disease","High Cholesterol"]', current_medications: '["Atorvastatin","Aspirin"]', past_surgeries: '["Angioplasty 2022"]', family_history: "Brother had stroke", insurance_id: "BAJAJ-INS-00789", created_at: new Date().toISOString(), healthcare_reports: [] },
];

export const getMockCustomers = (): Customer[] => [
  { id: 1, name: "Rajesh Gupta", phone_number: "+91 99887 76655", loan_account_number: "LOAN-HDC-00456", outstanding_amount: 45000, due_date: "2025-03-15", created_at: new Date().toISOString() },
  { id: 2, name: "Meena Reddy", phone_number: "+91 88776 65544", loan_account_number: "LOAN-SBI-00789", outstanding_amount: 120000, due_date: "2025-04-01", created_at: new Date().toISOString() },
  { id: 3, name: "Arun Kumar", phone_number: "+91 77665 54433", loan_account_number: "LOAN-ICICI-00123", outstanding_amount: 75000, due_date: "2025-02-28", created_at: new Date().toISOString() },
];

export const getMockUserSessions = (): UserSession[] => [
  { id: 101, domain: "healthcare", mode: "recording", status: "completed", language_detected: "hi", duration_seconds: 342, created_at: new Date(Date.now() - 1000 * 60 * 30).toISOString(), completed_at: new Date(Date.now() - 1000 * 60 * 24).toISOString(), patientName: "Ravi Kumar", customerName: null, alertCount: 1, hasCriticalAlert: true, sentimentSummary: "Patient showed signs of stress. Follow-up recommended." },
  { id: 102, domain: "finance", mode: "ai_call", status: "pending_review", language_detected: "en", duration_seconds: 180, created_at: new Date(Date.now() - 1000 * 60 * 60 * 2).toISOString(), completed_at: null, patientName: null, customerName: "Meena Reddy", alertCount: 0, hasCriticalAlert: false, sentimentSummary: null },
  { id: 103, domain: "healthcare", mode: "manual_call", status: "approved", language_detected: "kn", duration_seconds: 510, created_at: new Date(Date.now() - 1000 * 60 * 60 * 24).toISOString(), completed_at: new Date(Date.now() - 1000 * 60 * 60 * 23).toISOString(), patientName: "Priya Sharma", customerName: null, alertCount: 0, hasCriticalAlert: false, sentimentSummary: "Positive consultation. No immediate concerns." },
];

export const getMockUserSessionsStats = (): UserSessionsStats => ({ total: 3, completed: 2, pendingReview: 1 });
