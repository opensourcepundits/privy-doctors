import {
	boolean,
	date,
	customType,
	integer,
	jsonb,
	numeric,
	pgTable,
	serial,
	text,
	time,
	timestamp,
	uniqueIndex
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
	id: serial('id').primaryKey(),
	email: text('email').notNull().unique(),
	passwordHash: text('password_hash').notNull(),
	role: text('role').notNull(),
	name: text('name').notNull()
});

export const doctors = pgTable('doctors', {
	id: serial('id').primaryKey(),
	userId: integer('user_id').references(() => users.id),
	name: text('name').notNull(),
	credentials: text('credentials').notNull(),
	specialty: text('specialty').notNull(),
	gender: text('gender').notNull(),
	npi: text('npi'),
	practice: text('practice').notNull(),
	location: text('location').notNull(),
	locationPinUrl: text('location_pin_url'),
	phone: text('phone'),
	sharingSettings: jsonb('sharing_settings').notNull().default({})
});

export const patients = pgTable('patients', {
	id: serial('id').primaryKey(),
	userId: integer('user_id').references(() => users.id),
	primaryDoctorId: integer('primary_doctor_id').references(() => doctors.id),
	pid: text('pid').notNull().unique(),
	recordToken: text('record_token').unique(),
	firstName: text('first_name').notNull(),
	lastName: text('last_name').notNull(),
	otherNames: text('other_names'),
	dob: text('dob'),
	sex: text('sex').notNull(),
	bloodType: text('blood_type'),
	allergies: jsonb('allergies').notNull(),
	conditions: jsonb('conditions').notNull(),
	surgeries: jsonb('surgeries').notNull(),
	phone: text('phone'),
	nic: text('nic'),
	nicBidx: text('nic_bidx'),
	passport: text('passport'),
	passportBidx: text('passport_bidx'),
	conciergeNote: text('concierge_note'),
	insuranceName: text('insurance_name'),
	insuranceGroup: text('insurance_group'),
	insuranceMember: text('insurance_member'),
	pharmacyName: text('pharmacy_name'),
	pharmacyAddress: text('pharmacy_address'),
	pharmacyPhone: text('pharmacy_phone'),
	inviteToken: text('invite_token').unique()
});

export const appointments = pgTable('appointments', {
	id: serial('id').primaryKey(),
	patientId: integer('patient_id').notNull(),
	doctorId: integer('doctor_id').notNull(),
	startsAt: timestamp('starts_at').notNull(),
	durationMin: integer('duration_min').notNull(),
	title: text('title').notNull(),
	reason: text('reason').notNull(),
	status: text('status').notNull(),
	location: text('location'),
	lastVisitLabel: text('last_visit_label'),
	responseNote: text('response_note'),
	respondedAt: timestamp('responded_at')
});

export const availability = pgTable('availability', {
	id: serial('id').primaryKey(),
	doctorId: integer('doctor_id').notNull().references(() => doctors.id),
	kind: text('kind').notNull(),
	weekday: integer('weekday').notNull(),
	startTime: time('start_time').notNull(),
	endTime: time('end_time').notNull()
});

export const encounters = pgTable('encounters', {
	id: serial('id').primaryKey(),
	patientId: integer('patient_id').notNull(),
	doctorName: text('doctor_name').notNull(),
	doctorRole: text('doctor_role').notNull(),
	practice: text('practice'),
	occurredOn: date('occurred_on').notNull(),
	kind: text('kind').notNull(),
	focus: text('focus').notNull(),
	findings: text('findings'),
	plan: text('plan'),
	location: text('location'),
	status: text('status').notNull(),
	consultationId: integer('consultation_id'),
	eyesOnly: boolean('eyes_only').notNull().default(false)
});

export const vitals = pgTable('vitals', {
	id: serial('id').primaryKey(),
	patientId: integer('patient_id').notNull(),
	recordedAt: timestamp('recorded_at').notNull(),
	systolic: text('systolic'),
	diastolic: text('diastolic'),
	heartRate: text('heart_rate'),
	source: text('source').notNull(),
	note: text('note')
});

export const prescriptions = pgTable('prescriptions', {
	id: serial('id').primaryKey(),
	patientId: integer('patient_id').notNull(),
	code: text('code').notNull(),
	prescriber: text('prescriber').notNull(),
	specialty: text('specialty'),
	facility: text('facility'),
	pharmacy: text('pharmacy'),
	orderedAt: timestamp('ordered_at').notNull(),
	status: text('status').notNull(),
	eyesOnly: boolean('eyes_only').notNull().default(false),
	authThrough: text('auth_through'),
	courseLabel: text('course_label'),
	completesOn: date('completes_on')
});

