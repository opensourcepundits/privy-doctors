CREATE TABLE users (
  id serial PRIMARY KEY,
  email text UNIQUE NOT NULL,
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('doctor', 'patient')),
  name text NOT NULL
);

CREATE TABLE doctors (
  id serial PRIMARY KEY,
  user_id int UNIQUE REFERENCES users(id),
  name text NOT NULL,
  credentials text NOT NULL,
  specialty text NOT NULL,
  gender text NOT NULL CHECK (gender IN ('Female', 'Male')),
  npi text,
  practice text NOT NULL,
  location text NOT NULL,
  location_pin_url text,
  phone text,
  sharing_settings jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE patients (
  id serial PRIMARY KEY,
  user_id int UNIQUE REFERENCES users(id),
  primary_doctor_id int REFERENCES doctors(id),
  pid text UNIQUE NOT NULL,
  record_token text UNIQUE,
  first_name text NOT NULL,
  last_name text NOT NULL,
  other_names text,
  dob date,
  sex text NOT NULL,
  blood_type text,
  allergies jsonb NOT NULL DEFAULT '[]'::jsonb,
  conditions jsonb NOT NULL DEFAULT '[]'::jsonb,
  surgeries jsonb NOT NULL DEFAULT '[]'::jsonb,
  phone text,
  nic text UNIQUE,
  passport text UNIQUE,
  concierge_note text,
  insurance_name text,
  insurance_group text,
  insurance_member text,
  pharmacy_name text,
  pharmacy_address text,
  pharmacy_phone text
);

CREATE TABLE appointments (
  id serial PRIMARY KEY,
  patient_id int NOT NULL REFERENCES patients(id),
  doctor_id int NOT NULL REFERENCES doctors(id),
  starts_at timestamp NOT NULL,
  duration_min int NOT NULL,
  title text NOT NULL,
  reason text NOT NULL,
  status text NOT NULL,
  location text,
  last_visit_label text
);

CREATE TABLE availability (
  id serial PRIMARY KEY,
  doctor_id int NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('clinic', 'home')),
  weekday int NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_time time NOT NULL,
  end_time time NOT NULL,
  CHECK (end_time > start_time)
);

CREATE TABLE encounters (
  id serial PRIMARY KEY,
  patient_id int NOT NULL REFERENCES patients(id),
  doctor_name text NOT NULL,
  doctor_role text NOT NULL,
  practice text,
  occurred_on date NOT NULL,
  kind text NOT NULL,
  focus text NOT NULL,
  findings text,
  plan text,
  location text,
  status text NOT NULL DEFAULT 'finalized'
);

CREATE TABLE vitals (
  id serial PRIMARY KEY,
  patient_id int NOT NULL REFERENCES patients(id),
  recorded_at timestamp NOT NULL,
  systolic int,
  diastolic int,
  heart_rate int,
  source text NOT NULL,
  note text
);

CREATE TABLE prescriptions (
  id serial PRIMARY KEY,
  patient_id int NOT NULL REFERENCES patients(id),
  code text NOT NULL,
  prescriber text NOT NULL,
  specialty text,
  facility text,
  pharmacy text,
  ordered_at timestamp NOT NULL,
  status text NOT NULL,
  auth_through text,
  course_label text,
  completes_on date
);

CREATE TABLE prescription_items (
  id serial PRIMARY KEY,
  prescription_id int NOT NULL REFERENCES prescriptions(id) ON DELETE CASCADE,
  name text NOT NULL,
  strength text,
  form text,
  route text,
  frequency text,
  sig text,
  quantity int,
  supply_label text,
  refills text,
  schedule_slot text,
  schedule_detail text,
  remaining_label text,
  due_label text,
  sort_order int NOT NULL DEFAULT 0,
  completes_on date
);

