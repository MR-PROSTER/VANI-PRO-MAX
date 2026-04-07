# VANI — Database Understanding

> **Audience**: An engineer or analyst new to the VANI codebase who needs to understand the database from scratch.

---

## What is VANI?

VANI is a voice-AI platform for two industries:

| Domain | Role | Patient/Customer |
|---|---|---|
| **Healthcare** | Doctors record consultations | **Patients** |
| **Finance** | Bank agents make loan-recovery calls | **Customers** |

Every conversation is captured as a **Session**. After a session, the AI extracts structured data (medical notes or payment info), generates **Reports**, analyzes **Sentiment**, and fires **Alerts** when something needs attention.

---

## Database Engine

**MariaDB** (MySQL-compatible). The `prisma.ts` file uses `@prisma/adapter-mariadb`.  
All IDs are `INT AUTO_INCREMENT PRIMARY KEY`. Timestamps are `DATETIME(3)`.

---

## Entity-Relationship Overview

```
users ──────────────────────────────────────────────┐
                                                     │  user_id
patients ──┐                                         ▼
           │ patient_id ──► sessions ──► transcripts
customers ─┘ customer_id     │            sentiment_analysis
                             │            healthcare_reports ──► patients
                             │            finance_reports    ──► customers
                             │            alerts
                             │            monitoring_programs
                             └──────────► scheduled_calls
                                          analytics_snapshots (standalone)
```

---

## Tables

### 1. `users`
The internal staff who use VANI. One user can be a doctor or bank agent.

| Column | Type | Description |
|---|---|---|
| `id` | INT PK | Internal ID |
| `name` | VARCHAR | Full name |
| `email` | VARCHAR UNIQUE | Used to link Clerk authentication |
| `password_hash` | VARCHAR | Legacy password field (may be empty) |
| `role` | ENUM | `doctor`, `bank_agent`, `admin` |
| `organisation` | VARCHAR | Hospital or bank name |
| `fcm_token` | VARCHAR | Firebase push-notification token |
| `created_at` | DATETIME | Account creation timestamp |

> **Key point**: Clerk (the auth provider) stores users externally. The app links Clerk to VANI by matching `clerk_user.emailAddresses` to `users.email`.

---

### 2. `patients`
Healthcare domain entities — people who receive medical care.

| Column | Type | Description |
|---|---|---|
| `id` | INT PK | |
| `name` | VARCHAR | Full name |
| `phone_number` | VARCHAR | Contact number |
| `age` | INT | Age in years |
| `gender` | VARCHAR | `male`, `female`, `other` |
| `blood_group` | VARCHAR | e.g. `A+`, `O-` |
| `emergency_contact_name` | VARCHAR | Relative or guardian |
| `emergency_contact_phone` | VARCHAR | |
| `known_allergies` | JSON string | e.g. `["Penicillin","Dust"]` |
| `chronic_conditions` | JSON string | e.g. `["Diabetes","Hypertension"]` |
| `current_medications` | JSON string | e.g. `["Metformin 500mg"]` |
| `past_surgeries` | JSON string | e.g. `["Appendectomy 2019"]` |
| `family_history` | TEXT | Free-text family medical history |
| `insurance_id` | VARCHAR | Health insurance policy number |
| `created_at` | DATETIME | When the profile was created |

> **Note**: Array fields are stored as **JSON strings**, not native arrays. Always parse with `JSON.parse()` before use.

---

### 3. `customers`
Finance domain entities — loan borrowers or debt-recovery targets.

| Column | Type | Description |
|---|---|---|
| `id` | INT PK | |
| `name` | VARCHAR | Full name |
| `phone_number` | VARCHAR | |
| `loan_account_number` | VARCHAR UNIQUE | Bank loan account ID |
| `outstanding_amount` | DECIMAL(10,2) | Remaining debt in INR |
| `due_date` | DATE | When next payment is due |
| `created_at` | DATETIME | |

---

### 4. `sessions`
The central table — every voice conversation creates one row here.

| Column | Type | Description |
|---|---|---|
| `id` | INT PK | |
| `user_id` | INT FK → users | The doctor or agent who ran the session |
| `patient_id` | INT FK → patients | Set if domain = healthcare |
| `customer_id` | INT FK → customers | Set if domain = finance |
| `domain` | ENUM | `healthcare` or `finance` |
| `mode` | ENUM | `recording`, `ai_call`, `manual_call` |
| `status` | ENUM | `active`, `completed`, `pending_review`, `approved` |
| `language_detected` | VARCHAR | ISO code e.g. `hi`, `en`, `kn`, `ta` |
| `duration_seconds` | INT | Length of conversation |
| `created_at` | DATETIME | When session started |
| `completed_at` | DATETIME | When session ended |