export const medicines = pgTable('medicines', {
	id: serial('id').primaryKey(),
	name: text('name').notNull(),
	description: text('description').notNull(),
	doctors: jsonb('doctors').notNull()
});

export const prescriptionItemNotes = pgTable('prescription_item_notes', {
	id: serial('id').primaryKey(),
	patientId: integer('patient_id').notNull(),
	prescriptionItemId: integer('prescription_item_id').notNull(),
	body: text('body').notNull(),
	createdAt: timestamp('created_at').notNull()
});

export const prescriptionItems = pgTable('prescription_items', {
	id: serial('id').primaryKey(),
	prescriptionId: integer('prescription_id').notNull(),
	name: text('name').notNull(),
	strength: text('strength'),
	form: text('form'),
	route: text('route'),
	frequency: text('frequency'),
	sig: text('sig'),
	quantity: integer('quantity'),
	supplyLabel: text('supply_label'),
	refills: text('refills'),
	scheduleSlot: text('schedule_slot'),
	scheduleDetail: text('schedule_detail'),
	remainingLabel: text('remaining_label'),
	dueLabel: text('due_label'),
	sortOrder: integer('sort_order').notNull(),
	completesOn: date('completes_on')
});

export const doseLogs = pgTable('dose_logs', {
	id: serial('id').primaryKey(),
	patientId: integer('patient_id').notNull(),
	itemName: text('item_name').notNull(),
	slot: text('slot').notNull(),
	label: text('label').notNull(),
	status: text('status').notNull(),
	logDate: date('log_date').notNull()
});

export const labs = pgTable('labs', {
	id: serial('id').primaryKey(),
	patientId: integer('patient_id').notNull(),
	uid: text('uid'),
	consultationUid: text('consultation_uid'),
	orderUid: text('order_uid'),
	name: text('name').notNull(),
	category: text('category').notNull(),
	collectedOn: date('collected_on'),
	dueLabel: text('due_label'),
	facility: text('facility'),
	status: text('status').notNull(),
	orderingMd: text('ordering_md'),
	specimen: text('specimen'),
	panelId: text('panel_id'),
	note: text('note'),
	acknowledged: boolean('acknowledged').notNull(),
	reportPath: text('report_path'),
	eyesOnly: boolean('eyes_only').notNull().default(false)
});

export const labResults = pgTable('lab_results', {
	id: serial('id').primaryKey(),
	labId: integer('lab_id').notNull(),
	name: text('name').notNull(),
	detail: text('detail'),
	valueNum: text('value_num'),
	valueText: text('value_text'),
	unit: text('unit'),
	refLow: numeric('ref_low'),
	refHigh: numeric('ref_high'),
	flag: text('flag'),
	sortOrder: integer('sort_order').notNull()
});

export const imagingStudies = pgTable('imaging_studies', {
	id: serial('id').primaryKey(),
	patientId: integer('patient_id').notNull(),
	modality: text('modality').notNull(),
	title: text('title').notNull(),
	performedOn: date('performed_on'),
	facility: text('facility'),
	equipment: text('equipment'),
	radiologist: text('radiologist'),
	protocol: text('protocol'),
	summary: text('summary'),
	impression: text('impression'),
	meta: text('meta'),
	calciumScore: integer('calcium_score'),
	patientQuote: text('patient_quote'),
	outlook: text('outlook'),
	vessels: jsonb('vessels').notNull(),
	status: text('status').notNull(),
	imagePath: text('image_path'),
	reportPath: text('report_path'),
	addedByPatientId: integer('added_by_patient_id'),
	addedFileType: text('added_file_type'),
	eyesOnly: boolean('eyes_only').notNull().default(false)
});

export const careOrders = pgTable('care_orders', {
	id: serial('id').primaryKey(),
	patientId: integer('patient_id').notNull(),
	uid: text('uid'),
	consultationUid: text('consultation_uid'),
	orderUid: text('order_uid'),
	kind: text('kind').notNull(),
	title: text('title').notNull(),
	orderedBy: text('ordered_by').notNull(),
	status: text('status').notNull(),
	scheduleLabel: text('schedule_label'),
	facility: text('facility'),
	instructions: text('instructions')
});

