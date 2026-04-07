import { query, queryOne } from "../db";
import { parseJsonArray, toTitleCase } from "./basic.service";

export { getAllUsers } from "./basic.service";

// ─── HEALTHCARE (Patient) ─────────────────────────────────────────────────────

export const getPatientProfile = async (patientId: number) => {
  const patient = await queryOne<{
    id: number; name: string; phone_number: string | null; age: number | null;
    gender: string | null; emergency_contact_name: string | null; emergency_contact_phone: string | null;
    blood_group: string | null; known_allergies: string | null; chronic_conditions: string | null;
    current_medications: string | null; past_surgeries: string | null; family_history: string | null;
    insurance_id: string | null; created_at: Date | null;
  }>(`SELECT * FROM patients WHERE id = ?`, patientId);

  if (!patient) return null;

  const [sessions, healthcareReports, monitoringPrograms] = await Promise.all([
    query<{
      id: number; domain: string; mode: string; status: string | null; user_id: number | null;
      created_at: Date | null; completed_at: Date | null;
      user_name: string | null;
    }>(
      `SELECT s.id, s.domain, s.mode, s.status, s.user_id, s.created_at, s.completed_at,
              u.name AS user_name
       FROM sessions s
       LEFT JOIN users u ON u.id = s.user_id
       WHERE s.patient_id = ?
       ORDER BY s.created_at DESC`,
      patientId,
    ),
    query(
      `SELECT * FROM healthcare_reports WHERE patient_id = ? ORDER BY created_at DESC`,
      patientId,
    ),
    query<{
      id: number; program_type: string | null; status: string | null; start_date: Date | null;
      end_date: Date | null; doctor_id: number | null; origin_session_id: number | null;
      user_name: string | null; session_domain: string | null;
    }>(
      `SELECT mp.*, u.name AS user_name, s.domain AS session_domain
       FROM monitoring_programs mp
       LEFT JOIN users u ON u.id = mp.doctor_id
       LEFT JOIN sessions s ON s.id = mp.origin_session_id
       WHERE mp.patient_id = ?
       ORDER BY mp.created_at DESC`,
      patientId,
    ),
  ]);

  // Attach alerts to sessions
  const sessionIds = sessions.map((s) => s.id);
  let alertsBySession: Record<number, unknown[]> = {};
  if (sessionIds.length > 0) {
    const ph = sessionIds.map(() => "?").join(",");
    const alerts = await query<{ id: number; session_id: number; severity: string | null; alert_type: string | null; created_at: Date | null }>(
      `SELECT id, session_id, severity, alert_type, created_at FROM alerts WHERE session_id IN (${ph}) ORDER BY created_at DESC`,
      ...sessionIds,
    );
    for (const a of alerts) {
      (alertsBySession[a.session_id] ??= []).push(a);
    }
  }

  return {
    ...patient,
    sessions: sessions.map((s) => ({
      ...s,
      users: s.user_id ? { id: s.user_id, name: s.user_name } : null,
      alerts: alertsBySession[s.id] ?? [],
    })),
    healthcare_reports: healthcareReports,
    monitoring_programs: monitoringPrograms.map((mp) => ({
      ...mp,
      users: mp.doctor_id ? { id: mp.doctor_id, name: mp.user_name } : null,
      sessions: mp.origin_session_id ? { id: mp.origin_session_id, domain: mp.session_domain } : null,
    })),
  };
};

export const getPatientMedicalSummary = async (patientId: number) => {
  const latestReport = await queryOne<{
    id: number; chief_complaint: string | null; diagnosis: string | null;
    treatment_plan: string | null; follow_up_date: Date | null; severity: string | null;
    current_medications: string | null; risk_indicators: string | null;
  }>(
    `SELECT id, chief_complaint, diagnosis, treatment_plan, follow_up_date, severity, current_medications, risk_indicators
     FROM healthcare_reports WHERE patient_id = ? ORDER BY created_at DESC LIMIT 1`,
    patientId,
  );

  if (!latestReport) return null;

  return {
    report: latestReport,
    summaryCards: [
      { title: "CHIEF COMPLAINT", description: latestReport.chief_complaint },
      { title: "PRIMARY DIAGNOSIS", description: latestReport.diagnosis },
      { title: "TREATMENT PLAN", description: latestReport.treatment_plan },
      { title: "FOLLOW-UP", description: latestReport.follow_up_date ? new Date(latestReport.follow_up_date).toDateString() : null },
    ],
    activeMedications: parseJsonArray(latestReport.current_medications).map((name) => ({ name })),
    riskIndicators: parseJsonArray(latestReport.risk_indicators).map((flag) => ({
      flag: toTitleCase(flag),
      severity: latestReport.severity === "severe" ? "High" : latestReport.severity === "moderate" ? "Moderate" : "Low",
    })),
  };
};