> **Key constraint**: Either `patient_id` OR `customer_id` is non-null (never both), matching the `domain`.

---

### 5. `transcripts`
Line-by-line transcription of each session's audio.

| Column | Type | Description |
|---|---|---|
| `id` | INT PK | |
| `session_id` | INT FK → sessions | |
| `speaker_label` | VARCHAR | e.g. `SPEAKER_00`, `SPEAKER_01` |
| `speaker_role` | ENUM | `physician`, `patient`, `agent`, `customer` |
| `text` | TEXT | The spoken words |
| `language` | VARCHAR | Language of this line |
| `timestamp_seconds` | DECIMAL | Seconds from start of audio |
| `created_at` | DATETIME | |

---

### 6. `sentiment_analysis`
One row per session. AI-generated emotional and cooperation analysis.

| Column | Type | Description |
|---|---|---|
| `id` | INT PK | |
| `session_id` | INT FK → sessions UNIQUE | One-to-one with sessions |
| `overall_sentiment` | ENUM | `positive`, `neutral`, `negative`, `frustrated` |
| `stress_level` | ENUM | `low`, `medium`, `high` |
| `cooperation_score` | DECIMAL | 0–10 score |
| `summary` | TEXT | AI-written paragraph |
| `ai_recommendation` | TEXT | What AI suggests doing next |
| `created_at` | DATETIME | |

---

### 7. `healthcare_reports`
Structured medical note extracted from a session (healthcare only).

| Column | Type | Description |
|---|---|---|
| `id` | INT PK | |
| `session_id` | INT FK → sessions | |
| `patient_id` | INT FK → patients | Denormalized for fast lookup |
| `chief_complaint` | TEXT | Main symptom the patient reported |
| `severity` | ENUM | `mild`, `moderate`, `severe` |
| `visit_type` | ENUM | `first_visit`, `follow_up`, `emergency` |
| `symptoms` | JSON string | `["fever","headache"]` |
| `current_medications` | JSON string | Medications at time of visit |
| `allergies` | JSON string | Confirmed allergies |
| `clinical_observations` | TEXT | Doctor's observations |
| `diagnosis` | TEXT | Final diagnosis |
| `treatment_plan` | TEXT | Prescribed treatment |
| `follow_up_date` | DATE | When to review next |
| `risk_indicators` | JSON string | e.g. `["high_bp","fall_risk"]` |
| `referred_to` | VARCHAR | Specialist referral if any |
| `created_at` | DATETIME | |

---

### 8. `finance_reports`
Structured payment/call outcome from a session (finance only).

| Column | Type | Description |
|---|---|---|
| `id` | INT PK | |
| `session_id` | INT FK → sessions | |
| `customer_id` | INT FK → customers | Denormalized |
| `payment_status` | ENUM | `paid`, `unpaid`, `partial`, `promised` |
| `amount_paid` | DECIMAL(10,2) | Amount collected in INR |
| `payment_date` | DATE | When they paid |
| `payment_mode` | VARCHAR | `cash`, `upi`, `bank_transfer` |
| `promise_to_pay_date` | DATE | Date customer promised to pay |
| `reason_for_nonpayment` | TEXT | Why they haven't paid |
| `next_action` | ENUM | `follow_up`, `legal`, `resolved`, `write_off` |
| `escalation_required` | BOOLEAN | Escalation flag |
| `executive_notes` | TEXT | Agent's notes |
| `created_at` | DATETIME | |

---

### 9. `alerts`
Automated notifications fired when something critical is detected.

| Column | Type | Description |
|---|---|---|
| `id` | INT PK | |
| `session_id` | INT FK → sessions | |
| `alert_type` | ENUM | `critical_symptom`, `payment_risk`, `escalation` |
| `severity` | ENUM | `low`, `medium`, `critical` |
| `trigger_text` | TEXT | Transcript snippet that triggered it |
| `message` | TEXT | Plain-English description |
| `sent_to_doctor` | BOOLEAN | |
| `sent_to_patient` | BOOLEAN | |
| `sent_to_emergency` | BOOLEAN | |
| `acknowledged_at` | DATETIME | NULL = unacknowledged |
| `created_at` | DATETIME | |

---

### 10. `monitoring_programs`
Long-term care programs set up after a healthcare session.

| Column | Type | Description |
|---|---|---|
| `id` | INT PK | |
| `patient_id` | INT FK → patients | |
| `origin_session_id` | INT FK → sessions | Session that created this |
| `doctor_id` | INT FK → users | Assigned doctor |
| `program_type` | VARCHAR | e.g. `diabetes_management` |
| `status` | ENUM | `active`, `completed`, `paused` |
| `start_date` | DATE | |
| `end_date` | DATE | |
| `notes` | TEXT | |
| `created_at` | DATETIME | |