export const invoices = pgTable('invoices', {
	id: serial('id').primaryKey(),
	patientId: integer('patient_id').notNull(),
	code: text('code').notNull(),
	title: text('title').notNull(),
	issuedOn: date('issued_on').notNull(),
	dueOn: date('due_on'),
	status: text('status').notNull(),
	insuranceNote: text('insurance_note'),
	patientDue: numeric('patient_due').notNull(),
	paidVia: text('paid_via'),
	paidOn: date('paid_on')
});

export const invoiceLines = pgTable('invoice_lines', {
	id: serial('id').primaryKey(),
	invoiceId: integer('invoice_id').notNull(),
	description: text('description').notNull(),
	amount: numeric('amount').notNull()
});

export const consultations = pgTable('consultations', {
	id: serial('id').primaryKey(),
	patientId: integer('patient_id').notNull(),
	doctorId: integer('doctor_id').notNull(),
	code: text('code').notNull(),
	editCopy: boolean('edit_copy').notNull().default(false),
	uid: text('uid'),
	status: text('status').notNull(),
	modality: text('modality').notNull(),
	narrative: text('narrative'),
	pharmacy: text('pharmacy'),
	completesOn: date('completes_on'),
	startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
	endedAt: timestamp('ended_at', { withTimezone: true }),
	eyesOnly: boolean('eyes_only').notNull().default(false)
});

export const consultationEntries = pgTable('consultation_entries', {
	id: serial('id').primaryKey(),
	consultationId: integer('consultation_id').notNull(),
	kind: text('kind').notNull(),
	label: text('label').notNull(),
	detail: text('detail')
});

const bytea = customType<{ data: Buffer }>({
	dataType() {
		return 'bytea';
	}
});

export const prescriptionPhotos = pgTable('prescription_photos', {
	id: serial('id').primaryKey(),
	consultationId: integer('consultation_id').notNull(),
	fileName: text('file_name').notNull(),
	storedName: text('stored_name').notNull(),
	contentType: text('content_type').notNull(),
	createdAt: timestamp('created_at').notNull(),
	bytes: bytea('bytes')
});

export const consultationOrders = pgTable('consultation_orders', {
	id: serial('id').primaryKey(),
	consultationId: integer('consultation_id').notNull(),
	uid: text('uid'),
	kind: text('kind').notNull(),
	title: text('title').notNull(),
	detail: text('detail'),
	note: text('note'),
	tags: text('tags'),
	completesOn: date('completes_on')
});

export const patientTasks = pgTable('patient_tasks', {
	id: serial('id').primaryKey(),
	patientId: integer('patient_id').notNull(),
	consultationId: integer('consultation_id'),
	uid: text('uid'),
	orderId: integer('order_id'),
	orderUid: text('order_uid'),
	title: text('title').notNull(),
	detail: text('detail'),
	note: text('note'),
	status: text('status').notNull(),
	fileName: text('file_name'),
	storedName: text('stored_name'),
	fileBytes: bytea('file_bytes'),
	uploadedAt: timestamp('uploaded_at')
});

export const monitoringPlans = pgTable('monitoring_plans', {
	id: serial('id').primaryKey(),
	patientId: integer('patient_id').notNull(),
	consultationId: integer('consultation_id'),
	orderId: integer('order_id'),
	taskId: integer('task_id'),
	doctorId: integer('doctor_id'),
	source: text('source').notNull().default('ordered'),
	status: text('status').notNull().default('active'),
	title: text('title').notNull(),
	instructions: text('instructions'),
	formula: jsonb('formula').notNull(),
	startsOn: date('starts_on').notNull(),
	endsOn: date('ends_on'),
	createdAt: timestamp('created_at').notNull(),
	completedAt: timestamp('completed_at'),
	eyesOnly: boolean('eyes_only').notNull().default(false)
});

export const monitoringEntries = pgTable('monitoring_entries', {
	id: serial('id').primaryKey(),
	planId: integer('plan_id').notNull(),
	patientId: integer('patient_id').notNull(),
	recordedAt: timestamp('recorded_at').notNull(),
	recordedDate: date('recorded_date').notNull(),
	slotId: text('slot_id'),
	slotLabel: text('slot_label'),
	readings: jsonb('readings').notNull(),
	note: text('note'),
	createdAt: timestamp('created_at').notNull()
});