CREATE TABLE medicines (
  id serial PRIMARY KEY,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  doctors jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE UNIQUE INDEX medicines_name_key ON medicines (lower(name));

CREATE TABLE dose_logs (
  id serial PRIMARY KEY,
  patient_id int NOT NULL REFERENCES patients(id),
  item_name text NOT NULL,
  slot text NOT NULL,
  label text NOT NULL,
  status text NOT NULL,
  log_date date NOT NULL
);

CREATE TABLE labs (
  id serial PRIMARY KEY,
  patient_id int NOT NULL REFERENCES patients(id),
  name text NOT NULL,
  category text NOT NULL,
  collected_on date,
  due_label text,
  facility text,
  status text NOT NULL,
  ordering_md text,
  specimen text,
  panel_id text,
  note text,
  acknowledged boolean NOT NULL DEFAULT false,
  report_path text
);

CREATE TABLE lab_results (
  id serial PRIMARY KEY,
  lab_id int NOT NULL REFERENCES labs(id) ON DELETE CASCADE,
  name text NOT NULL,
  detail text,
  value_num numeric,
  value_text text,
  unit text,
  ref_low numeric,
  ref_high numeric,
  flag text,
  sort_order int NOT NULL DEFAULT 0
);

CREATE TABLE imaging_studies (
  id serial PRIMARY KEY,
  patient_id int NOT NULL REFERENCES patients(id),
  modality text NOT NULL,
  title text NOT NULL,
  performed_on date,
  facility text,
  equipment text,
  radiologist text,
  protocol text,
  summary text,
  impression text,
  meta text,
  calcium_score int,
  patient_quote text,
  outlook text,
  vessels jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL,
  image_path text,
  report_path text
);

CREATE TABLE care_orders (
  id serial PRIMARY KEY,
  patient_id int NOT NULL REFERENCES patients(id),
  kind text NOT NULL,
  title text NOT NULL,
  ordered_by text NOT NULL,
  status text NOT NULL,
  schedule_label text,
  facility text,
  instructions text
);

CREATE TABLE invoices (
  id serial PRIMARY KEY,
  patient_id int NOT NULL REFERENCES patients(id),
  code text NOT NULL,
  title text NOT NULL,
  issued_on date NOT NULL,
  due_on date,
  status text NOT NULL,
  insurance_note text,
  patient_due numeric NOT NULL,
  paid_via text,
  paid_on date
);

CREATE TABLE invoice_lines (
  id serial PRIMARY KEY,
  invoice_id int NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  description text NOT NULL,
  amount numeric NOT NULL
);

CREATE TABLE consultations (
  id serial PRIMARY KEY,
  patient_id int NOT NULL REFERENCES patients(id),
  doctor_id int NOT NULL REFERENCES doctors(id),
  code text NOT NULL,
  edit_copy boolean NOT NULL DEFAULT false,
  status text NOT NULL,
  modality text NOT NULL,
  narrative text,
  pharmacy text,
  completes_on date,
  started_at timestamptz NOT NULL,
  ended_at timestamptz
);

CREATE TABLE consultation_entries (
  id serial PRIMARY KEY,
  consultation_id int NOT NULL REFERENCES consultations(id) ON DELETE CASCADE,
  kind text NOT NULL,
  label text NOT NULL,
  detail text
);

CREATE TABLE consultation_orders (
  id serial PRIMARY KEY,
  consultation_id int NOT NULL REFERENCES consultations(id) ON DELETE CASCADE,
  kind text NOT NULL,
  title text NOT NULL,
  detail text,
  note text,
  completes_on date
);

CREATE TABLE patient_tasks (
  id serial PRIMARY KEY,
  patient_id int NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  consultation_id int NOT NULL REFERENCES consultations(id) ON DELETE CASCADE,
  order_id int REFERENCES consultation_orders(id) ON DELETE SET NULL,
  title text NOT NULL,
  detail text,
  note text,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'received')),
  file_name text,
  stored_name text,
  file_bytes bytea,
  uploaded_at timestamp
);

CREATE TABLE refill_requests (
  id serial PRIMARY KEY,
  patient_id int NOT NULL REFERENCES patients(id),
  prescription_id int REFERENCES prescriptions(id),
  created_at timestamp NOT NULL DEFAULT now(),
  status text NOT NULL
);

CREATE TABLE practice_metrics (
  id serial PRIMARY KEY,
  sort_order int NOT NULL,
  label text NOT NULL,
  value text NOT NULL,
  caption text NOT NULL,
  delta text NOT NULL
);

CREATE TABLE modality_volumes (
  id serial PRIMARY KEY,
  sort_order int NOT NULL,
  name text NOT NULL,
  units int NOT NULL,
  share numeric NOT NULL
);

CREATE TABLE cohorts (
  id serial PRIMARY KEY,
  sort_order int NOT NULL,
  name text NOT NULL,
  patients int NOT NULL,
  share numeric NOT NULL
);

CREATE TABLE referral_sources (
  id serial PRIMARY KEY,
  sort_order int NOT NULL,
  name text NOT NULL,
  channel text NOT NULL,
  share numeric NOT NULL,
  patients int NOT NULL
);

CREATE TABLE practice_notes (
  id serial PRIMARY KEY,
  body text NOT NULL
);

CREATE TABLE referrals (
  id serial PRIMARY KEY,
  patient_id int NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  from_doctor_id int NOT NULL REFERENCES doctors(id),
  to_doctor_id int NOT NULL REFERENCES doctors(id),
  source_consult_id int REFERENCES consultations(id) ON DELETE SET NULL,
  order_id int REFERENCES consultation_orders(id) ON DELETE SET NULL,
  follow_consult_id int REFERENCES consultations(id) ON DELETE SET NULL,
  note text,
  status text NOT NULL DEFAULT 'incoming' CHECK (status IN ('incoming', 'in_session', 'completed')),
  created_at timestamp NOT NULL
);

