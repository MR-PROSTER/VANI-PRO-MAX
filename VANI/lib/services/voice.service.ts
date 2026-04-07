import { query, queryOne } from "../db";
import { parseJsonArray, toTitleCase } from "./basic.service";

const toPlainJson = <T>(value: T): T => JSON.parse(JSON.stringify(value));

export const getRecentVoiceSessions = async ({
  domain,
  limit = 10,
}: { domain?: "healthcare" | "finance"; limit?: number } = {}) => {
  const domainClause = domain ? `WHERE s.domain = ?` : "";
  const params: unknown[] = [];
  if (domain) params.push(domain);
  params.push(limit);

  return query<{
    id: number; domain: string; mode: string; status: string | null;
    user_id: number | null; patient_id: number | null; customer_id: number | null;
    created_at: Date | null;
    user_name: string | null; patient_name: string | null; customer_name: string | null;
    sa_sentiment: string | null; sa_summary: string | null;
  }>(
    `SELECT s.id, s.domain, s.mode, s.status, s.user_id, s.patient_id, s.customer_id, s.created_at,
            u.name AS user_name, p.name AS patient_name, c.name AS customer_name,
            sa.overall_sentiment AS sa_sentiment, sa.summary AS sa_summary
     FROM sessions s
     LEFT JOIN users u ON u.id = s.user_id
     LEFT JOIN patients p ON p.id = s.patient_id
     LEFT JOIN customers c ON c.id = s.customer_id
     LEFT JOIN sentiment_analysis sa ON sa.session_id = s.id
     ${domainClause}
     ORDER BY s.created_at DESC
     LIMIT ?`,
    ...params,
  );
};

export const getTranscriptBySessionId = async (sessionId: number) => {
  return query<{
    id: number; session_id: number; speaker_label: string | null;
    speaker_role: string | null; text: string; language: string | null;
    timestamp_seconds: string | null; created_at: Date | null;
  }>(
    `SELECT id, session_id, speaker_label, speaker_role, text, language, timestamp_seconds, created_at
     FROM transcripts WHERE session_id = ? ORDER BY timestamp_seconds ASC`,
    sessionId,
  );
};

export const getSessionExtraction = async (sessionId: number) => {
  const session = await queryOne<{
    id: number; domain: string;
    sa_sentiment: string | null; sa_recommendation: string | null;
    hr_diagnosis: string | null; hr_chief_complaint: string | null;
    hr_symptoms: string | null; hr_medications: string | null;
    hr_allergies: string | null; hr_risk: string | null;
    fr_notes: string | null; fr_payment_status: string | null;
    fr_amount_paid: string | null; fr_promise_date: Date | null;
    fr_next_action: string | null; fr_reason: string | null;
  }>(
    `SELECT s.id, s.domain,
            sa.overall_sentiment AS sa_sentiment, sa.ai_recommendation AS sa_recommendation,
            hr.diagnosis AS hr_diagnosis, hr.chief_complaint AS hr_chief_complaint,
            hr.symptoms AS hr_symptoms, hr.current_medications AS hr_medications,
            hr.allergies AS hr_allergies, hr.risk_indicators AS hr_risk,
            fr.executive_notes AS fr_notes, fr.payment_status AS fr_payment_status,
            fr.amount_paid AS fr_amount_paid, fr.promise_to_pay_date AS fr_promise_date,
            fr.next_action AS fr_next_action, fr.reason_for_nonpayment AS fr_reason
     FROM sessions s
     LEFT JOIN sentiment_analysis sa ON sa.session_id = s.id
     LEFT JOIN healthcare_reports hr ON hr.session_id = s.id
     LEFT JOIN finance_reports fr ON fr.session_id = s.id
     WHERE s.id = ?
     LIMIT 1`,
    sessionId,
  );

  if (!session) return null;

  if (session.domain === "healthcare" && session.hr_diagnosis !== null) {
    return {
      domain: session.domain,
      summary: session.hr_diagnosis,
      chiefComplaint: session.hr_chief_complaint,
      symptoms: parseJsonArray(session.hr_symptoms),
      medications: parseJsonArray(session.hr_medications),
      allergies: parseJsonArray(session.hr_allergies),
      riskIndicators: parseJsonArray(session.hr_risk).map(toTitleCase),
      sentiment: session.sa_sentiment,
      recommendation: session.sa_recommendation,
    };
  }

  if (session.domain === "finance" && session.fr_notes !== null) {
    return {
      domain: session.domain,
      summary: session.fr_notes,
      paymentStatus: session.fr_payment_status,
      amountPaid: Number(session.fr_amount_paid ?? 0),
      promiseToPayDate: session.fr_promise_date,
      nextAction: session.fr_next_action,
      reasonForNonPayment: session.fr_reason,
      sentiment: session.sa_sentiment,
      recommendation: session.sa_recommendation,
    };
  }

  return { domain: session.domain, sentiment: session.sa_sentiment, recommendation: session.sa_recommendation };
};

export const getVoiceSessionById = async (sessionId: number) => {
  const session = await queryOne<{
    id: number; domain: string; mode: string; status: string | null;
    user_id: number | null; patient_id: number | null; customer_id: number | null;
    language_detected: string | null; duration_seconds: number | null;
    created_at: Date | null; completed_at: Date | null;
  }>(`SELECT * FROM sessions WHERE id = ?`, sessionId);

  if (!session) return null;

  const [users, patients, customers, transcripts, sentiment, healthcareReports, financeReports, alerts] =
    await Promise.all([
      session.user_id ? queryOne<{ id: number; name: string; email: string; role: string }>(
        `SELECT id, name, email, role FROM users WHERE id = ?`, session.user_id) : null,
      session.patient_id ? queryOne(`SELECT * FROM patients WHERE id = ?`, session.patient_id) : null,
      session.customer_id ? queryOne(`SELECT * FROM customers WHERE id = ?`, session.customer_id) : null,
      query(`SELECT * FROM transcripts WHERE session_id = ? ORDER BY timestamp_seconds ASC`, sessionId),
      queryOne(`SELECT * FROM sentiment_analysis WHERE session_id = ?`, sessionId),
      query(`SELECT * FROM healthcare_reports WHERE session_id = ? ORDER BY created_at DESC`, sessionId),
      query(`SELECT * FROM finance_reports WHERE session_id = ? ORDER BY created_at DESC`, sessionId),
      query(`SELECT * FROM alerts WHERE session_id = ? ORDER BY created_at DESC`, sessionId),
    ]);

  return { ...session, users, patients, customers, transcripts, sentiment_analysis: sentiment, healthcare_reports: healthcareReports, finance_reports: financeReports, alerts };
};

export const getVoicePageData = async (sessionId: number) => {
  const [session, transcript, extraction] = await Promise.all([
    getVoiceSessionById(sessionId),
    getTranscriptBySessionId(sessionId),
    getSessionExtraction(sessionId),
  ]);
  return {
    session: session ? toPlainJson(session) : null,
    transcript: toPlainJson(transcript),
    extraction: extraction ? toPlainJson(extraction) : null,
  };
};