export const referrals = pgTable('referrals', {
	id: serial('id').primaryKey(),
	patientId: integer('patient_id').notNull(),
	fromDoctorId: integer('from_doctor_id').notNull(),
	toDoctorId: integer('to_doctor_id').notNull(),
	sourceConsultId: integer('source_consult_id'),
	orderId: integer('order_id'),
	followConsultId: integer('follow_consult_id'),
	note: text('note'),
	status: text('status').notNull(),
	createdAt: timestamp('created_at').notNull()
});

export const patientAccess = pgTable(
	'patient_access',
	{
		id: serial('id').primaryKey(),
		patientId: integer('patient_id').notNull(),
		doctorId: integer('doctor_id').notNull(),
		status: text('status').notNull(),
		source: text('source').notNull(),
		createdAt: timestamp('created_at').notNull()
	},
	(table) => [uniqueIndex('patient_access_pair_idx').on(table.patientId, table.doctorId)]
);

export const accessCodes = pgTable('access_codes', {
	id: serial('id').primaryKey(),
	patientId: integer('patient_id').notNull(),
	code: text('code').notNull().unique(),
	createdAt: timestamp('created_at').notNull(),
	expiresAt: timestamp('expires_at').notNull(),
	usedAt: timestamp('used_at'),
	usedBy: integer('used_by')
});

export const selfReports = pgTable('self_reports', {
	id: serial('id').primaryKey(),
	patientId: integer('patient_id').notNull(),
	occurredOn: date('occurred_on').notNull(),
	endedOn: date('ended_on'),
	title: text('title').notNull(),
	detail: text('detail'),
	duration: text('duration'),
	severity: text('severity'),
	medsTaken: text('meds_taken'),
	ongoing: boolean('ongoing').notNull(),
	createdAt: timestamp('created_at').notNull(),
	addedByPatientId: integer('added_by_patient_id'),
	kind: text('kind'),
	location: text('location'),
	doctorsSeen: text('doctors_seen'),
	eyesOnly: boolean('eyes_only').notNull().default(false)
});

export const selfReportFiles = pgTable('self_report_files', {
	id: serial('id').primaryKey(),
	reportId: integer('report_id').notNull(),
	fileName: text('file_name').notNull(),
	storedName: text('stored_name').notNull(),
	contentType: text('content_type').notNull(),
	createdAt: timestamp('created_at').notNull(),
	bytes: bytea('bytes')
});

export const vaccinations = pgTable('vaccinations', {
	id: serial('id').primaryKey(),
	patientId: integer('patient_id').notNull(),
	consultationId: integer('consultation_id'),
	orderId: integer('order_id'),
	taskId: integer('task_id'),
	doctorId: integer('doctor_id'),
	name: text('name').notNull(),
	givenOn: date('given_on'),
	source: text('source').notNull(),
	status: text('status').notNull(),
	note: text('note'),
	lot: text('lot'),
	site: text('site'),
	proofName: text('proof_name'),
	proofType: text('proof_type'),
	proofBytes: bytea('proof_bytes'),
	createdAt: timestamp('created_at').notNull(),
	eyesOnly: boolean('eyes_only').notNull().default(false)
});

export const medicalCertificates = pgTable('medical_certificates', {
	id: serial('id').primaryKey(),
	consultationId: integer('consultation_id').notNull().unique(),
	patientId: integer('patient_id').notNull(),
	doctorId: integer('doctor_id').notNull(),
	code: text('code'),
	reason: text('reason').notNull(),
	restFrom: date('rest_from').notNull(),
	restUntil: date('rest_until').notNull(),
	issuedOn: date('issued_on').notNull(),
	status: text('status').notNull(),
	createdAt: timestamp('created_at').notNull()
});

export const selfReportAlerts = pgTable('self_report_alerts', {
	id: serial('id').primaryKey(),
	reportId: integer('report_id').notNull(),
	doctorId: integer('doctor_id').notNull(),
	createdAt: timestamp('created_at').notNull()
});

export const selfReportEdits = pgTable('self_report_edits', {
	id: serial('id').primaryKey(),
	reportId: integer('report_id').notNull(),
	changedAt: timestamp('changed_at').notNull(),
	changes: jsonb('changes').notNull()
});

export const notifications = pgTable('notifications', {
	id: serial('id').primaryKey(),
	userId: integer('user_id').notNull(),
	patientId: integer('patient_id'),
	title: text('title').notNull(),
	body: text('body').notNull(),
	createdAt: timestamp('created_at').notNull(),
	seenAt: timestamp('seen_at')
});