CREATE TABLE patient_access (
  id serial PRIMARY KEY,
  patient_id int NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  doctor_id int NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('pending', 'granted', 'denied', 'revoked')),
  source text NOT NULL CHECK (source IN ('primary', 'appointment', 'referral', 'qr', 'code', 'request', 'registered')),
  created_at timestamp NOT NULL,
  UNIQUE (patient_id, doctor_id)
);

CREATE TABLE access_codes (
  id serial PRIMARY KEY,
  patient_id int NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  code text NOT NULL UNIQUE,
  created_at timestamp NOT NULL,
  expires_at timestamp NOT NULL,
  used_at timestamp,
  used_by int REFERENCES doctors(id)
);

CREATE TABLE self_reports (
  id serial PRIMARY KEY,
  patient_id int NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  occurred_on date NOT NULL,
  ended_on date,
  title text NOT NULL,
  detail text,
  duration text,
  severity text,
  meds_taken text,
  ongoing boolean NOT NULL DEFAULT false,
  created_at timestamp NOT NULL,
  kind text,
  location text,
  doctors_seen text
);

CREATE TABLE self_report_edits (
  id serial PRIMARY KEY,
  report_id int NOT NULL REFERENCES self_reports(id) ON DELETE CASCADE,
  changed_at timestamp NOT NULL,
  changes jsonb NOT NULL
);

CREATE TABLE notifications (
  id serial PRIMARY KEY,
  user_id int NOT NULL REFERENCES users(id),
  title text NOT NULL,
  body text NOT NULL,
  created_at timestamp NOT NULL,
  seen_at timestamp
);

CREATE TABLE sessions (
  id text PRIMARY KEY,
  user_id int NOT NULL REFERENCES users(id),
  expires_at timestamp NOT NULL
);

ALTER TABLE encounters ADD COLUMN IF NOT EXISTS consultation_id int REFERENCES consultations(id) ON DELETE SET NULL;

ALTER TABLE notifications ADD COLUMN IF NOT EXISTS seen_at timestamp;

ALTER TABLE appointments ADD COLUMN IF NOT EXISTS response_note text;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS responded_at timestamp;

ALTER TABLE consultations ADD COLUMN IF NOT EXISTS uid text;
ALTER TABLE consultations ADD COLUMN IF NOT EXISTS edit_copy boolean NOT NULL DEFAULT false;
ALTER TABLE consultation_orders ADD COLUMN IF NOT EXISTS uid text;
ALTER TABLE consultation_orders ADD COLUMN IF NOT EXISTS tags text;
ALTER TABLE patient_tasks ADD COLUMN IF NOT EXISTS uid text;
ALTER TABLE patient_tasks ADD COLUMN IF NOT EXISTS order_uid text;
ALTER TABLE care_orders ADD COLUMN IF NOT EXISTS uid text;
ALTER TABLE care_orders ADD COLUMN IF NOT EXISTS consultation_uid text;
ALTER TABLE care_orders ADD COLUMN IF NOT EXISTS order_uid text;
ALTER TABLE labs ADD COLUMN IF NOT EXISTS uid text;
ALTER TABLE labs ADD COLUMN IF NOT EXISTS consultation_uid text;
ALTER TABLE labs ADD COLUMN IF NOT EXISTS order_uid text;

CREATE UNIQUE INDEX IF NOT EXISTS consultations_uid_key ON consultations (uid);
CREATE UNIQUE INDEX IF NOT EXISTS consultation_orders_uid_key ON consultation_orders (uid);
CREATE UNIQUE INDEX IF NOT EXISTS patient_tasks_uid_key ON patient_tasks (uid);
CREATE UNIQUE INDEX IF NOT EXISTS care_orders_uid_key ON care_orders (uid);
CREATE UNIQUE INDEX IF NOT EXISTS labs_uid_key ON labs (uid);

CREATE TABLE IF NOT EXISTS self_report_files (
  id serial PRIMARY KEY,
  report_id int NOT NULL REFERENCES self_reports(id) ON DELETE CASCADE,
  file_name text NOT NULL,
  stored_name text NOT NULL,
  content_type text NOT NULL,
  created_at timestamp NOT NULL,
  bytes bytea
);

ALTER TABLE patient_tasks ADD COLUMN IF NOT EXISTS file_bytes bytea;
ALTER TABLE self_report_files ADD COLUMN IF NOT EXISTS bytes bytea;
ALTER TABLE prescription_items DROP COLUMN IF EXISTS indication;