export const getPatientVisitTimeline = async (patientId: number) => {
  return query<{ id: number; created_at: Date | null; completed_at: Date | null; status: string | null; mode: string; language_detected: string | null }>(
    `SELECT id, created_at, completed_at, status, mode, language_detected FROM sessions WHERE patient_id = ? ORDER BY created_at ASC`,
    patientId,
  );
};

export const getPatientAlerts = async (patientId: number) => {
  return query<{
    id: number; session_id: number; severity: string | null; alert_type: string | null;
    message: string | null; created_at: Date | null;
    user_name: string | null; session_domain: string; session_mode: string;
  }>(
    `SELECT a.id, a.session_id, a.severity, a.alert_type, a.message, a.created_at,
            u.name AS user_name, s.domain AS session_domain, s.mode AS session_mode
     FROM alerts a
     JOIN sessions s ON s.id = a.session_id
     LEFT JOIN users u ON u.id = s.user_id
     WHERE s.patient_id = ?
     ORDER BY a.created_at DESC`,
    patientId,
  );
};

export const getPatientReferrals = async (patientId: number) => {
  const reports = await query<{
    id: number; referred_to: string | null; treatment_plan: string | null;
    follow_up_date: Date | null; created_at: Date | null;
    user_name: string | null;
  }>(
    `SELECT hr.id, hr.referred_to, hr.treatment_plan, hr.follow_up_date, hr.created_at,
            u.name AS user_name
     FROM healthcare_reports hr
     JOIN sessions s ON s.id = hr.session_id
     LEFT JOIN users u ON u.id = s.user_id
     WHERE hr.patient_id = ? AND hr.referred_to IS NOT NULL
     ORDER BY hr.created_at DESC`,
    patientId,
  );

  return reports.map((r) => ({
    id: r.id,
    referral: r.referred_to,
    reason: r.treatment_plan,
    status: r.follow_up_date && new Date(r.follow_up_date) >= new Date() ? "Scheduled" : "Review",
    doctorName: r.user_name,
    createdAt: r.created_at,
  }));
};

export const getPatientActivePrograms = async (patientId: number) => {
  return query(
    `SELECT mp.*, u.name AS user_name, s.id AS session_ref_id, s.domain AS session_ref_domain
     FROM monitoring_programs mp
     LEFT JOIN users u ON u.id = mp.doctor_id
     LEFT JOIN sessions s ON s.id = mp.origin_session_id
     WHERE mp.patient_id = ?
     ORDER BY mp.created_at DESC`,
    patientId,
  );
};

export const getUserProfilePageData = async (patientId: number) => {
  const [profile, medicalSummary, visits, alerts, referrals, activePrograms] = await Promise.all([
    getPatientProfile(patientId),
    getPatientMedicalSummary(patientId),
    getPatientVisitTimeline(patientId),
    getPatientAlerts(patientId),
    getPatientReferrals(patientId),
    getPatientActivePrograms(patientId),
  ]);
  return { profile, medicalSummary, visits, alerts, referrals, activePrograms };
};

// ─── FINANCE (Customer) ───────────────────────────────────────────────────────

export const getCustomerProfile = async (customerId: number) => {
  const customer = await queryOne<{
    id: number; name: string; phone_number: string | null;
    loan_account_number: string | null; outstanding_amount: string | null;
    due_date: Date | null; created_at: Date | null;
  }>(`SELECT * FROM customers WHERE id = ?`, customerId);

  if (!customer) return null;

  const [sessions, financeReports, scheduledCalls] = await Promise.all([
    query<{
      id: number; domain: string; mode: string; status: string | null;
      created_at: Date | null; user_id: number | null; user_name: string | null;
    }>(
      `SELECT s.id, s.domain, s.mode, s.status, s.created_at, s.user_id, u.name AS user_name
       FROM sessions s LEFT JOIN users u ON u.id = s.user_id
       WHERE s.customer_id = ? ORDER BY s.created_at DESC`,
      customerId,
    ),
    query(
      `SELECT * FROM finance_reports WHERE customer_id = ? ORDER BY created_at DESC`,
      customerId,
    ),
    query(
      `SELECT * FROM scheduled_calls WHERE customer_id = ? ORDER BY scheduled_time DESC`,
      customerId,
    ),
  ]);

  const sessionIds = sessions.map((s) => s.id);
  let alertsBySession: Record<number, unknown[]> = {};
  if (sessionIds.length > 0) {
    const ph = sessionIds.map(() => "?").join(",");
    const alerts = await query<{ id: number; session_id: number; severity: string | null; created_at: Date | null }>(
      `SELECT id, session_id, severity, created_at FROM alerts WHERE session_id IN (${ph}) ORDER BY created_at DESC`,
      ...sessionIds,
    );
    for (const a of alerts) {
      (alertsBySession[a.session_id] ??= []).push(a);
    }
  }

  return {
    ...customer,
    outstanding_amount: customer.outstanding_amount !== null ? Number(customer.outstanding_amount) : null,
    sessions: sessions.map((s) => ({
      ...s,
      users: s.user_id ? { id: s.user_id, name: s.user_name } : null,
      alerts: alertsBySession[s.id] ?? [],
    })),
    finance_reports: financeReports,
    scheduled_calls: scheduledCalls,
  };
};