export const sessions = pgTable('sessions', {
	id: text('id').primaryKey(),
	userId: integer('user_id').notNull(),
	expiresAt: timestamp('expires_at').notNull()
});

export const passwordResets = pgTable('password_resets', {
	tokenHash: text('token_hash').primaryKey(),
	userId: integer('user_id')
		.notNull()
		.references(() => users.id, { onDelete: 'cascade' }),
	expiresAt: timestamp('expires_at').notNull(),
	createdAt: timestamp('created_at').notNull()
});

export const colleagueInvites = pgTable('colleague_invites', {
	token: text('token').primaryKey(),
	doctorId: integer('doctor_id').notNull().references(() => doctors.id, { onDelete: 'cascade' }),
	createdAt: timestamp('created_at').notNull(),
	claimedAt: timestamp('claimed_at'),
	claimedDoctorId: integer('claimed_doctor_id').references(() => doctors.id, { onDelete: 'set null' })
});

export const pushSubscriptions = pgTable('push_subscriptions', {
	id: serial('id').primaryKey(),
	userId: integer('user_id')
		.notNull()
		.references(() => users.id, { onDelete: 'cascade' }),
	endpoint: text('endpoint').notNull().unique(),
	p256dh: text('p256dh').notNull(),
	auth: text('auth').notNull(),
	userAgent: text('user_agent'),
	createdAt: timestamp('created_at').notNull().defaultNow(),
	updatedAt: timestamp('updated_at').notNull().defaultNow()
});

export const notificationPreferences = pgTable('notification_preferences', {
	userId: integer('user_id')
		.primaryKey()
		.references(() => users.id, { onDelete: 'cascade' }),
	pushEnabled: boolean('push_enabled').notNull().default(true),
	tasksAssigned: boolean('tasks_assigned').notNull().default(true),
	appointmentRequested: boolean('appointment_requested').notNull().default(true),
	appointmentApproved: boolean('appointment_approved').notNull().default(true),
	appointmentCancelled: boolean('appointment_cancelled').notNull().default(true),
	chartAccessRequested: boolean('chart_access_requested').notNull().default(true),
	invoiceIssued: boolean('invoice_issued').notNull().default(true),
	consultationFinalized: boolean('consultation_finalized').notNull().default(true),
	chartAccessApproved: boolean('chart_access_approved').notNull().default(true),
	selfReportAlert: boolean('self_report_alert').notNull().default(true),
	colleagueJoined: boolean('colleague_joined').notNull().default(true),
	updatedAt: timestamp('updated_at').notNull().defaultNow()
});

export const eventShares = pgTable('event_shares', {
	token: text('token').primaryKey(),
	patientId: integer('patient_id')
		.notNull()
		.references(() => patients.id, { onDelete: 'cascade' }),
	createdByUserId: integer('created_by_user_id')
		.notNull()
		.references(() => users.id, { onDelete: 'cascade' }),
	eventKind: text('event_kind').notNull(),
	eventId: integer('event_id').notNull(),
	createdAt: timestamp('created_at').notNull().defaultNow(),
	expiresAt: timestamp('expires_at'),
	revokedAt: timestamp('revoked_at')
});

// ============================================================================
// Standalone doctor-only PMS tables (DR_ONLY_*)
// ============================================================================

export const drOnlyPatients = pgTable('dr_only_patients', {
	id: serial('id').primaryKey(),
	doctorId: integer('doctor_id')
		.notNull()
		.references(() => doctors.id, { onDelete: 'cascade' }),
	pid: text('pid').notNull().unique(),
	firstName: text('first_name').notNull(),
	lastName: text('last_name').notNull(),
	otherNames: text('other_names'),
	dob: text('dob'),
	sex: text('sex').notNull(),
	bloodType: text('blood_type'),
	allergies: jsonb('allergies').notNull(),
	conditions: jsonb('conditions').notNull(),
	surgeries: jsonb('surgeries').notNull(),
	phone: text('phone'),
	nic: text('nic'),
	passport: text('passport'),
	notes: text('notes'),
	createdAt: timestamp('created_at').notNull().defaultNow()
});

export const drOnlyAppointments = pgTable('dr_only_appointments', {
	id: serial('id').primaryKey(),
	doctorId: integer('doctor_id')
		.notNull()
		.references(() => doctors.id, { onDelete: 'cascade' }),
	patientId: integer('patient_id')
		.notNull()
		.references(() => drOnlyPatients.id, { onDelete: 'cascade' }),
	startsAt: timestamp('starts_at').notNull(),
	durationMin: integer('duration_min').notNull().default(30),
	title: text('title').notNull(),
	reason: text('reason').notNull(),
	status: text('status').notNull().default('confirmed'),
	location: text('location'),
	lastVisitLabel: text('last_visit_label'),
	responseNote: text('response_note'),
	respondedAt: timestamp('responded_at'),
	createdAt: timestamp('created_at').notNull().defaultNow()
});