CREATE TABLE IF NOT EXISTS prescription_photos (
  id serial PRIMARY KEY,
  consultation_id integer NOT NULL REFERENCES consultations(id) ON DELETE CASCADE,
  file_name text NOT NULL,
  stored_name text NOT NULL,
  content_type text NOT NULL,
  created_at timestamp NOT NULL,
  bytes bytea
);

ALTER TABLE prescription_photos ADD COLUMN IF NOT EXISTS bytes bytea;

ALTER TABLE patients ALTER COLUMN dob DROP NOT NULL;

ALTER TABLE patients ADD COLUMN IF NOT EXISTS invite_token text;
CREATE UNIQUE INDEX IF NOT EXISTS patients_invite_token_key ON patients (invite_token);

CREATE TABLE IF NOT EXISTS signup_invites (
  token text PRIMARY KEY,
  patient_id int NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  created_at timestamp NOT NULL
);
CREATE INDEX IF NOT EXISTS signup_invites_patient_id_idx ON signup_invites (patient_id);

CREATE TABLE IF NOT EXISTS medical_certificates (
  id serial PRIMARY KEY,
  consultation_id int NOT NULL UNIQUE REFERENCES consultations(id) ON DELETE CASCADE,
  patient_id int NOT NULL REFERENCES patients(id),
  doctor_id int NOT NULL REFERENCES doctors(id),
  code text,
  reason text NOT NULL,
  rest_from date NOT NULL,
  rest_until date NOT NULL,
  issued_on date NOT NULL,
  status text NOT NULL,
  created_at timestamp NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS medical_certificates_code_key ON medical_certificates (code) WHERE code IS NOT NULL;

CREATE TABLE IF NOT EXISTS self_report_alerts (
  id serial PRIMARY KEY,
  report_id int NOT NULL REFERENCES self_reports(id) ON DELETE CASCADE,
  doctor_id int NOT NULL REFERENCES doctors(id),
  created_at timestamp NOT NULL,
  UNIQUE (report_id, doctor_id)
);

CREATE TABLE IF NOT EXISTS vaccinations (
  id serial PRIMARY KEY,
  patient_id int NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  consultation_id int REFERENCES consultations(id) ON DELETE CASCADE,
  order_id int REFERENCES consultation_orders(id) ON DELETE SET NULL,
  task_id int REFERENCES patient_tasks(id) ON DELETE SET NULL,
  doctor_id int REFERENCES doctors(id) ON DELETE SET NULL,
  name text NOT NULL,
  given_on date,
  source text NOT NULL CHECK (source IN ('given', 'ordered', 'self')),
  status text NOT NULL CHECK (status IN ('done', 'ordered')),
  note text,
  lot text,
  site text,
  proof_name text,
  proof_type text,
  proof_bytes bytea,
  created_at timestamp NOT NULL,
  eyes_only boolean NOT NULL DEFAULT false
);

CREATE INDEX IF NOT EXISTS vaccinations_patient_id_idx ON vaccinations (patient_id);
CREATE UNIQUE INDEX IF NOT EXISTS vaccinations_task_id_key ON vaccinations (task_id) WHERE task_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS colleague_invites (
  token text PRIMARY KEY,
  doctor_id int NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  created_at timestamp NOT NULL,
  claimed_at timestamp,
  claimed_doctor_id int REFERENCES doctors(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS colleague_invites_doctor_id_idx ON colleague_invites (doctor_id);
CREATE UNIQUE INDEX IF NOT EXISTS colleague_invites_open_doctor_idx ON colleague_invites (doctor_id) WHERE claimed_at IS NULL;

ALTER TABLE patients ADD COLUMN IF NOT EXISTS other_names text;
ALTER TABLE patients ADD COLUMN IF NOT EXISTS nic_bidx text;
ALTER TABLE patients ADD COLUMN IF NOT EXISTS passport_bidx text;
ALTER TABLE patients DROP CONSTRAINT IF EXISTS patients_nic_key;
ALTER TABLE patients DROP CONSTRAINT IF EXISTS patients_passport_key;
CREATE UNIQUE INDEX IF NOT EXISTS patients_nic_bidx_key ON patients (nic_bidx) WHERE nic_bidx IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS patients_passport_bidx_key ON patients (passport_bidx) WHERE passport_bidx IS NOT NULL;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS patient_id int;

CREATE TABLE IF NOT EXISTS patient_keys (
  patient_id int PRIMARY KEY,
  wrapped_dek text NOT NULL,
  kek_version int NOT NULL
);

CREATE TABLE IF NOT EXISTS chart_crypto_state (
  id int PRIMARY KEY,
  backfill_done boolean NOT NULL
);

ALTER TABLE self_reports ADD COLUMN IF NOT EXISTS added_by_patient_id int REFERENCES patients(id);
ALTER TABLE self_reports ADD COLUMN IF NOT EXISTS kind text;
ALTER TABLE self_reports ADD COLUMN IF NOT EXISTS location text;
ALTER TABLE self_reports ADD COLUMN IF NOT EXISTS doctors_seen text;
ALTER TABLE self_reports ADD COLUMN IF NOT EXISTS ended_on date;

UPDATE care_orders
SET status = CASE status
	WHEN 'Routine' THEN 'Low'
	WHEN 'Urgent' THEN 'Medium'
	WHEN 'STAT' THEN 'High'
	ELSE status
END
WHERE kind = 'diagnostic' AND status IN ('Routine', 'Urgent', 'STAT');
ALTER TABLE imaging_studies ADD COLUMN IF NOT EXISTS added_by_patient_id int REFERENCES patients(id);
ALTER TABLE imaging_studies ADD COLUMN IF NOT EXISTS added_file_type text;

-- Notes a patient leaves on one medicine or treatment line of a prescription,
-- kept for the patient and their doctors. Examples: "Made me drowsy",
-- "Had an allergic reaction to this", "Was not effective".
CREATE TABLE IF NOT EXISTS prescription_item_notes (
  id serial PRIMARY KEY,
  patient_id int NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  prescription_item_id int NOT NULL REFERENCES prescription_items(id) ON DELETE CASCADE,
  body text NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS prescription_item_notes_item_idx
  ON prescription_item_notes (prescription_item_id);

CREATE INDEX IF NOT EXISTS prescription_item_notes_patient_idx
  ON prescription_item_notes (patient_id, created_at);

CREATE TABLE IF NOT EXISTS patient_trustees (
  id serial PRIMARY KEY,
  patient_id int NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  trustee_patient_id int NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  view_chart boolean NOT NULL DEFAULT true,
  accept_access boolean NOT NULL DEFAULT false,
  add_records boolean NOT NULL DEFAULT false,
  created_at timestamp NOT NULL,
  UNIQUE (patient_id, trustee_patient_id)
);

ALTER TABLE patient_tasks ALTER COLUMN consultation_id DROP NOT NULL;

CREATE TABLE IF NOT EXISTS monitoring_plans (
  id serial PRIMARY KEY,
  patient_id int NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  consultation_id int REFERENCES consultations(id) ON DELETE CASCADE,
  order_id int REFERENCES consultation_orders(id) ON DELETE CASCADE,
  task_id int REFERENCES patient_tasks(id) ON DELETE CASCADE,
  doctor_id int REFERENCES doctors(id) ON DELETE SET NULL,
  source text NOT NULL DEFAULT 'ordered',
  status text NOT NULL DEFAULT 'active',
  title text NOT NULL,
  instructions text,
  formula jsonb NOT NULL,
  starts_on date NOT NULL,
  ends_on date,
  created_at timestamp NOT NULL DEFAULT now(),
  completed_at timestamp,
  eyes_only boolean NOT NULL DEFAULT false
);

CREATE INDEX IF NOT EXISTS monitoring_plans_patient_idx
  ON monitoring_plans (patient_id, status, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS monitoring_plans_task_uidx
  ON monitoring_plans (task_id)
  WHERE task_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS monitoring_entries (
  id serial PRIMARY KEY,
  plan_id int NOT NULL REFERENCES monitoring_plans(id) ON DELETE CASCADE,
  patient_id int NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  recorded_at timestamp NOT NULL,
  recorded_date date NOT NULL,
  slot_id text,
  slot_label text,
  readings jsonb NOT NULL,
  note text,
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS monitoring_entries_plan_time_idx
  ON monitoring_entries (plan_id, recorded_at ASC);

CREATE INDEX IF NOT EXISTS monitoring_entries_patient_time_idx
  ON monitoring_entries (patient_id, recorded_at DESC);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id serial PRIMARY KEY,
  user_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  user_agent text,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS push_subscriptions_user_idx
  ON push_subscriptions (user_id);

CREATE TABLE IF NOT EXISTS notification_preferences (
  user_id int PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  push_enabled boolean NOT NULL DEFAULT true,
  tasks_assigned boolean NOT NULL DEFAULT true,
  appointment_requested boolean NOT NULL DEFAULT true,
  appointment_approved boolean NOT NULL DEFAULT true,
  appointment_cancelled boolean NOT NULL DEFAULT true,
  chart_access_requested boolean NOT NULL DEFAULT true,
  invoice_issued boolean NOT NULL DEFAULT true,
  consultation_finalized boolean NOT NULL DEFAULT true,
  chart_access_approved boolean NOT NULL DEFAULT true,
  self_report_alert boolean NOT NULL DEFAULT true,
  colleague_joined boolean NOT NULL DEFAULT true,
  updated_at timestamp NOT NULL DEFAULT now()
);

ALTER TABLE notification_preferences ADD COLUMN IF NOT EXISTS chart_access_requested boolean NOT NULL DEFAULT true;
ALTER TABLE notification_preferences ADD COLUMN IF NOT EXISTS invoice_issued boolean NOT NULL DEFAULT true;
ALTER TABLE notification_preferences ADD COLUMN IF NOT EXISTS consultation_finalized boolean NOT NULL DEFAULT true;
ALTER TABLE notification_preferences ADD COLUMN IF NOT EXISTS chart_access_approved boolean NOT NULL DEFAULT true;
ALTER TABLE notification_preferences ADD COLUMN IF NOT EXISTS self_report_alert boolean NOT NULL DEFAULT true;
ALTER TABLE notification_preferences ADD COLUMN IF NOT EXISTS colleague_joined boolean NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS event_shares (
  token text PRIMARY KEY,
  patient_id int NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  created_by_user_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_kind text NOT NULL CHECK (event_kind IN ('encounter', 'consultation', 'report', 'monitoring')),
  event_id int NOT NULL,
  created_at timestamp NOT NULL DEFAULT now(),
  expires_at timestamp,
  revoked_at timestamp
);

CREATE INDEX IF NOT EXISTS event_shares_lookup_idx
  ON event_shares (patient_id, event_kind, event_id, created_at DESC);

CREATE INDEX IF NOT EXISTS event_shares_creator_idx
  ON event_shares (created_by_user_id, created_at DESC);

ALTER TABLE doctors ADD COLUMN IF NOT EXISTS location_pin_url text;
ALTER TABLE doctors ADD COLUMN IF NOT EXISTS sharing_settings jsonb NOT NULL DEFAULT '{}'::jsonb;

-- ============================================================================
-- Standalone doctor-only PMS tables (DR_ONLY_*)
-- ============================================================================

CREATE TABLE IF NOT EXISTS dr_only_patients (
  id serial PRIMARY KEY,
  doctor_id int NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  pid text NOT NULL UNIQUE,
  first_name text NOT NULL,
  last_name text NOT NULL,
  other_names text,
  dob text,
  sex text NOT NULL,
  blood_type text,
  allergies jsonb NOT NULL DEFAULT '[]'::jsonb,
  conditions jsonb NOT NULL DEFAULT '[]'::jsonb,
  surgeries jsonb NOT NULL DEFAULT '[]'::jsonb,
  phone text,
  nic text,
  passport text,
  notes text,
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS dr_only_patients_doctor_idx
  ON dr_only_patients (doctor_id);

CREATE TABLE IF NOT EXISTS dr_only_appointments (
  id serial PRIMARY KEY,
  doctor_id int NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  patient_id int NOT NULL REFERENCES dr_only_patients(id) ON DELETE CASCADE,
  starts_at timestamp NOT NULL,
  duration_min int NOT NULL DEFAULT 30,
  title text NOT NULL,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'confirmed',
  location text,
  last_visit_label text,
  response_note text,
  responded_at timestamp,
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS dr_only_appointments_doctor_starts_idx
  ON dr_only_appointments (doctor_id, starts_at);

CREATE TABLE IF NOT EXISTS dr_only_consultations (
  id serial PRIMARY KEY,
  doctor_id int NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  patient_id int NOT NULL REFERENCES dr_only_patients(id) ON DELETE CASCADE,
  code text NOT NULL,
  uid text UNIQUE,
  edit_copy boolean NOT NULL DEFAULT false,
  status text NOT NULL,
  modality text NOT NULL DEFAULT 'in_person',
  narrative text,
  completes_on date,
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz
);

CREATE INDEX IF NOT EXISTS dr_only_consultations_doctor_patient_idx
  ON dr_only_consultations (doctor_id, patient_id, started_at DESC);

CREATE TABLE IF NOT EXISTS dr_only_consultation_entries (
  id serial PRIMARY KEY,
  consultation_id int NOT NULL REFERENCES dr_only_consultations(id) ON DELETE CASCADE,
  kind text NOT NULL,
  label text NOT NULL,
  detail text
);

CREATE INDEX IF NOT EXISTS dr_only_consultation_entries_consult_idx
  ON dr_only_consultation_entries (consultation_id);

CREATE TABLE IF NOT EXISTS dr_only_consultation_orders (
  id serial PRIMARY KEY,
  consultation_id int NOT NULL REFERENCES dr_only_consultations(id) ON DELETE CASCADE,
  uid text UNIQUE,
  kind text NOT NULL,
  title text NOT NULL,
  detail text,
  note text,
  tags text,
  completes_on date
);

CREATE INDEX IF NOT EXISTS dr_only_consultation_orders_consult_idx
  ON dr_only_consultation_orders (consultation_id);

CREATE TABLE IF NOT EXISTS dr_only_encounters (
  id serial PRIMARY KEY,
  doctor_id int NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  patient_id int NOT NULL REFERENCES dr_only_patients(id) ON DELETE CASCADE,
  consultation_id int REFERENCES dr_only_consultations(id) ON DELETE SET NULL,
  doctor_name text NOT NULL,
  doctor_role text NOT NULL,
  practice text,
  occurred_on date NOT NULL,
  kind text NOT NULL,
  focus text NOT NULL,
  findings text,
  plan text,
  location text,
  status text NOT NULL DEFAULT 'finalized'
);

CREATE INDEX IF NOT EXISTS dr_only_encounters_doctor_patient_idx
  ON dr_only_encounters (doctor_id, patient_id, occurred_on DESC);

CREATE TABLE IF NOT EXISTS dr_only_prescriptions (
  id serial PRIMARY KEY,
  doctor_id int NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  patient_id int NOT NULL REFERENCES dr_only_patients(id) ON DELETE CASCADE,
  consultation_id int REFERENCES dr_only_consultations(id) ON DELETE CASCADE,
  code text NOT NULL,
  prescriber text NOT NULL,
  specialty text,
  facility text,
  ordered_at timestamp NOT NULL,
  status text NOT NULL DEFAULT 'active',
  course_label text,
  completes_on date
);

CREATE INDEX IF NOT EXISTS dr_only_prescriptions_doctor_patient_idx
  ON dr_only_prescriptions (doctor_id, patient_id, ordered_at DESC);

CREATE TABLE IF NOT EXISTS dr_only_prescription_items (
  id serial PRIMARY KEY,
  prescription_id int NOT NULL REFERENCES dr_only_prescriptions(id) ON DELETE CASCADE,
  name text NOT NULL,
  strength text,
  form text,
  route text,
  frequency text,
  sig text,
  quantity int,
  supply_label text,
  refills text,
  schedule_detail text,
  sort_order int NOT NULL DEFAULT 0,
  completes_on date
);

CREATE INDEX IF NOT EXISTS dr_only_prescription_items_rx_idx
  ON dr_only_prescription_items (prescription_id);

CREATE TABLE IF NOT EXISTS dr_only_prescription_photos (
  id serial PRIMARY KEY,
  doctor_id int NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  patient_id int NOT NULL REFERENCES dr_only_patients(id) ON DELETE CASCADE,
  consultation_id int NOT NULL REFERENCES dr_only_consultations(id) ON DELETE CASCADE,
  file_name text NOT NULL,
  stored_name text NOT NULL,
  content_type text NOT NULL,
  created_at timestamp NOT NULL DEFAULT now(),
  bytes bytea
);

CREATE INDEX IF NOT EXISTS dr_only_prescription_photos_consult_idx
  ON dr_only_prescription_photos (consultation_id);

CREATE TABLE IF NOT EXISTS dr_only_labs (
  id serial PRIMARY KEY,
  doctor_id int NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  patient_id int NOT NULL REFERENCES dr_only_patients(id) ON DELETE CASCADE,
  uid text UNIQUE,
  consultation_uid text,
  order_uid text,
  name text NOT NULL,
  category text NOT NULL DEFAULT 'Laboratory',
  collected_on date,
  due_label text,
  facility text,
  status text NOT NULL DEFAULT 'ordered',
  ordering_md text,
  specimen text,
  panel_id text,
  note text,
  acknowledged boolean NOT NULL DEFAULT false,
  report_path text
);

CREATE INDEX IF NOT EXISTS dr_only_labs_doctor_patient_idx
  ON dr_only_labs (doctor_id, patient_id);

CREATE TABLE IF NOT EXISTS dr_only_lab_results (
  id serial PRIMARY KEY,
  lab_id int NOT NULL REFERENCES dr_only_labs(id) ON DELETE CASCADE,
  name text NOT NULL,
  detail text,
  value_num text,
  value_text text,
  unit text,
  ref_low numeric,
  ref_high numeric,
  flag text,
  sort_order int NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS dr_only_imaging_studies (
  id serial PRIMARY KEY,
  doctor_id int NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  patient_id int NOT NULL REFERENCES dr_only_patients(id) ON DELETE CASCADE,
  modality text NOT NULL,
  title text NOT NULL,
  performed_on date,
  facility text,
  equipment text,
  radiologist text,
  protocol text,
  summary text,
  impression text,
  meta text,
  calcium_score int,
  vessels jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'final',
  image_path text,
  report_path text
);

CREATE INDEX IF NOT EXISTS dr_only_imaging_studies_doctor_patient_idx
  ON dr_only_imaging_studies (doctor_id, patient_id);

CREATE TABLE IF NOT EXISTS dr_only_tasks (
  id serial PRIMARY KEY,
  doctor_id int NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  patient_id int NOT NULL REFERENCES dr_only_patients(id) ON DELETE CASCADE,
  consultation_id int NOT NULL REFERENCES dr_only_consultations(id) ON DELETE CASCADE,
  order_id int REFERENCES dr_only_consultation_orders(id) ON DELETE SET NULL,
  uid text UNIQUE,
  order_uid text,
  title text NOT NULL,
  detail text,
  note text,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'received')),
  file_name text,
  stored_name text,
  file_bytes bytea,
  uploaded_at timestamp
);

CREATE INDEX IF NOT EXISTS dr_only_tasks_doctor_patient_idx
  ON dr_only_tasks (doctor_id, patient_id);

CREATE TABLE IF NOT EXISTS dr_only_vaccinations (
  id serial PRIMARY KEY,
  doctor_id int NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  patient_id int NOT NULL REFERENCES dr_only_patients(id) ON DELETE CASCADE,
  consultation_id int REFERENCES dr_only_consultations(id) ON DELETE CASCADE,
  order_id int REFERENCES dr_only_consultation_orders(id) ON DELETE SET NULL,
  name text NOT NULL,
  given_on date,
  source text NOT NULL CHECK (source IN ('given', 'ordered')),
  status text NOT NULL CHECK (status IN ('done', 'ordered')),
  note text,
  lot text,
  site text,
  proof_name text,
  proof_type text,
  proof_bytes bytea,
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS dr_only_vaccinations_doctor_patient_idx
  ON dr_only_vaccinations (doctor_id, patient_id);

CREATE TABLE IF NOT EXISTS dr_only_monitoring_plans (
  id serial PRIMARY KEY,
  doctor_id int NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  patient_id int NOT NULL REFERENCES dr_only_patients(id) ON DELETE CASCADE,
  consultation_id int REFERENCES dr_only_consultations(id) ON DELETE CASCADE,
  order_id int REFERENCES dr_only_consultation_orders(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'active',
  title text NOT NULL,
  instructions text,
  formula jsonb NOT NULL,
  starts_on date NOT NULL,
  ends_on date,
  created_at timestamp NOT NULL DEFAULT now(),
  completed_at timestamp
);

CREATE INDEX IF NOT EXISTS dr_only_monitoring_plans_doctor_patient_idx
  ON dr_only_monitoring_plans (doctor_id, patient_id);

CREATE TABLE IF NOT EXISTS dr_only_monitoring_entries (
  id serial PRIMARY KEY,
  plan_id int NOT NULL REFERENCES dr_only_monitoring_plans(id) ON DELETE CASCADE,
  patient_id int NOT NULL REFERENCES dr_only_patients(id) ON DELETE CASCADE,
  recorded_at timestamp NOT NULL,
  recorded_date date NOT NULL,
  slot_id text,
  slot_label text,
  readings jsonb NOT NULL,
  note text,
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS dr_only_monitoring_entries_plan_idx
  ON dr_only_monitoring_entries (plan_id, recorded_at ASC);

CREATE TABLE IF NOT EXISTS dr_only_medical_certificates (
  id serial PRIMARY KEY,
  doctor_id int NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  patient_id int NOT NULL REFERENCES dr_only_patients(id) ON DELETE CASCADE,
  consultation_id int NOT NULL UNIQUE REFERENCES dr_only_consultations(id) ON DELETE CASCADE,
  code text UNIQUE,
  reason text NOT NULL,
  rest_from date NOT NULL,
  rest_until date NOT NULL,
  issued_on date NOT NULL,
  status text NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS dr_only_invoices (
  id serial PRIMARY KEY,
  doctor_id int NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  patient_id int NOT NULL REFERENCES dr_only_patients(id) ON DELETE CASCADE,
  consultation_id int REFERENCES dr_only_consultations(id) ON DELETE CASCADE,
  code text NOT NULL,
  title text NOT NULL,
  issued_on date NOT NULL,
  due_on date,
  status text NOT NULL DEFAULT 'pending',
  note text,
  patient_due numeric NOT NULL,
  paid_via text,
  paid_on date
);

CREATE INDEX IF NOT EXISTS dr_only_invoices_doctor_patient_idx
  ON dr_only_invoices (doctor_id, patient_id);

CREATE TABLE IF NOT EXISTS dr_only_invoice_lines (
  id serial PRIMARY KEY,
  invoice_id int NOT NULL REFERENCES dr_only_invoices(id) ON DELETE CASCADE,
  description text NOT NULL,
  amount numeric NOT NULL
);