---

### 11. `scheduled_calls`
Future AI or manual call-back planned after a finance session.

| Column | Type | Description |
|---|---|---|
| `id` | INT PK | |
| `customer_id` | INT FK → customers | |
| `origin_session_id` | INT FK → sessions | Session that scheduled this |
| `phone_number` | VARCHAR | Number to call |
| `scheduled_time` | DATETIME | When to call |
| `reason` | TEXT | Why this call is scheduled |
| `status` | ENUM | `pending`, `initiated`, `completed`, `failed` |
| `created_at` | DATETIME | |

---

### 12. `analytics_snapshots`
Pre-aggregated daily summaries (for fast dashboard queries without full scans).

| Column | Type | Description |
|---|---|---|
| `id` | INT PK | |
| `snapshot_date` | DATE | Date this snapshot covers |
| `domain` | ENUM | `healthcare` or `finance` |
| `total_sessions` | INT | |
| `avg_duration_seconds` | INT | |
| `avg_cooperation_score` | DECIMAL | |
| `total_alerts` | INT | |
| `critical_alerts` | INT | |
| `created_at` | DATETIME | |

---

## Key Relationships

| From | To | FK | Cardinality |
|---|---|---|---|
| `sessions` | `users` | `user_id` | Many → One |
| `sessions` | `patients` | `patient_id` | Many → One (nullable) |
| `sessions` | `customers` | `customer_id` | Many → One (nullable) |
| `transcripts` | `sessions` | `session_id` | Many → One |
| `sentiment_analysis` | `sessions` | `session_id` | One-to-One |
| `healthcare_reports` | `sessions` | `session_id` | Many → One |
| `healthcare_reports` | `patients` | `patient_id` | Many → One |
| `finance_reports` | `sessions` | `session_id` | Many → One |
| `finance_reports` | `customers` | `customer_id` | Many → One |
| `alerts` | `sessions` | `session_id` | Many → One |
| `monitoring_programs` | `patients` | `patient_id` | Many → One |
| `monitoring_programs` | `sessions` | `origin_session_id` | Many → One |
| `monitoring_programs` | `users` | `doctor_id` | Many → One |
| `scheduled_calls` | `customers` | `customer_id` | Many → One |
| `scheduled_calls` | `sessions` | `origin_session_id` | Many → One |

---

## Common Query Patterns

### Full session with related entities
```sql
SELECT s.*, u.name AS user_name, p.name AS patient_name, c.name AS customer_name
FROM sessions s
LEFT JOIN users u ON u.id = s.user_id
LEFT JOIN patients p ON p.id = s.patient_id
LEFT JOIN customers c ON c.id = s.customer_id
WHERE s.id = 42;
```

### Open alerts by severity
```sql
SELECT severity, COUNT(*) AS cnt
FROM alerts
WHERE acknowledged_at IS NULL
GROUP BY severity;
```

### Sessions for a Clerk user (looked up by email)
```sql
SELECT s.*
FROM sessions s
JOIN users u ON u.id = s.user_id
WHERE u.email = 'doctor@hospital.com'
ORDER BY s.created_at DESC;
```

### Daily session trend — last 7 days
```sql
SELECT DATE(created_at) AS day, COUNT(*) AS sessions
FROM sessions
WHERE created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)
GROUP BY DATE(created_at)
ORDER BY day;
```

### Overdue customers
```sql
SELECT id, name, outstanding_amount, due_date
FROM customers
WHERE due_date < CURDATE()
ORDER BY due_date ASC;
```

---

## Service Layer

All DB access goes through `lib/services/*.service.ts`. Raw SQL is executed via `lib/db.ts`:

```ts
// lib/db.ts
export async function query<T>(sql: string, ...params: unknown[]): Promise<T[]>
export async function queryOne<T>(sql: string, ...params: unknown[]): Promise<T | null>
export async function execute(sql: string, ...params: unknown[]): Promise<void>
```

These wrap `prisma.$queryRawUnsafe` — still using Prisma's connection pool, but writing the SQL yourself.

| Service File | Responsible for |
|---|---|
| `basic.service.ts` | Shared utils, users, patient/customer lists, session lookups, search |
| `sessions.service.ts` | Counts, user-scoped sessions, mock data for fallback |
| `alerts.service.ts` | Alert queries, counts, trend data |
| `dashboard.service.ts` | Overview KPIs, trends, language/sentiment/condition breakdowns |
| `callscheduling.service.ts` | Weekly calendar, upcoming/past scheduled calls |
| `voice.service.ts` | Session detail, transcripts, AI extraction results |
| `home.service.ts` | Workspace summary, activity feed |
| `userprofile.service.ts` | Patient and customer full profile pages |