export const drOnlyConsultations = pgTable('dr_only_consultations', {
	id: serial('id').primaryKey(),
	doctorId: integer('doctor_id')
		.notNull()
		.references(() => doctors.id, { onDelete: 'cascade' }),
	patientId: integer('patient_id')
		.notNull()
		.references(() => drOnlyPatients.id, { onDelete: 'cascade' }),
	code: text('code').notNull(),
	uid: text('uid').unique(),
	editCopy: boolean('edit_copy').notNull().default(false),
	status: text('status').notNull(),
	modality: text('modality').notNull().default('in_person'),
	narrative: text('narrative'),
	completesOn: date('completes_on'),
	startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
	endedAt: timestamp('ended_at', { withTimezone: true })
});

export const drOnlyConsultationEntries = pgTable('dr_only_consultation_entries', {
	id: serial('id').primaryKey(),
	consultationId: integer('consultation_id')
		.notNull()
		.references(() => drOnlyConsultations.id, { onDelete: 'cascade' }),
	kind: text('kind').notNull(),
	label: text('label').notNull(),
	detail: text('detail')
});

export const drOnlyConsultationOrders = pgTable('dr_only_consultation_orders', {
	id: serial('id').primaryKey(),
	consultationId: integer('consultation_id')
		.notNull()
		.references(() => drOnlyConsultations.id, { onDelete: 'cascade' }),
	uid: text('uid').unique(),
	kind: text('kind').notNull(),
	title: text('title').notNull(),
	detail: text('detail'),
	note: text('note'),
	tags: text('tags'),
	completesOn: date('completes_on')
});

export const drOnlyEncounters = pgTable('dr_only_encounters', {
	id: serial('id').primaryKey(),
	doctorId: integer('doctor_id')
		.notNull()
		.references(() => doctors.id, { onDelete: 'cascade' }),
	patientId: integer('patient_id')
		.notNull()
		.references(() => drOnlyPatients.id, { onDelete: 'cascade' }),
	consultationId: integer('consultation_id').references(() => drOnlyConsultations.id, { onDelete: 'set null' }),
	doctorName: text('doctor_name').notNull(),
	doctorRole: text('doctor_role').notNull(),
	practice: text('practice'),
	occurredOn: date('occurred_on').notNull(),
	kind: text('kind').notNull(),
	focus: text('focus').notNull(),
	findings: text('findings'),
	plan: text('plan'),
	location: text('location'),
	status: text('status').notNull().default('finalized')
});

export const drOnlyPrescriptions = pgTable('dr_only_prescriptions', {
	id: serial('id').primaryKey(),
	doctorId: integer('doctor_id')
		.notNull()
		.references(() => doctors.id, { onDelete: 'cascade' }),
	patientId: integer('patient_id')
		.notNull()
		.references(() => drOnlyPatients.id, { onDelete: 'cascade' }),
	consultationId: integer('consultation_id').references(() => drOnlyConsultations.id, { onDelete: 'cascade' }),
	code: text('code').notNull(),
	prescriber: text('prescriber').notNull(),
	specialty: text('specialty'),
	facility: text('facility'),
	orderedAt: timestamp('ordered_at').notNull(),
	status: text('status').notNull().default('active'),
	courseLabel: text('course_label'),
	completesOn: date('completes_on')
});

export const drOnlyPrescriptionItems = pgTable('dr_only_prescription_items', {
	id: serial('id').primaryKey(),
	prescriptionId: integer('prescription_id')
		.notNull()
		.references(() => drOnlyPrescriptions.id, { onDelete: 'cascade' }),
	name: text('name').notNull(),
	strength: text('strength'),
	form: text('form'),
	route: text('route'),
	frequency: text('frequency'),
	sig: text('sig'),
	quantity: integer('quantity'),
	supplyLabel: text('supply_label'),
	refills: text('refills'),
	scheduleDetail: text('schedule_detail'),
	sortOrder: integer('sort_order').notNull().default(0),
	completesOn: date('completes_on')
});