export const getCustomerFinancialSummary = async (customerId: number) => {
  const [latestReport, customer] = await Promise.all([
    queryOne<{
      id: number; payment_status: string | null; amount_paid: string | null;
      payment_date: Date | null; payment_mode: string | null; promise_to_pay_date: Date | null;
      reason_for_nonpayment: string | null; next_action: string | null;
      escalation_required: boolean | null;
    }>(
      `SELECT id, payment_status, amount_paid, payment_date, payment_mode, promise_to_pay_date,
              reason_for_nonpayment, next_action, escalation_required
       FROM finance_reports WHERE customer_id = ? ORDER BY created_at DESC LIMIT 1`,
      customerId,
    ),
    queryOne<{ id: number; outstanding_amount: string | null; loan_account_number: string | null; due_date: Date | null }>(
      `SELECT id, outstanding_amount, loan_account_number, due_date FROM customers WHERE id = ?`,
      customerId,
    ),
  ]);

  if (!customer) return null;

  const outstanding = customer.outstanding_amount !== null ? Number(customer.outstanding_amount) : null;
  const dueDate = customer.due_date ? new Date(customer.due_date) : null;

  return {
    report: latestReport,
    summaryCards: [
      { title: "OUTSTANDING AMOUNT", description: outstanding !== null ? `₹${outstanding.toLocaleString("en-IN")}` : "N/A" },
      { title: "LOAN ACCOUNT", description: customer.loan_account_number ?? "N/A" },
      { title: "DUE DATE", description: dueDate ? dueDate.toDateString() : "Not set" },
      { title: "PAYMENT STATUS", description: latestReport?.payment_status?.toUpperCase() ?? "UNKNOWN" },
    ],
    paymentHistory: latestReport ? [
      { label: "Last Payment Mode", value: latestReport.payment_mode ?? "N/A" },
      { label: "Amount Paid", value: latestReport.amount_paid ? `₹${Number(latestReport.amount_paid).toLocaleString("en-IN")}` : "N/A" },
      { label: "Reason for Non-Payment", value: latestReport.reason_for_nonpayment ?? "N/A" },
      { label: "Promise to Pay", value: latestReport.promise_to_pay_date ? new Date(latestReport.promise_to_pay_date).toDateString() : "N/A" },
    ] : [],
    riskIndicators: [
      ...(latestReport?.escalation_required ? [{ flag: "Escalation Required", severity: "High" }] : []),
      ...(latestReport?.next_action === "legal" ? [{ flag: "Legal Action Pending", severity: "High" }] : []),
      ...(latestReport?.next_action === "write_off" ? [{ flag: "Write-Off Recommended", severity: "High" }] : []),
      ...(latestReport?.payment_status === "unpaid" ? [{ flag: "Payment Overdue", severity: "Moderate" }] : []),
      ...(latestReport?.payment_status === "promised" ? [{ flag: "Payment Promised", severity: "Low" }] : []),
    ],
  };
};

export const getCustomerCallTimeline = async (customerId: number) => {
  return query<{ id: number; created_at: Date | null; completed_at: Date | null; status: string | null; mode: string; language_detected: string | null }>(
    `SELECT id, created_at, completed_at, status, mode, language_detected FROM sessions WHERE customer_id = ? ORDER BY created_at ASC`,
    customerId,
  );
};

export const getCustomerAlerts = async (customerId: number) => {
  return query<{
    id: number; session_id: number; severity: string | null; alert_type: string | null;
    message: string | null; created_at: Date | null;
    user_name: string | null; session_domain: string; session_mode: string;
  }>(
    `SELECT a.id, a.session_id, a.severity, a.alert_type, a.message, a.created_at,
            u.name AS user_name, s.domain AS session_domain, s.mode AS session_mode
     FROM alerts a
     JOIN sessions s ON s.id = a.session_id
     LEFT JOIN users u ON u.id = s.user_id
     WHERE s.customer_id = ?
     ORDER BY a.created_at DESC`,
    customerId,
  );
};

export const getCustomerProfilePageData = async (customerId: number) => {
  const [profile, financialSummary, callTimeline, alerts] = await Promise.all([
    getCustomerProfile(customerId),
    getCustomerFinancialSummary(customerId),
    getCustomerCallTimeline(customerId),
    getCustomerAlerts(customerId),
  ]);
  return { profile, financialSummary, callTimeline, alerts };
};