export const drOnlyPrescriptionPhotos = pgTable('dr_only_prescription_photos', {
	id: serial('id').primaryKey(),
	doctorId: integer('doctor_id')
		.notNull()
		.references(() => doctors.id, { onDelete: 'cascade' }),
	patientId: integer('patient_id')
		.notNull()
		.references(() => drOnlyPatients.id, { onDelete: 'cascade' }),
	consultationId: integer('consultation_id')
		.notNull()
		.references(() => drOnlyConsultations.id, { onDelete: 'cascade' }),
	fileName: text('file_name').notNull(),
	storedName: text('stored_name').notNull(),
	contentType: text('content_type').notNull(),
	createdAt: timestamp('created_at').notNull().defaultNow(),
	bytes: bytea('bytes')
});

export const drOnlyLabs = pgTable('dr_only_labs', {
	id: serial('id').primaryKey(),
	doctorId: integer('doctor_id')
		.notNull()
		.references(() => doctors.id, { onDelete: 'cascade' }),
	patientId: integer('patient_id')
		.notNull()
		.references(() => drOnlyPatients.id, { onDelete: 'cascade' }),
	uid: text('uid').unique(),
	consultationUid: text('consultation_uid'),
	orderUid: text('order_uid'),
	name: text('name').notNull(),
	category: text('category').notNull().default('Laboratory'),
	collectedOn: date('collected_on'),
	dueLabel: text('due_label'),
	facility: text('facility'),
	status: text('status').notNull().default('ordered'),
	orderingMd: text('ordering_md'),
	specimen: text('specimen'),
	panelId: text('panel_id'),
	note: text('note'),
	acknowledged: boolean('acknowledged').notNull().default(false),
	reportPath: text('report_path')
});

export const drOnlyLabResults = pgTable('dr_only_lab_results', {
	id: serial('id').primaryKey(),
	labId: integer('lab_id')
		.notNull()
		.references(() => drOnlyLabs.id, { onDelete: 'cascade' }),
	name: text('name').notNull(),
	detail: text('detail'),
	valueNum: text('value_num'),
	valueText: text('value_text'),
	unit: text('unit'),
	refLow: numeric('ref_low'),
	refHigh: numeric('ref_high'),
	flag: text('flag'),
	sortOrder: integer('sort_order').notNull().default(0)
});

export const drOnlyImagingStudies = pgTable('dr_only_imaging_studies', {
	id: serial('id').primaryKey(),
	doctorId: integer('doctor_id')
		.notNull()
		.references(() => doctors.id, { onDelete: 'cascade' }),
	patientId: integer('patient_id')
		.notNull()
		.references(() => drOnlyPatients.id, { onDelete: 'cascade' }),
	modality: text('modality').notNull(),
	title: text('title').notNull(),
	performedOn: date('performed_on'),
	facility: text('facility'),
	equipment: text('equipment'),
	radiologist: text('radiologist'),
	protocol: text('protocol'),
	summary: text('summary'),
	impression: text('impression'),
	meta: text('meta'),
	calciumScore: integer('calcium_score'),
	vessels: jsonb('vessels').notNull(),
	status: text('status').notNull().default('final'),
	imagePath: text('image_path'),
	reportPath: text('report_path')
});

export const drOnlyTasks = pgTable('dr_only_tasks', {
	id: serial('id').primaryKey(),
	doctorId: integer('doctor_id')
		.notNull()
		.references(() => doctors.id, { onDelete: 'cascade' }),
	patientId: integer('patient_id')
		.notNull()
		.references(() => drOnlyPatients.id, { onDelete: 'cascade' }),
	consultationId: integer('consultation_id')
		.notNull()
		.references(() => drOnlyConsultations.id, { onDelete: 'cascade' }),
	orderId: integer('order_id').references(() => drOnlyConsultationOrders.id, { onDelete: 'set null' }),
	uid: text('uid').unique(),
	orderUid: text('order_uid'),
	title: text('title').notNull(),
	detail: text('detail'),
	note: text('note'),
	status: text('status').notNull().default('open'),
	fileName: text('file_name'),
	storedName: text('stored_name'),
	fileBytes: bytea('file_bytes'),
	uploadedAt: timestamp('uploaded_at')
});

export const drOnlyVaccinations = pgTable('dr_only_vaccinations', {
	id: serial('id').primaryKey(),
	doctorId: integer('doctor_id')
		.notNull()
		.references(() => doctors.id, { onDelete: 'cascade' }),
	patientId: integer('patient_id')
		.notNull()
		.references(() => drOnlyPatients.id, { onDelete: 'cascade' }),
	consultationId: integer('consultation_id').references(() => drOnlyConsultations.id, { onDelete: 'cascade' }),
	orderId: integer('order_id').references(() => drOnlyConsultationOrders.id, { onDelete: 'set null' }),
	name: text('name').notNull(),
	givenOn: date('given_on'),
	source: text('source').notNull(),
	status: text('status').notNull(),
	note: text('note'),
	lot: text('lot'),
	site: text('site'),
	proofName: text('proof_name'),
	proofType: text('proof_type'),
	proofBytes: bytea('proof_bytes'),
	createdAt: timestamp('created_at').notNull().defaultNow()
});

export const drOnlyMonitoringPlans = pgTable('dr_only_monitoring_plans', {
	id: serial('id').primaryKey(),
	doctorId: integer('doctor_id')
		.notNull()
		.references(() => doctors.id, { onDelete: 'cascade' }),
	patientId: integer('patient_id')
		.notNull()
		.references(() => drOnlyPatients.id, { onDelete: 'cascade' }),
	consultationId: integer('consultation_id').references(() => drOnlyConsultations.id, { onDelete: 'cascade' }),
	orderId: integer('order_id').references(() => drOnlyConsultationOrders.id, { onDelete: 'cascade' }),
	status: text('status').notNull().default('active'),
	title: text('title').notNull(),
	instructions: text('instructions'),
	formula: jsonb('formula').notNull(),
	startsOn: date('starts_on').notNull(),
	endsOn: date('ends_on'),
	createdAt: timestamp('created_at').notNull().defaultNow(),
	completedAt: timestamp('completed_at')
});

export const drOnlyMonitoringEntries = pgTable('dr_only_monitoring_entries', {
	id: serial('id').primaryKey(),
	planId: integer('plan_id')
		.notNull()
		.references(() => drOnlyMonitoringPlans.id, { onDelete: 'cascade' }),
	patientId: integer('patient_id')
		.notNull()
		.references(() => drOnlyPatients.id, { onDelete: 'cascade' }),
	recordedAt: timestamp('recorded_at').notNull(),
	recordedDate: date('recorded_date').notNull(),
	slotId: text('slot_id'),
	slotLabel: text('slot_label'),
	readings: jsonb('readings').notNull(),
	note: text('note'),
	createdAt: timestamp('created_at').notNull().defaultNow()
});

export const drOnlyMedicalCertificates = pgTable('dr_only_medical_certificates', {
	id: serial('id').primaryKey(),
	doctorId: integer('doctor_id')
		.notNull()
		.references(() => doctors.id, { onDelete: 'cascade' }),
	patientId: integer('patient_id')
		.notNull()
		.references(() => drOnlyPatients.id, { onDelete: 'cascade' }),
	consultationId: integer('consultation_id')
		.notNull()
		.unique()
		.references(() => drOnlyConsultations.id, { onDelete: 'cascade' }),
	code: text('code').unique(),
	reason: text('reason').notNull(),
	restFrom: date('rest_from').notNull(),
	restUntil: date('rest_until').notNull(),
	issuedOn: date('issued_on').notNull(),
	status: text('status').notNull(),
	createdAt: timestamp('created_at').notNull().defaultNow()
});

export const drOnlyInvoices = pgTable('dr_only_invoices', {
	id: serial('id').primaryKey(),
	doctorId: integer('doctor_id')
		.notNull()
		.references(() => doctors.id, { onDelete: 'cascade' }),
	patientId: integer('patient_id')
		.notNull()
		.references(() => drOnlyPatients.id, { onDelete: 'cascade' }),
	consultationId: integer('consultation_id').references(() => drOnlyConsultations.id, { onDelete: 'cascade' }),
	code: text('code').notNull(),
	title: text('title').notNull(),
	issuedOn: date('issued_on').notNull(),
	dueOn: date('due_on'),
	status: text('status').notNull().default('pending'),
	note: text('note'),
	patientDue: numeric('patient_due').notNull(),
	paidVia: text('paid_via'),
	paidOn: date('paid_on')
});

export const drOnlyInvoiceLines = pgTable('dr_only_invoice_lines', {
	id: serial('id').primaryKey(),
	invoiceId: integer('invoice_id')
		.notNull()
		.references(() => drOnlyInvoices.id, { onDelete: 'cascade' }),
	description: text('description').notNull(),
	amount: numeric('amount').notNull()
});
