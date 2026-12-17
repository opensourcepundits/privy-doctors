import { randomBytes } from 'node:crypto';
import { tagsFrom } from '#lib/doses';
import { CLINIC_DAY, asDate, formatLongDate, formatTime, isoDate, liveDay } from '#lib/format';
import {
	describeMonitoringPlan,
	parseMonitoringFormula,
	parseMonitoringReadings,
	type MonitoringEntryRecord,
	type MonitoringFormula,
	type MonitoringPlanRecord
} from '#lib/monitoring';
import { priorityOf } from '#lib/priority';
import { addDays, localStamp, openSlots } from '#lib/schedule';
import {
	doctorSchedule,
	recordMedicineUse,
	type CertificateDocument,
	type ConsultHistoryItem,
	type VisitRecord
} from './clinic';
import { clockNow } from './clock';
import { client } from './db';
import type { PracticeActivity } from '#lib/practice';
export { SOLO_DOCTOR_COOKIE, isSoloMode, runInSoloMode, soloCookieOptions } from './solo-mode';

export type DrOnlyPatient = {
	id: number;
	doctor_id: number;
	pid: string;
	first_name: string;
	last_name: string;
	other_names: string | null;
	dob: string | null;
	sex: string;
	blood_type: string | null;
	allergies: string[];
	conditions: string[];
	surgeries: { year: string; name: string }[];
	phone: string | null;
	nic: string | null;
	passport: string | null;
	notes: string | null;
	created_at: Date | string;
};

type VaccineProof = { name: string; type: string; bytes: Buffer } | null;

function nowLocal() {
	return clockNow();
}

function chartCode(prefix: string, doctorId: number, pid: string, rowId: number) {
	const digits = pid.replace(/\D+/g, '') || String(rowId);
	return `${prefix}-${doctorId}-${digits}-${rowId}`;
}

function parseJsonStringArray(value: unknown): string[] {
	if (Array.isArray(value)) return value.map((item) => String(item ?? '').trim()).filter(Boolean);
	if (typeof value === 'string') {
		try {
			const parsed = JSON.parse(value);
			if (Array.isArray(parsed)) return parsed.map((item) => String(item ?? '').trim()).filter(Boolean);
		} catch {
			/* ignore */
		}
	}
	return [];
}

function parseSurgeries(value: unknown): { year: string; name: string }[] {
	const raw = typeof value === 'string' ? (() => { try { return JSON.parse(value); } catch { return []; } })() : value;
	if (!Array.isArray(raw)) return [];
	return raw.flatMap((item) => {
		if (!item || typeof item !== 'object') return [];
		const rec = item as { year?: unknown; name?: unknown };
		const name = String(rec.name ?? '').trim();
		if (!name) return [];
		return [{ year: String(rec.year ?? '').trim(), name }];
	});
}

function normalizePatient(row: Record<string, unknown>): DrOnlyPatient {
	return {
		id: Number(row.id),
		doctor_id: Number(row.doctor_id),
		pid: String(row.pid),
		first_name: String(row.first_name ?? ''),
		last_name: String(row.last_name ?? ''),
		other_names: row.other_names ? String(row.other_names) : null,
		dob: row.dob ? String(row.dob) : null,
		sex: String(row.sex ?? ''),
		blood_type: row.blood_type ? String(row.blood_type) : null,
		allergies: parseJsonStringArray(row.allergies),
		conditions: parseJsonStringArray(row.conditions),
		surgeries: parseSurgeries(row.surgeries),
		phone: row.phone ? String(row.phone) : null,
		nic: row.nic ? String(row.nic) : null,
		passport: row.passport ? String(row.passport) : null,
		notes: row.notes ? String(row.notes) : null,
		created_at: (row.created_at as Date | string) ?? ''
	};
}

export function sortPatientsAlphabetically<T extends { first_name: string; last_name: string; id: number }>(rows: T[]): T[] {
	return [...rows].sort(
		(a, b) =>
			a.last_name.trim().localeCompare(b.last_name.trim(), undefined, { sensitivity: 'base' }) ||
			a.first_name.trim().localeCompare(b.first_name.trim(), undefined, { sensitivity: 'base' }) ||
			a.id - b.id
	);
}

function patientHaystack(patient: DrOnlyPatient) {
	return [
		patient.last_name,
		patient.first_name,
		patient.other_names,
		`${patient.first_name} ${patient.last_name}`,
		`${patient.last_name}, ${patient.first_name}`,
		patient.pid,
		patient.nic,
		patient.passport,
		patient.phone
	]
		.filter(Boolean)
		.join('\n')
		.toLowerCase();
}

// ============================================================================
// Patients (dr_only_patients)
// ============================================================================

export async function soloPatientByPid(doctorId: number, pid: string): Promise<DrOnlyPatient | null> {
	const [row] = await client`
		SELECT * FROM dr_only_patients
		WHERE doctor_id = ${doctorId} AND pid = ${pid}
		LIMIT 1
	`;
	return row ? normalizePatient(row) : null;
}

export async function soloPatientById(doctorId: number, patientId: number): Promise<DrOnlyPatient | null> {
	const [row] = await client`
		SELECT * FROM dr_only_patients
		WHERE doctor_id = ${doctorId} AND id = ${patientId}
		LIMIT 1
	`;
	return row ? normalizePatient(row) : null;
}

export async function soloPatientsForDoctor(doctorId: number, query = ''): Promise<DrOnlyPatient[]> {
	const rows = await client`
		SELECT * FROM dr_only_patients
		WHERE doctor_id = ${doctorId}
		ORDER BY id
	`;
	const patients = rows.map((row) => normalizePatient(row));
	const needle = query.trim().toLowerCase();
	const matched = needle ? patients.filter((p) => patientHaystack(p).includes(needle)) : patients;
	return sortPatientsAlphabetically(matched);
}

export async function createSoloPatient(
	doctorId: number,
	input: {
		firstName: string;
		lastName: string;
		otherNames?: string;
		dob?: string;
		sex: string;
		phone?: string;
		nic?: string;
		passport?: string;
		bloodType?: string;
		allergies?: string[];
		conditions?: string[];
	}
) {
	const firstName = input.firstName.trim();
	const lastName = input.lastName.trim();
	const otherNames = (input.otherNames ?? '').trim() || null;
	const dob = (input.dob ?? '').trim() || null;
	const sex = input.sex.trim();
	const phone = (input.phone ?? '').trim() || null;
	const nic = (input.nic ?? '').trim() || null;
	const passport = (input.passport ?? '').trim() || null;
	const bloodType = (input.bloodType ?? '').trim() || null;
	const allergies = (input.allergies ?? []).map((item) => item.trim()).filter(Boolean).slice(0, 12);
	const conditions = (input.conditions ?? []).map((item) => item.trim()).filter(Boolean).slice(0, 12);

	const [row] = await client`
		INSERT INTO dr_only_patients (
			doctor_id, pid, first_name, last_name, other_names, dob, sex,
			blood_type, allergies, conditions, surgeries, phone, nic, passport, created_at
		)
		VALUES (
			${doctorId},
			(
				SELECT 'PID-' || (COALESCE(MAX(CAST(SUBSTRING(pid FROM 5) AS int)), 1000) + 1)
				FROM dr_only_patients
				WHERE pid ~ '^PID-[0-9]+$'
			),
			${firstName},
			${lastName},
			${otherNames},
			${dob},
			${sex},
			${bloodType},
			${JSON.stringify(allergies)}::jsonb,
			${JSON.stringify(conditions)}::jsonb,
			'[]'::jsonb,
			${phone},
			${nic},
			${passport},
			${nowLocal().stamp}
		)
		RETURNING *
	`;
	if (!row) return { error: 'Patient record could not be created.' as const };
	return { patient: normalizePatient(row) };
}

export async function updateSoloPatientDetails(
	doctorId: number,
	patientId: number,
	input: {
		firstName: string;
		lastName: string;
		otherNames: string;
		dob: string;
		sex: string;
		bloodType: string;
		phone: string;
		nic: string;
		passport: string;
		allergies: string[];
		conditions: string[];
	}
) {
	const [updated] = await client<{ id: number }[]>`
		UPDATE dr_only_patients
		SET first_name = ${input.firstName},
			last_name = ${input.lastName},
			other_names = ${input.otherNames || null},
			dob = ${input.dob || null},
			sex = ${input.sex},
			blood_type = ${input.bloodType || null},
			phone = ${input.phone || null},
			nic = ${input.nic || null},
			passport = ${input.passport || null},
			allergies = ${JSON.stringify(input.allergies)}::jsonb,
			conditions = ${JSON.stringify(input.conditions)}::jsonb
		WHERE id = ${patientId} AND doctor_id = ${doctorId}
		RETURNING id
	`;
	if (!updated) return { error: 'Patient record not found.' as const };
	return { ok: true as const };
}

// ============================================================================
// My Patients (Alphabetical, Expandable with Doctor's Charts & Prescriptions)
// ============================================================================

export type SoloPatientChartItem = {
	kind: 'consult' | 'encounter';
	id: number;
	code: string;
	when: Date | string;
	title: string;
	status: string;
	summary: string;
	href: string;
};

export type SoloPatientPrescriptionItem = {
	id: number;
	name: string;
	strength: string | null;
	frequency: string | null;
	schedule_detail: string | null;
	sig: string | null;
	completes_on: Date | string | null;
};

export type SoloPatientPrescription = {
	id: number;
	code: string;
	ordered_at: Date | string;
	status: string;
	course_label: string | null;
	completes_on: Date | string | null;
	items: SoloPatientPrescriptionItem[];
	photoCount: number;
	href: string;
};

export type SoloPatientLabItem = {
	id: number;
	name: string;
	category: string;
	when: Date | string | null;
	due_label: string | null;
	status: string;
	facility: string | null;
	href: string;
};

export type SoloPatientWithRecords = {
	id: number;
	pid: string;
	first_name: string;
	last_name: string;
	other_names: string | null;
	dob: string | null;
	sex: string;
	blood_type: string | null;
	phone: string | null;
	allergies: string[];
	conditions: string[];
	charts: SoloPatientChartItem[];
	prescriptions: SoloPatientPrescription[];
	labs: SoloPatientLabItem[];
	labCount: number;
	certificateCount: number;
};

export async function soloPatientsWithRecords(
	doctor: { id: number; name: string },
	query = ''
): Promise<SoloPatientWithRecords[]> {
	const patients = await soloPatientsForDoctor(doctor.id, query);
	if (!patients.length) return [];
	const patientIds = patients.map((p) => p.id);

	const [consults, encounters, prescriptions, rxItems, photoCounts, labs, certCounts] = await Promise.all([
		client<
			{
				id: number;
				patient_id: number;
				code: string;
				status: string;
				narrative: string | null;
				started_at: Date | string;
			}[]
		>`
			SELECT id, patient_id, code, status, narrative, started_at
			FROM dr_only_consultations
			WHERE doctor_id = ${doctor.id}
			  AND patient_id = ANY(${patientIds})
			  AND edit_copy = false
			ORDER BY started_at DESC, id DESC
		`,
		client<
			{
				id: number;
				patient_id: number;
				consultation_id: number | null;
				occurred_on: Date | string;
				focus: string;
				findings: string | null;
				status: string;
				started_at: Date | string | null;
			}[]
		>`
			SELECT e.id, e.patient_id, e.consultation_id, e.occurred_on, e.focus, e.findings, e.status, c.started_at
			FROM dr_only_encounters e
			LEFT JOIN dr_only_consultations c ON c.id = e.consultation_id
			WHERE e.doctor_id = ${doctor.id}
			  AND e.patient_id = ANY(${patientIds})
			ORDER BY COALESCE(c.started_at, e.occurred_on::timestamptz) DESC, e.id DESC
		`,
		client<
			{
				id: number;
				patient_id: number;
				consultation_id: number | null;
				code: string;
				ordered_at: Date | string;
				status: string;
				course_label: string | null;
				completes_on: Date | string | null;
			}[]
		>`
			SELECT id, patient_id, consultation_id, code, ordered_at, status, course_label, completes_on
			FROM dr_only_prescriptions
			WHERE doctor_id = ${doctor.id}
			  AND patient_id = ANY(${patientIds})
			ORDER BY ordered_at DESC, id DESC
		`,
		client<
			{
				id: number;
				prescription_id: number;
				name: string;
				strength: string | null;
				frequency: string | null;
				schedule_detail: string | null;
				sig: string | null;
				completes_on: Date | string | null;
			}[]
		>`
			SELECT i.id, i.prescription_id, i.name, i.strength, i.frequency, i.schedule_detail, i.sig, i.completes_on
			FROM dr_only_prescription_items i
			JOIN dr_only_prescriptions p ON p.id = i.prescription_id
			WHERE p.doctor_id = ${doctor.id}
			  AND p.patient_id = ANY(${patientIds})
			ORDER BY i.sort_order, i.id
		`,
		client<{ consultation_id: number; count: number }[]>`
			SELECT consultation_id, COUNT(*)::int AS count
			FROM dr_only_prescription_photos
			WHERE doctor_id = ${doctor.id}
			  AND patient_id = ANY(${patientIds})
			GROUP BY consultation_id
		`,
		client<
			{
				id: number;
				patient_id: number;
				name: string;
				category: string | null;
				collected_on: Date | string | null;
				due_label: string | null;
				status: string;
				facility: string | null;
			}[]
		>`
			SELECT id, patient_id, name, category, collected_on, due_label, status, facility
			FROM dr_only_labs
			WHERE doctor_id = ${doctor.id}
			  AND patient_id = ANY(${patientIds})
			ORDER BY collected_on DESC NULLS LAST, id DESC
		`,
		client<{ patient_id: number; count: number }[]>`
			SELECT patient_id, COUNT(*)::int AS count
			FROM dr_only_medical_certificates
			WHERE doctor_id = ${doctor.id}
			  AND patient_id = ANY(${patientIds})
			  AND status = 'issued'
			GROUP BY patient_id
		`
	]);

	const consultById = new Map(consults.map((c) => [c.id, c]));
	const itemsByRx = new Map<number, SoloPatientPrescriptionItem[]>();
	for (const item of rxItems) {
		const list = itemsByRx.get(item.prescription_id) ?? [];
		list.push({
			id: item.id,
			name: item.name,
			strength: item.strength,
			frequency: item.frequency,
			schedule_detail: item.schedule_detail,
			sig: item.sig,
			completes_on: item.completes_on
		});
		itemsByRx.set(item.prescription_id, list);
	}
	const photosByConsult = new Map(photoCounts.map((row) => [row.consultation_id, row.count]));
	const certCountByPatient = new Map(certCounts.map((row) => [row.patient_id, row.count]));
	const pidById = new Map(patients.map((p) => [p.id, p.pid]));

	const labsByPatient = new Map<number, SoloPatientLabItem[]>();
	for (const lab of labs) {
		const pid = pidById.get(lab.patient_id);
		if (!pid) continue;
		const list = labsByPatient.get(lab.patient_id) ?? [];
		list.push({
			id: lab.id,
			name: (lab.name ?? '').trim() || 'Lab test',
			category: (lab.category ?? '').trim() || 'Laboratory',
			when: lab.collected_on,
			due_label: lab.due_label,
			status: lab.status,
			facility: lab.facility,
			href: `/doctors/app/patients/${pid}/labs/${lab.id}`
		});
		labsByPatient.set(lab.patient_id, list);
	}

	const chartsByPatient = new Map<number, SoloPatientChartItem[]>();
	const coveredConsultIds = new Set<number>();

	for (const visit of encounters) {
		const pid = pidById.get(visit.patient_id);
		if (!pid) continue;
		const linked = visit.consultation_id != null ? consultById.get(visit.consultation_id) : undefined;
		if (linked) coveredConsultIds.add(linked.id);
		const list = chartsByPatient.get(visit.patient_id) ?? [];
		list.push({
			kind: 'encounter',
			id: visit.id,
			code: linked?.code ?? '',
			when: visit.started_at ?? visit.occurred_on,
			title: visit.focus.trim() || 'Consultation',
			status: visit.status,
			summary: (visit.findings ?? '').trim().slice(0, 140),
			href: `/doctors/app/patients/${pid}/visits/${visit.id}`
		});
		chartsByPatient.set(visit.patient_id, list);
	}

	for (const consult of consults) {
		if (coveredConsultIds.has(consult.id)) continue;
		const pid = pidById.get(consult.patient_id);
		if (!pid) continue;
		const note = (consult.narrative ?? '').trim();
		const live = consult.status === 'in_session';
		const list = chartsByPatient.get(consult.patient_id) ?? [];
		list.push({
			kind: 'consult',
			id: consult.id,
			code: consult.code,
			when: consult.started_at,
			title: note.split('\n')[0]?.slice(0, 80) || (live ? 'Consultation in progress' : 'Signed consultation'),
			status: consult.status,
			summary: note.slice(0, 140),
			href: live ? `/doctors/app/patients/${pid}/consult` : `/doctors/app/patients/${pid}/consults/${consult.id}`
		});
		chartsByPatient.set(consult.patient_id, list);
	}

	const rxByPatient = new Map<number, SoloPatientPrescription[]>();
	for (const rx of prescriptions) {
		const pid = pidById.get(rx.patient_id);
		if (!pid) continue;
		const list = rxByPatient.get(rx.patient_id) ?? [];
		list.push({
			id: rx.id,
			code: rx.code,
			ordered_at: rx.ordered_at,
			status: rx.status,
			course_label: rx.course_label,
			completes_on: rx.completes_on,
			items: itemsByRx.get(rx.id) ?? [],
			photoCount: rx.consultation_id != null ? (photosByConsult.get(rx.consultation_id) ?? 0) : 0,
			href: `/doctors/app/patients/${pid}/prescriptions/${rx.id}`
		});
		rxByPatient.set(rx.patient_id, list);
	}

	return patients.map((patient) => {
		const charts = (chartsByPatient.get(patient.id) ?? []).sort(
			(a, b) => asDate(b.when).getTime() - asDate(a.when).getTime() || b.id - a.id
		);
		const patientRx = (rxByPatient.get(patient.id) ?? []).sort(
			(a, b) => asDate(b.ordered_at).getTime() - asDate(a.ordered_at).getTime() || b.id - a.id
		);
		const patientLabs = (labsByPatient.get(patient.id) ?? []).sort((a, b) => {
			const aTime = a.when ? asDate(a.when).getTime() : -Infinity;
			const bTime = b.when ? asDate(b.when).getTime() : -Infinity;
			return bTime - aTime || b.id - a.id;
		});
		return {
			id: patient.id,
			pid: patient.pid,
			first_name: patient.first_name,
			last_name: patient.last_name,
			other_names: patient.other_names,
			dob: patient.dob,
			sex: patient.sex,
			blood_type: patient.blood_type,
			phone: patient.phone,
			allergies: patient.allergies,
			conditions: patient.conditions,
			charts,
			prescriptions: patientRx,
			labs: patientLabs,
			labCount: patientLabs.length,
			certificateCount: certCountByPatient.get(patient.id) ?? 0
		};
	});
}

// ============================================================================
// Appointments (dr_only_appointments)
// ============================================================================

export async function soloTodayAppointments(doctorId: number) {
	return client`
		SELECT a.*, p.first_name, p.last_name, p.pid, p.dob, p.sex
		FROM dr_only_appointments a
		JOIN dr_only_patients p ON p.id = a.patient_id
		WHERE a.doctor_id = ${doctorId}
		  AND a.starts_at::date = ${CLINIC_DAY}
		  AND a.status NOT IN ('cancelled', 'declined')
		ORDER BY a.starts_at
	`;
}

export async function soloUpcomingAppointments(doctorId: number) {
	return client`
		SELECT a.*, p.first_name, p.last_name, p.pid
		FROM dr_only_appointments a
		JOIN dr_only_patients p ON p.id = a.patient_id
		WHERE a.doctor_id = ${doctorId}
		  AND a.starts_at::date > ${CLINIC_DAY}
		  AND a.status NOT IN ('cancelled', 'declined')
		ORDER BY a.starts_at
	`;
}

export async function soloRescheduleSlots(doctorId: number) {
	const hours = await doctorSchedule(doctorId);
	const horizon = addDays(CLINIC_DAY, 21);
	const taken = await client<{ starts_at: Date | string; duration_min: number }[]>`
		SELECT starts_at, duration_min
		FROM dr_only_appointments
		WHERE doctor_id = ${doctorId}
		  AND starts_at::date >= ${CLINIC_DAY}
		  AND starts_at::date <= ${horizon}
		  AND status NOT IN ('cancelled', 'declined')
	`;
	const blocks = taken.map((row) => ({ start: localStamp(row.starts_at), duration: Number(row.duration_min) }));
	return openSlots(hours, blocks);
}

export async function scheduleSoloAppointment(
	doctor: { id: number; location: string },
	input: {
		pid: string;
		kind: 'clinic' | 'home';
		date: string;
		time: string;
		durationMin: number;
		title: string;
		reason: string;
	}
) {
	const patient = await soloPatientByPid(doctor.id, input.pid);
	if (!patient) return { error: 'Select one of your patients.' as const };

	if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || Number.isNaN(Date.parse(input.date))) {
		return { error: 'Choose a valid appointment date.' as const };
	}
	if (input.date < CLINIC_DAY) {
		return { error: 'Choose today or a future clinic date.' as const };
	}
	if (!/^\d{2}:\d{2}$/.test(input.time)) {
		return { error: 'Choose a valid appointment time.' as const };
	}
	const duration =
		Number.isInteger(input.durationMin) && input.durationMin >= 10 && input.durationMin <= 180
			? input.durationMin
			: 30;
	const startsAt = `${input.date} ${input.time}:00`;
	const title = input.title.trim().slice(0, 120) || (input.kind === 'home' ? 'At-home visit' : 'Clinic consultation');
	const reason = input.reason.trim().slice(0, 240) || 'Scheduled follow-up';
	const location = input.kind === 'home' ? "At the patient's home" : doctor.location;

	await client`
		INSERT INTO dr_only_appointments (
			doctor_id, patient_id, starts_at, duration_min, title, reason, status, location, last_visit_label, created_at
		)
		VALUES (
			${doctor.id}, ${patient.id}, ${startsAt}, ${duration}, ${title}, ${reason}, 'confirmed',
			${location}, 'Scheduled in clinic', ${nowLocal().stamp}
		)
	`;
	return { ok: true as const };
}

export async function respondToSoloAppointment(
	doctorId: number,
	id: number,
	action: 'accept' | 'decline' | 'reschedule',
	input: { note?: string; startsAt?: string }
) {
	const [row] = await client<
		{
			id: number;
			starts_at: Date | string;
			location: string | null;
			status: string;
		}[]
	>`
		SELECT id, starts_at, location, status
		FROM dr_only_appointments
		WHERE id = ${id} AND doctor_id = ${doctorId}
	`;
	if (!row) return { error: 'That booking is not on your schedule.' };
	if (row.status === 'declined' || row.status === 'cancelled') return { error: 'This booking is already closed.' };

	if (action === 'accept') {
		await client`
			UPDATE dr_only_appointments
			SET status = 'accepted', responded_at = ${nowLocal().stamp}
			WHERE id = ${id} AND doctor_id = ${doctorId}
		`;
		return { ok: true as const, status: 'accepted' as const };
	}
	if (action === 'decline') {
		const note = (input.note ?? '').trim().slice(0, 240);
		const wasRequested = row.status === 'requested';
		const nextStatus = wasRequested ? 'declined' : 'cancelled';
		await client`
			UPDATE dr_only_appointments
			SET status = ${nextStatus}, response_note = ${note || null}, responded_at = ${nowLocal().stamp}
			WHERE id = ${id} AND doctor_id = ${doctorId}
		`;
		return { ok: true as const, status: nextStatus };
	}
	const startsAt = input.startsAt ?? '';
	if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(startsAt)) return { error: 'Choose a new time.' };
	if (localStamp(row.starts_at).slice(0, 19) === startsAt) return { error: 'Choose a different time.' };
	const kind = String(row.location ?? '').startsWith('At the patient') ? 'home' : 'clinic';
	const slots = await soloRescheduleSlots(doctorId);
	if (!slots.some((slot) => slot.kind === kind && slot.startsAt === startsAt)) {
		return { error: 'That time is not open.' };
	}
	await client`
		UPDATE dr_only_appointments
		SET starts_at = ${startsAt}, status = 'rescheduled', responded_at = ${nowLocal().stamp}
		WHERE id = ${id} AND doctor_id = ${doctorId}
	`;
	return { ok: true as const, status: 'rescheduled' as const };
}

// ============================================================================
// Consultations & Orders (dr_only_consultations + related tables)
// ============================================================================

export async function soloOpenConsults(doctorId: number) {
	return client<
		{ id: number; patient_id: number; started_at: Date | string; pid: string; first_name: string; last_name: string }[]
	>`
		SELECT c.id, c.patient_id, c.started_at, p.pid, p.first_name, p.last_name
		FROM dr_only_consultations c
		JOIN dr_only_patients p ON p.id = c.patient_id
		WHERE c.doctor_id = ${doctorId} AND c.status = 'in_session'
		ORDER BY c.started_at DESC
	`;
}

export async function soloDraftConsult(patientId: number, doctorId: number) {
	let [consult] = await client`
		SELECT * FROM dr_only_consultations
		WHERE patient_id = ${patientId} AND doctor_id = ${doctorId} AND status = 'in_session'
		ORDER BY id DESC LIMIT 1
	`;
	if (!consult) {
		const [patient] = await client<{ pid: string }[]>`
			SELECT pid FROM dr_only_patients WHERE id = ${patientId} AND doctor_id = ${doctorId}
		`;
		if (!patient) throw new Error('Patient not found.');
		const [created] = await client<{ id: number }[]>`
			INSERT INTO dr_only_consultations (doctor_id, patient_id, code, status, modality, narrative, started_at, edit_copy)
			VALUES (${doctorId}, ${patientId}, 'pending', 'in_session', 'in_person', '', NOW(), false)
			RETURNING id
		`;
		const code = chartCode('CON', doctorId, patient.pid, created.id);
		[consult] = await client`
			UPDATE dr_only_consultations SET code = ${code}, uid = ${code} WHERE id = ${created.id}
			RETURNING *
		`;
	}
	const [entries, orders, tasks] = await Promise.all([
		client`SELECT * FROM dr_only_consultation_entries WHERE consultation_id = ${consult.id} ORDER BY id`,
		client`SELECT * FROM dr_only_consultation_orders WHERE consultation_id = ${consult.id} ORDER BY id`,
		client`SELECT * FROM dr_only_tasks WHERE consultation_id = ${consult.id} ORDER BY id`
	]);
	return { ...consult, entries, orders, tasks };
}

export async function soloAddConsultEntry(consultId: number, doctorId: number, kind: string, label: string, detail: string) {
	const [consult] = await client<{ id: number }[]>`
		SELECT id FROM dr_only_consultations WHERE id = ${consultId} AND doctor_id = ${doctorId}
	`;
	if (!consult) return;
	await client`
		INSERT INTO dr_only_consultation_entries (consultation_id, kind, label, detail)
		VALUES (${consultId}, ${kind}, ${label}, ${detail || null})
	`;
}

export async function soloRemoveConsultEntry(entryId: number, consultId: number, doctorId: number) {
	await client`
		DELETE FROM dr_only_consultation_entries e
		USING dr_only_consultations c
		WHERE e.id = ${entryId}
		  AND e.consultation_id = ${consultId}
		  AND c.id = e.consultation_id
		  AND c.doctor_id = ${doctorId}
	`;
}

export async function soloSaveNarrative(consultId: number, doctorId: number, narrative: string, modality: string) {
	const safeModality = modality === 'telehealth' ? 'telehealth' : 'in_person';
	await client`
		UPDATE dr_only_consultations
		SET narrative = ${narrative}, modality = ${safeModality}
		WHERE id = ${consultId} AND doctor_id = ${doctorId}
	`;
}

export async function soloAddConsultOrder(
	consultId: number,
	doctorId: number,
	kind: 'medication' | 'test',
	title: string,
	detail: string,
	note: string,
	completesOn: string | null = null,
	tags = ''
) {
	const [consult] = await client<{ id: number; patient_id: number; pid: string }[]>`
		SELECT c.id, c.patient_id, p.pid
		FROM dr_only_consultations c
		JOIN dr_only_patients p ON p.id = c.patient_id
		WHERE c.id = ${consultId} AND c.doctor_id = ${doctorId}
	`;
	if (!consult) return null;

	const [order] = await client<{ id: number }[]>`
		INSERT INTO dr_only_consultation_orders (consultation_id, kind, title, detail, note, tags, completes_on)
		VALUES (${consultId}, ${kind}, ${title}, ${detail || null}, ${note || null}, ${tags || null}, ${completesOn})
		RETURNING id
	`;
	const orderUid = chartCode('ORD', doctorId, consult.pid, order.id);
	await client`UPDATE dr_only_consultation_orders SET uid = ${orderUid} WHERE id = ${order.id}`;

	if (kind === 'test') {
		const [task] = await client<{ id: number }[]>`
			INSERT INTO dr_only_tasks (doctor_id, patient_id, consultation_id, order_id, order_uid, title, detail, note, status)
			VALUES (${doctorId}, ${consult.patient_id}, ${consultId}, ${order.id}, ${orderUid}, ${title}, ${detail || null}, ${note || null}, 'open')
			RETURNING id
		`;
		const taskUid = chartCode('TSK', doctorId, consult.pid, task.id);
		await client`UPDATE dr_only_tasks SET uid = ${taskUid} WHERE id = ${task.id}`;
	}
	return order.id;
}

export async function soloSetConsultCompletion(consultId: number, doctorId: number, completesOn: string | null) {
	await client`
		UPDATE dr_only_consultations SET completes_on = ${completesOn}
		WHERE id = ${consultId} AND doctor_id = ${doctorId}
	`;
}

export async function soloSetFiledCompletion(consultId: number, doctorId: number, completesOn: string | null) {
	await client`
		UPDATE dr_only_consultations SET completes_on = ${completesOn}
		WHERE id = ${consultId} AND doctor_id = ${doctorId}
	`;
	await client`
		UPDATE dr_only_prescriptions SET completes_on = ${completesOn}
		WHERE consultation_id = ${consultId} AND doctor_id = ${doctorId}
	`;
}

async function ensureSoloConsultPrescription(
	consultId: number,
	doctorId: number,
	courseLabel: string,
	completesOn: string | null
) {
	const [existing] = await client<{ id: number }[]>`
		SELECT id FROM dr_only_prescriptions
		WHERE consultation_id = ${consultId} AND doctor_id = ${doctorId}
		ORDER BY id DESC LIMIT 1
	`;
	if (existing) {
		if (completesOn) {
			await client`UPDATE dr_only_prescriptions SET completes_on = ${completesOn} WHERE id = ${existing.id}`;
		}
		return existing.id;
	}
	const [row] = await client<
		{
			patient_id: number;
			pid: string;
			completes_on: Date | string | null;
			doctor_name: string;
			specialty: string;
			location: string;
		}[]
	>`
		SELECT c.patient_id, p.pid, c.completes_on, d.name AS doctor_name, d.specialty, d.location
		FROM dr_only_consultations c
		JOIN dr_only_patients p ON p.id = c.patient_id
		JOIN doctors d ON d.id = c.doctor_id
		WHERE c.id = ${consultId} AND c.doctor_id = ${doctorId}
	`;
	if (!row) return null;
	const rxCode = chartCode('RX', doctorId, row.pid, consultId);
	const [rx] = await client<{ id: number }[]>`
		INSERT INTO dr_only_prescriptions (
			doctor_id, patient_id, consultation_id, code, prescriber, specialty, facility,
			ordered_at, status, course_label, completes_on
		)
		VALUES (
			${doctorId}, ${row.patient_id}, ${consultId}, ${rxCode}, ${row.doctor_name}, ${row.specialty},
			${row.location}, ${nowLocal().stamp}, 'active', ${courseLabel},
			${completesOn || isoDate(row.completes_on) || null}
		)
		RETURNING id
	`;
	return rx.id;
}

export async function soloFileSignedMedication(
	consultId: number,
	doctorId: number,
	title: string,
	completesOn: string | null,
	tags: string,
	note: string
) {
	const rxId = await ensureSoloConsultPrescription(consultId, doctorId, 'Signed during consultation', null);
	if (!rxId) return;
	const marks = tagsFrom(tags);
	const noteText = note.trim();
	const sig = [marks.frequency, marks.meal, noteText].filter(Boolean).join('. ');
	const scheduleDetail = [marks.meal, noteText].filter(Boolean).join(' · ');
	const [nextSort] = await client<{ n: number }[]>`
		SELECT COALESCE(MAX(sort_order), -1)::int + 1 AS n FROM dr_only_prescription_items WHERE prescription_id = ${rxId}
	`;
	await client`
		INSERT INTO dr_only_prescription_items (
			prescription_id, name, form, sig, refills, sort_order, completes_on, frequency, schedule_detail
		)
		VALUES (
			${rxId}, ${title}, 'Oral', ${sig}, '0', ${nextSort?.n ?? 0},
			${completesOn}, ${marks.frequency || null}, ${scheduleDetail || null}
		)
	`;
}

export async function soloUpdateConsultMedication(
	consultId: number,
	orderId: number,
	doctorId: number,
	doctorName: string,
	title: string,
	completesOn: string | null,
	tags: string,
	note: string
) {
	const [order] = await client<{ id: number; title: string; status: string }[]>`
		SELECT o.id, o.title, c.status
		FROM dr_only_consultation_orders o
		JOIN dr_only_consultations c ON c.id = o.consultation_id
		WHERE o.id = ${orderId} AND o.consultation_id = ${consultId} AND o.kind = 'medication' AND c.doctor_id = ${doctorId}
	`;
	if (!order) return { error: 'That medication is not on this consultation.' };

	await client`
		UPDATE dr_only_consultation_orders
		SET title = ${title}, note = ${note || null}, tags = ${tags || null}, completes_on = ${completesOn}
		WHERE id = ${orderId}
	`;
	if (order.title.toLowerCase() !== title.toLowerCase()) {
		await recordMedicineUse(doctorId, doctorName, title, '');
	}
	if (order.status === 'signed') {
		const [rx] = await client<{ id: number }[]>`
			SELECT id FROM dr_only_prescriptions WHERE consultation_id = ${consultId} AND doctor_id = ${doctorId} LIMIT 1
		`;
		if (rx) {
			const marks = tagsFrom(tags);
			const noteText = note.trim();
			const sig = [marks.frequency, marks.meal, noteText].filter(Boolean).join('. ');
			const scheduleDetail = [marks.meal, noteText].filter(Boolean).join(' · ');
			const [item] = await client<{ id: number }[]>`
				SELECT id FROM dr_only_prescription_items
				WHERE prescription_id = ${rx.id} AND lower(name) = lower(${order.title})
				ORDER BY id LIMIT 1
			`;
			if (item) {
				await client`
					UPDATE dr_only_prescription_items
					SET name = ${title}, sig = ${sig}, frequency = ${marks.frequency || null},
						schedule_detail = ${scheduleDetail || null}, completes_on = ${completesOn}
					WHERE id = ${item.id}
				`;
			} else {
				await soloFileSignedMedication(consultId, doctorId, title, completesOn, tags, note);
			}
		}
	}
	return { ok: true as const };
}

export async function soloRemoveConsultOrder(orderId: number, consultId: number, doctorId: number) {
	const [order] = await client<{ id: number; kind: string; title: string; status: string }[]>`
		SELECT o.id, o.kind, o.title, c.status
		FROM dr_only_consultation_orders o
		JOIN dr_only_consultations c ON c.id = o.consultation_id
		WHERE o.id = ${orderId} AND o.consultation_id = ${consultId} AND c.doctor_id = ${doctorId}
	`;
	if (!order) return;

	await client`DELETE FROM dr_only_tasks WHERE order_id = ${orderId} AND doctor_id = ${doctorId}`;
	await client`DELETE FROM dr_only_vaccinations WHERE order_id = ${orderId} AND doctor_id = ${doctorId}`;
	await client`DELETE FROM dr_only_monitoring_plans WHERE order_id = ${orderId} AND doctor_id = ${doctorId}`;
	await client`DELETE FROM dr_only_consultation_orders WHERE id = ${orderId}`;

	if (order.kind === 'medication' && order.status === 'signed') {
		const [rx] = await client<{ id: number }[]>`
			SELECT id FROM dr_only_prescriptions WHERE consultation_id = ${consultId} AND doctor_id = ${doctorId} LIMIT 1
		`;
		if (rx) {
			await client`
				DELETE FROM dr_only_prescription_items
				WHERE id IN (
					SELECT id FROM dr_only_prescription_items
					WHERE prescription_id = ${rx.id} AND lower(name) = lower(${order.title})
					ORDER BY id DESC LIMIT 1
				)
			`;
		}
	}
}

export async function soloPrescriptionPhotos(consultId: number, doctorId: number) {
	return client<{ id: number; file_name: string; content_type: string; created_at: Date | string }[]>`
		SELECT id, file_name, content_type, created_at
		FROM dr_only_prescription_photos
		WHERE consultation_id = ${consultId} AND doctor_id = ${doctorId}
		ORDER BY id
	`;
}

export async function soloAddPrescriptionPhoto(
	consultId: number,
	doctorId: number,
	fileName: string,
	bytes: Buffer,
	ext: string,
	contentType: string
) {
	const [consult] = await client<{ id: number; patient_id: number; status: string }[]>`
		SELECT id, patient_id, status FROM dr_only_consultations
		WHERE id = ${consultId} AND doctor_id = ${doctorId}
	`;
	if (!consult) return { error: 'Consultation not found.' as const };
	const storedName = `dr-rx-${consultId}-${randomBytes(8).toString('hex')}.${ext}`;
	await client`
		INSERT INTO dr_only_prescription_photos (doctor_id, patient_id, consultation_id, file_name, stored_name, content_type, created_at, bytes)
		VALUES (${doctorId}, ${consult.patient_id}, ${consultId}, ${fileName}, ${storedName}, ${contentType}, ${nowLocal().stamp}, ${bytes})
	`;
	if (consult.status === 'signed') {
		await ensureSoloConsultPrescription(consultId, doctorId, 'Photograph of the written prescription', null);
	}
	return { ok: true as const };
}

export async function soloRemovePrescriptionPhoto(photoId: number, consultId: number, doctorId: number) {
	await client`
		DELETE FROM dr_only_prescription_photos
		WHERE id = ${photoId} AND consultation_id = ${consultId} AND doctor_id = ${doctorId}
	`;
}

export async function soloPrescriptionPhotoForDoctor(photoId: number, doctorId: number) {
	const [row] = await client<{ id: number; file_name: string; content_type: string; bytes: Buffer | null }[]>`
		SELECT id, file_name, content_type, bytes
		FROM dr_only_prescription_photos
		WHERE id = ${photoId} AND doctor_id = ${doctorId}
	`;
	return row ?? null;
}

// ============================================================================
// Vaccinations (dr_only_vaccinations)
// ============================================================================

export async function soloGiveVaccination(
	consultId: number,
	doctorId: number,
	input: { name: string; givenOn: string; lot: string; site: string; note: string },
	proof: VaccineProof
) {
	const name = input.name.trim();
	const givenOn = input.givenOn.trim();
	const lot = input.lot.trim().slice(0, 40);
	const site = input.site.trim().slice(0, 80);
	const note = input.note.trim().slice(0, 500);
	if (!name || name.length > 120) return { error: 'Name the vaccination in 120 characters or fewer.' };
	if (!/^\d{4}-\d{2}-\d{2}$/.test(givenOn) || Number.isNaN(Date.parse(givenOn)) || givenOn > liveDay()) {
		return { error: 'Enter a valid date on or before today.' };
	}
	const [consult] = await client<{ id: number; patient_id: number; pid: string }[]>`
		SELECT c.id, c.patient_id, p.pid
		FROM dr_only_consultations c
		JOIN dr_only_patients p ON p.id = c.patient_id
		WHERE c.id = ${consultId} AND c.doctor_id = ${doctorId}
	`;
	if (!consult) return { error: 'Consultation not found.' };

	const detail = [site, lot ? `Lot ${lot}` : ''].filter(Boolean).join(' · ');
	const [order] = await client<{ id: number }[]>`
		INSERT INTO dr_only_consultation_orders (consultation_id, kind, title, detail, note)
		VALUES (${consultId}, 'vaccine', ${name}, ${detail || 'Given in clinic'}, ${note || null})
		RETURNING id
	`;
	const orderUid = chartCode('ORD', doctorId, consult.pid, order.id);
	await client`UPDATE dr_only_consultation_orders SET uid = ${orderUid} WHERE id = ${order.id}`;

	await client`
		INSERT INTO dr_only_vaccinations (
			doctor_id, patient_id, consultation_id, order_id, name, given_on, source, status,
			note, lot, site, proof_name, proof_type, proof_bytes, created_at
		)
		VALUES (
			${doctorId}, ${consult.patient_id}, ${consultId}, ${order.id}, ${name}, ${givenOn},
			'given', 'done', ${note || null}, ${lot || null}, ${site || null},
			${proof?.name ?? null}, ${proof?.type ?? null}, ${proof?.bytes ?? null}, ${nowLocal().stamp}
		)
	`;
	return { saved: true as const };
}

export async function soloOrderVaccination(consultId: number, doctorId: number, nameInput: string, noteInput: string) {
	const name = nameInput.trim();
	const note = noteInput.trim().slice(0, 500);
	if (!name || name.length > 120) return { error: 'Name the vaccination in 120 characters or fewer.' };
	const [consult] = await client<{ id: number; patient_id: number; pid: string }[]>`
		SELECT c.id, c.patient_id, p.pid
		FROM dr_only_consultations c
		JOIN dr_only_patients p ON p.id = c.patient_id
		WHERE c.id = ${consultId} AND c.doctor_id = ${doctorId}
	`;
	if (!consult) return { error: 'Consultation not found.' };

	const [order] = await client<{ id: number }[]>`
		INSERT INTO dr_only_consultation_orders (consultation_id, kind, title, detail, note)
		VALUES (${consultId}, 'vaccine', ${name}, 'Ordered for later', ${note || null})
		RETURNING id
	`;
	const orderUid = chartCode('ORD', doctorId, consult.pid, order.id);
	await client`UPDATE dr_only_consultation_orders SET uid = ${orderUid} WHERE id = ${order.id}`;

	const [task] = await client<{ id: number }[]>`
		INSERT INTO dr_only_tasks (doctor_id, patient_id, consultation_id, order_id, order_uid, title, detail, note, status)
		VALUES (${doctorId}, ${consult.patient_id}, ${consultId}, ${order.id}, ${orderUid}, ${name}, 'Ordered vaccination', ${note || null}, 'open')
		RETURNING id
	`;
	const taskUid = chartCode('TSK', doctorId, consult.pid, task.id);
	await client`UPDATE dr_only_tasks SET uid = ${taskUid} WHERE id = ${task.id}`;
	return { saved: true as const };
}

export async function soloVaccinationsForConsult(consultId: number, doctorId: number) {
	return client<
		{
			id: number;
			name: string;
			given_on: Date | string | null;
			source: string;
			status: string;
			note: string | null;
			lot: string | null;
			site: string | null;
			proof_name: string | null;
			order_id: number | null;
			doctor_name: string | null;
			credentials: string | null;
		}[]
	>`
		SELECT v.id, v.name, v.given_on, v.source, v.status, v.note, v.lot, v.site, v.proof_name, v.order_id,
			d.name AS doctor_name, d.credentials
		FROM dr_only_vaccinations v
		JOIN doctors d ON d.id = v.doctor_id
		WHERE v.consultation_id = ${consultId} AND v.doctor_id = ${doctorId}
		ORDER BY v.id
	`;
}

export async function soloVaccinationProofForDoctor(vaxId: number, doctorId: number) {
	const [row] = await client<{ id: number; proof_name: string; proof_type: string; proof_bytes: Buffer | null }[]>`
		SELECT id, proof_name, proof_type, proof_bytes
		FROM dr_only_vaccinations
		WHERE id = ${vaxId} AND doctor_id = ${doctorId} AND proof_name IS NOT NULL
	`;
	return row ?? null;
}

// ============================================================================
// Monitoring Plans (dr_only_monitoring_plans & dr_only_monitoring_entries)
// ============================================================================

function toMonitoringPlanRecord(row: Record<string, unknown>): MonitoringPlanRecord | null {
	const formula = parseMonitoringFormula(row.formula);
	if (!formula) return null;
	return {
		id: Number(row.id),
		patient_id: Number(row.patient_id),
		consultation_id: row.consultation_id != null ? Number(row.consultation_id) : null,
		order_id: row.order_id != null ? Number(row.order_id) : null,
		task_id: null,
		doctor_id: row.doctor_id != null ? Number(row.doctor_id) : null,
		source: 'ordered',
		status: row.status === 'completed' || row.status === 'paused' ? row.status : 'active',
		title: String(row.title ?? ''),
		instructions: row.instructions ? String(row.instructions) : null,
		formula,
		starts_on: isoDate(row.starts_on as Date | string | null),
		ends_on: row.ends_on ? isoDate(row.ends_on as Date | string | null) : null,
		created_at: (row.created_at as Date | string) ?? '',
		completed_at: (row.completed_at as Date | string | null) ?? null,
		eyes_only: false,
		doctor_name: row.doctor_name ? String(row.doctor_name) : null,
		doctor_credentials: row.doctor_credentials ? String(row.doctor_credentials) : null,
		consultation_code: row.consultation_code ? String(row.consultation_code) : null,
		consultation_uid: row.consultation_uid ? String(row.consultation_uid) : null
	};
}

export async function soloOrderMonitoringPlan(
	consultId: number,
	doctorId: number,
	input: { title: string; instructions: string; formula: MonitoringFormula; startsOn: string; endsOn: string | null }
) {
	const [consult] = await client<{ id: number; patient_id: number; pid: string }[]>`
		SELECT c.id, c.patient_id, p.pid
		FROM dr_only_consultations c
		JOIN dr_only_patients p ON p.id = c.patient_id
		WHERE c.id = ${consultId} AND c.doctor_id = ${doctorId}
	`;
	if (!consult) return { error: 'Consultation not found.' };

	const summary = describeMonitoringPlan(input.formula, input.startsOn, input.endsOn);
	const [order] = await client<{ id: number }[]>`
		INSERT INTO dr_only_consultation_orders (consultation_id, kind, title, detail, note, completes_on)
		VALUES (${consultId}, 'monitoring', ${input.title}, ${summary}, ${input.instructions || null}, ${input.endsOn})
		RETURNING id
	`;
	const orderUid = chartCode('ORD', doctorId, consult.pid, order.id);
	await client`UPDATE dr_only_consultation_orders SET uid = ${orderUid} WHERE id = ${order.id}`;

	const [task] = await client<{ id: number }[]>`
		INSERT INTO dr_only_tasks (doctor_id, patient_id, consultation_id, order_id, order_uid, title, detail, note, status)
		VALUES (${doctorId}, ${consult.patient_id}, ${consultId}, ${order.id}, ${orderUid}, ${input.title}, ${summary}, ${input.instructions || null}, 'open')
		RETURNING id
	`;
	const taskUid = chartCode('TSK', doctorId, consult.pid, task.id);
	await client`UPDATE dr_only_tasks SET uid = ${taskUid} WHERE id = ${task.id}`;

	await client`
		INSERT INTO dr_only_monitoring_plans (
			doctor_id, patient_id, consultation_id, order_id, status, title, instructions, formula, starts_on, ends_on, created_at
		)
		VALUES (
			${doctorId}, ${consult.patient_id}, ${consultId}, ${order.id}, 'active',
			${input.title}, ${input.instructions || null}, ${JSON.stringify(input.formula)}::jsonb,
			${input.startsOn}, ${input.endsOn}, ${nowLocal().stamp}
		)
	`;
	return { saved: true as const };
}

export async function soloMonitoringPlansForConsult(consultId: number, patientId: number, doctorId: number): Promise<MonitoringPlanRecord[]> {
	const rows = await client`
		SELECT mp.*, d.name AS doctor_name, d.credentials AS doctor_credentials,
			c.code AS consultation_code, c.uid AS consultation_uid
		FROM dr_only_monitoring_plans mp
		JOIN doctors d ON d.id = mp.doctor_id
		LEFT JOIN dr_only_consultations c ON c.id = mp.consultation_id
		WHERE mp.consultation_id = ${consultId} AND mp.patient_id = ${patientId} AND mp.doctor_id = ${doctorId}
		ORDER BY mp.id
	`;
	return rows.map(toMonitoringPlanRecord).filter((item): item is MonitoringPlanRecord => Boolean(item));
}

export async function soloMonitoringForPatient(patientId: number, doctorId: number) {
	const [planRows, entryRows] = await Promise.all([
		client`
			SELECT mp.*, d.name AS doctor_name, d.credentials AS doctor_credentials,
				c.code AS consultation_code, c.uid AS consultation_uid
			FROM dr_only_monitoring_plans mp
			JOIN doctors d ON d.id = mp.doctor_id
			LEFT JOIN dr_only_consultations c ON c.id = mp.consultation_id
			WHERE mp.patient_id = ${patientId} AND mp.doctor_id = ${doctorId}
			ORDER BY mp.created_at DESC, mp.id DESC
		`,
		client`
			SELECT me.*
			FROM dr_only_monitoring_entries me
			JOIN dr_only_monitoring_plans mp ON mp.id = me.plan_id
			WHERE me.patient_id = ${patientId} AND mp.doctor_id = ${doctorId}
			ORDER BY me.recorded_at ASC, me.id ASC
		`
	]);
	const plans = planRows.map(toMonitoringPlanRecord).filter((item): item is MonitoringPlanRecord => Boolean(item));
	const entries: MonitoringEntryRecord[] = entryRows.map((row) => ({
		id: Number(row.id),
		plan_id: Number(row.plan_id),
		patient_id: Number(row.patient_id),
		recorded_at: (row.recorded_at as Date | string) ?? '',
		recorded_date: isoDate(row.recorded_date as Date | string | null),
		slot_id: row.slot_id ? String(row.slot_id) : null,
		slot_label: row.slot_label ? String(row.slot_label) : null,
		readings: parseMonitoringReadings(row.readings),
		note: row.note ? String(row.note) : null,
		created_at: (row.created_at as Date | string) ?? ''
	}));
	return { plans, entries };
}

export async function soloUpdateMonitoringPlan(
	doctorId: number,
	patientId: number,
	planId: number,
	input: { title: string; instructions: string; formula: MonitoringFormula; startsOn: string; endsOn: string | null }
) {
	const [plan] = await client<{ id: number; order_id: number | null }[]>`
		SELECT id, order_id FROM dr_only_monitoring_plans
		WHERE id = ${planId} AND patient_id = ${patientId} AND doctor_id = ${doctorId}
	`;
	if (!plan) return { error: 'Monitoring plan not found.' };
	const summary = describeMonitoringPlan(input.formula, input.startsOn, input.endsOn);
	await client`
		UPDATE dr_only_monitoring_plans
		SET title = ${input.title}, instructions = ${input.instructions || null},
			formula = ${JSON.stringify(input.formula)}::jsonb, starts_on = ${input.startsOn}, ends_on = ${input.endsOn}
		WHERE id = ${planId}
	`;
	if (plan.order_id) {
		await client`
			UPDATE dr_only_consultation_orders
			SET title = ${input.title}, detail = ${summary}, note = ${input.instructions || null}, completes_on = ${input.endsOn}
			WHERE id = ${plan.order_id}
		`;
		await client`
			UPDATE dr_only_tasks
			SET title = ${input.title}, detail = ${summary}, note = ${input.instructions || null}
			WHERE order_id = ${plan.order_id}
		`;
	}
	return { ok: true as const };
}

// ============================================================================
// Medical Certificates (dr_only_medical_certificates)
// ============================================================================

export async function soloConsultCertificate(consultId: number, doctorId: number) {
	const [row] = await client<
		{
			id: number;
			code: string | null;
			reason: string;
			rest_from: Date | string;
			rest_until: Date | string;
			issued_on: Date | string;
			status: string;
		}[]
	>`
		SELECT id, code, reason, rest_from, rest_until, issued_on, status
		FROM dr_only_medical_certificates
		WHERE consultation_id = ${consultId} AND doctor_id = ${doctorId}
	`;
	if (!row) return null;
	return {
		id: row.id,
		code: row.code,
		reason: row.reason,
		restFrom: isoDate(row.rest_from),
		restUntil: isoDate(row.rest_until),
		issuedOn: isoDate(row.issued_on),
		status: row.status
	};
}

export async function soloSaveConsultCertificate(
	consultId: number,
	doctorId: number,
	fields: { reason: string; restFrom: string; restUntil: string; issuedOn: string }
) {
	const [consult] = await client<{ id: number; patient_id: number; status: string }[]>`
		SELECT id, patient_id, status FROM dr_only_consultations
		WHERE id = ${consultId} AND doctor_id = ${doctorId}
	`;
	if (!consult || consult.status !== 'in_session') {
		return { error: 'Open the active consultation to edit this certificate.' };
	}
	await client`
		INSERT INTO dr_only_medical_certificates (
			doctor_id, patient_id, consultation_id, reason, rest_from, rest_until, issued_on, status, created_at
		)
		VALUES (
			${doctorId}, ${consult.patient_id}, ${consultId}, ${fields.reason},
			${fields.restFrom}, ${fields.restUntil}, ${fields.issuedOn}, 'draft', ${nowLocal().stamp}
		)
		ON CONFLICT (consultation_id) DO UPDATE
		SET reason = EXCLUDED.reason,
			rest_from = EXCLUDED.rest_from,
			rest_until = EXCLUDED.rest_until,
			issued_on = EXCLUDED.issued_on
	`;
	return { saved: true as const };
}

export async function soloRemoveConsultCertificate(consultId: number, doctorId: number) {
	await client`
		DELETE FROM dr_only_medical_certificates
		WHERE consultation_id = ${consultId} AND doctor_id = ${doctorId} AND status = 'draft'
	`;
}

export async function soloCertificateById(patientId: number, certId: number, doctorId: number): Promise<CertificateDocument | null> {
	const [row] = await client<CertificateDocument[]>`
		SELECT mc.id, mc.consultation_id, mc.patient_id, mc.doctor_id, mc.code, mc.reason,
			mc.rest_from, mc.rest_until, mc.issued_on, mc.status,
			p.pid, p.first_name, p.last_name, p.dob, p.sex, p.nic, p.passport,
			d.name AS doctor_name, d.credentials, d.specialty, d.practice, d.location, d.phone AS doctor_phone, d.npi,
			c.status AS consult_status,
			(SELECT e.id FROM dr_only_encounters e WHERE e.consultation_id = mc.consultation_id ORDER BY e.id DESC LIMIT 1) AS encounter_id
		FROM dr_only_medical_certificates mc
		JOIN dr_only_patients p ON p.id = mc.patient_id
		JOIN doctors d ON d.id = mc.doctor_id
		JOIN dr_only_consultations c ON c.id = mc.consultation_id
		WHERE mc.id = ${certId} AND mc.patient_id = ${patientId} AND mc.doctor_id = ${doctorId}
	`;
	return row ?? null;
}

// ============================================================================
// Finalize / Cancel / Delete Consultation
// ============================================================================

export async function soloFinalizeConsult(
	consultId: number,
	doctorId: number,
	completesOn: string | null,
	charges: { description: string; amount: number }[],
	title: string
) {
	const focus = title.replace(/\s+/g, ' ').trim();
	if (!focus || focus.length > 160) return { error: 'Enter the consultation title.' };
	if (!charges.length) return { error: 'Enter the consultation bill.' };

	const [consult] = await client<
		{
			id: number;
			patient_id: number;
			doctor_id: number;
			status: string;
			uid: string | null;
			narrative: string | null;
			completes_on: Date | string | null;
		}[]
	>`
		SELECT * FROM dr_only_consultations WHERE id = ${consultId} AND doctor_id = ${doctorId}
	`;
	if (!consult || consult.status !== 'in_session') return;

	const orders = await client<
		{
			id: number;
			kind: string;
			title: string;
			detail: string | null;
			note: string | null;
			tags: string | null;
			uid: string | null;
			completes_on: Date | string | null;
		}[]
	>`
		SELECT * FROM dr_only_consultation_orders WHERE consultation_id = ${consultId} ORDER BY id
	`;
	const meds = orders.filter((order) => order.kind === 'medication');
	const completion = completesOn || isoDate(consult.completes_on) || null;
	if (completion) {
		await client`UPDATE dr_only_consultations SET completes_on = ${completion} WHERE id = ${consultId}`;
	}

	const [[doctor], [patient]] = await Promise.all([
		client<{ name: string; specialty: string; practice: string | null; location: string | null }[]>`
			SELECT name, specialty, practice, location FROM doctors WHERE id = ${doctorId}
		`,
		client<{ pid: string }[]>`
			SELECT pid FROM dr_only_patients WHERE id = ${consult.patient_id} AND doctor_id = ${doctorId}
		`
	]);
	if (!doctor || !patient) throw new Error('Doctor or patient not found.');

	const rxCode = chartCode('RX', doctorId, patient.pid, consult.id);
	const billCode = chartCode('INV', doctorId, patient.pid, consult.id);
	const { date, stamp } = nowLocal();

	await client`
		INSERT INTO dr_only_encounters (
			doctor_id, patient_id, consultation_id, doctor_name, doctor_role, practice,
			occurred_on, kind, focus, findings, plan, location, status
		)
		VALUES (
			${doctorId}, ${consult.patient_id}, ${consult.id}, ${doctor.name}, ${doctor.specialty},
			${doctor.practice}, ${date}, ${`${doctor.specialty} Consult`},
			${focus}, ${consult.narrative ?? ''}, 'Orders authorized and saved.', ${doctor.location}, 'finalized'
		)
	`;

	if (meds.length) {
		const [rx] = await client<{ id: number }[]>`
			INSERT INTO dr_only_prescriptions (
				doctor_id, patient_id, consultation_id, code, prescriber, specialty, facility,
				ordered_at, status, course_label, completes_on
			)
			VALUES (
				${doctorId}, ${consult.patient_id}, ${consult.id}, ${rxCode}, ${doctor.name}, ${doctor.specialty},
				${doctor.location}, ${stamp}, 'active', 'Signed during consultation', ${completion}
			)
			RETURNING id
		`;
		for (const [index, med] of meds.entries()) {
			const marks = tagsFrom(med.tags);
			const noteText = String(med.note ?? '').trim();
			const sig = [marks.frequency, marks.meal, noteText].filter(Boolean).join('. ');
			const scheduleDetail = [marks.meal, noteText].filter(Boolean).join(' · ');
			await client`
				INSERT INTO dr_only_prescription_items (
					prescription_id, name, form, sig, refills, sort_order, completes_on, frequency, schedule_detail
				)
				VALUES (
					${rx.id}, ${med.title}, 'Oral', ${sig}, '0', ${index},
					${isoDate(med.completes_on) || null}, ${marks.frequency || null}, ${scheduleDetail || null}
				)
			`;
		}
	} else {
		const [photo] = await client<{ id: number }[]>`
			SELECT id FROM dr_only_prescription_photos WHERE consultation_id = ${consultId} LIMIT 1
		`;
		if (photo) {
			await ensureSoloConsultPrescription(consultId, doctorId, 'Photograph of the written prescription', completion);
		}
	}

	const fee = Math.round(charges.reduce((sum, line) => sum + line.amount, 0) * 100) / 100;
	const [invoice] = await client<{ id: number }[]>`
		INSERT INTO dr_only_invoices (
			doctor_id, patient_id, consultation_id, code, title, issued_on, due_on, status, note, patient_due
		)
		VALUES (
			${doctorId}, ${consult.patient_id}, ${consult.id}, ${billCode}, 'Clinic consultation',
			${date}, ${addDays(date, 30)}, 'pending', 'Practice invoice', ${fee}
		)
		RETURNING id
	`;
	for (const line of charges) {
		await client`
			INSERT INTO dr_only_invoice_lines (invoice_id, description, amount)
			VALUES (${invoice.id}, ${line.description}, ${line.amount})
		`;
	}

	const [draftCert] = await client<{ id: number }[]>`
		SELECT id FROM dr_only_medical_certificates WHERE consultation_id = ${consultId} AND doctor_id = ${doctorId}
	`;
	let issuedCert = false;
	if (draftCert) {
		const certCode = chartCode('MC', doctorId, patient.pid, draftCert.id);
		await client`
			UPDATE dr_only_medical_certificates
			SET status = 'issued', code = COALESCE(code, ${certCode})
			WHERE id = ${draftCert.id}
		`;
		issuedCert = true;
	}

	await client`
		UPDATE dr_only_consultations
		SET status = 'signed', ended_at = COALESCE(ended_at, NOW())
		WHERE id = ${consultId}
	`;

	const [photoCount] = await client<{ count: number }[]>`
		SELECT COUNT(*)::int AS count FROM dr_only_prescription_photos WHERE consultation_id = ${consultId}
	`;
	return { medications: meds.length, photos: photoCount?.count ?? 0, certificate: issuedCert };
}

export async function soloCancelConsult(consultId: number, doctorId: number) {
	const [consult] = await client<{ id: number; pid: string }[]>`
		SELECT c.id, p.pid
		FROM dr_only_consultations c
		JOIN dr_only_patients p ON p.id = c.patient_id
		WHERE c.id = ${consultId} AND c.doctor_id = ${doctorId} AND c.status = 'in_session'
	`;
	if (!consult) return { error: 'That consultation is not open.' };
	await client`DELETE FROM dr_only_consultations WHERE id = ${consult.id}`;
	return { pid: consult.pid };
}

export async function soloDeleteConsult(consultId: number, doctorId: number, patientId: number) {
	const [consult] = await client<{ id: number; edit_copy: boolean; pid: string }[]>`
		SELECT c.id, c.edit_copy, p.pid
		FROM dr_only_consultations c
		JOIN dr_only_patients p ON p.id = c.patient_id
		WHERE c.id = ${consultId} AND c.doctor_id = ${doctorId} AND c.patient_id = ${patientId}
	`;
	if (!consult) return { error: 'Consultation not found.' };
	if (!consult.edit_copy) {
		await client`DELETE FROM dr_only_encounters WHERE consultation_id = ${consult.id} AND doctor_id = ${doctorId}`;
	}
	await client`DELETE FROM dr_only_consultations WHERE id = ${consult.id}`;
	return { pid: consult.pid };
}

export async function soloConsultForChart(patientId: number, consultId: number, doctorId: number) {
	const [consult] = await client`
		SELECT * FROM dr_only_consultations
		WHERE id = ${consultId} AND patient_id = ${patientId} AND doctor_id = ${doctorId}
	`;
	if (!consult) return null;
	const [orders, photos] = await Promise.all([
		client`SELECT * FROM dr_only_consultation_orders WHERE consultation_id = ${consultId} ORDER BY id`,
		soloPrescriptionPhotos(consultId, doctorId)
	]);
	return { ...consult, orders, photos };
}

export async function soloConsultForEncounterEdit(patientId: number, encounterId: number, doctorId: number) {
	const [visit] = await client<
		{
			id: number;
			consultation_id: number | null;
			occurred_on: Date | string;
			findings: string | null;
			pid: string;
		}[]
	>`
		SELECT e.id, e.consultation_id, e.occurred_on, e.findings, p.pid
		FROM dr_only_encounters e
		JOIN dr_only_patients p ON p.id = e.patient_id
		WHERE e.id = ${encounterId} AND e.patient_id = ${patientId} AND e.doctor_id = ${doctorId}
	`;
	if (!visit) return { error: 'Consultation not found.' as const };
	if (visit.consultation_id) {
		const [existing] = await client<{ id: number; status: string }[]>`
			SELECT id, status FROM dr_only_consultations
			WHERE id = ${visit.consultation_id} AND doctor_id = ${doctorId}
		`;
		if (existing?.status === 'signed') return { consultId: existing.id };
	}
	const [created] = await client<{ id: number }[]>`
		INSERT INTO dr_only_consultations (doctor_id, patient_id, code, status, modality, narrative, started_at, ended_at, edit_copy)
		VALUES (${doctorId}, ${patientId}, 'pending', 'signed', 'in_person', ${visit.findings ?? ''}, ${visit.occurred_on}, ${visit.occurred_on}, true)
		RETURNING id
	`;
	const code = chartCode('CON', doctorId, visit.pid, created.id);
	await client`UPDATE dr_only_consultations SET code = ${code}, uid = ${code} WHERE id = ${created.id}`;
	await client`UPDATE dr_only_encounters SET consultation_id = ${created.id} WHERE id = ${visit.id}`;
	return { consultId: created.id };
}

// ============================================================================
// Chart & Detail Views (dr_only_*)
// ============================================================================

export async function soloPrescriptionsFor(patientId: number, doctorId: number) {
	const [rows, items, photos] = await Promise.all([
		client`
			SELECT * FROM dr_only_prescriptions
			WHERE patient_id = ${patientId} AND doctor_id = ${doctorId}
			ORDER BY ordered_at DESC, id DESC
		`,
		client`
			SELECT i.*
			FROM dr_only_prescription_items i
			JOIN dr_only_prescriptions p ON p.id = i.prescription_id
			WHERE p.patient_id = ${patientId} AND p.doctor_id = ${doctorId}
			ORDER BY i.sort_order, i.id
		`,
		client<{ id: number; consultation_id: number; file_name: string; content_type: string }[]>`
			SELECT id, consultation_id, file_name, content_type
			FROM dr_only_prescription_photos
			WHERE patient_id = ${patientId} AND doctor_id = ${doctorId}
			ORDER BY id
		`
	]);
	return rows.map((row) => ({
		...row,
		items: items
			.filter((item) => item.prescription_id === row.id)
			.map((item) => ({ ...item, notes: [] as never[], earlier: [] as never[] })),
		photos: photos
			.filter((photo) => row.consultation_id != null && photo.consultation_id === row.consultation_id)
			.map(({ id, file_name, content_type }) => ({ id, file_name, content_type }))
	}));
}

export async function soloPrescriptionById(patientId: number, rxId: number, doctorId: number) {
	const all = await soloPrescriptionsFor(patientId, doctorId);
	return all.find((item) => Number(item.id) === rxId) ?? null;
}

export async function soloRenewPrescription(patientId: number, rxId: number, doctorId: number) {
	const [updated] = await client<{ id: number }[]>`
		UPDATE dr_only_prescriptions
		SET status = 'active'
		WHERE id = ${rxId} AND patient_id = ${patientId} AND doctor_id = ${doctorId}
		RETURNING id
	`;
	return Boolean(updated);
}

export async function soloOrderLab(
	patientId: number,
	doctorId: number,
	name: string,
	facility: string,
	orderingMd: string
) {
	const [patient] = await client<{ pid: string }[]>`
		SELECT pid FROM dr_only_patients WHERE id = ${patientId} AND doctor_id = ${doctorId}
	`;
	if (!patient) return;
	const [lab] = await client<{ id: number }[]>`
		INSERT INTO dr_only_labs (
			doctor_id, patient_id, name, category, collected_on, facility, status, ordering_md, acknowledged
		)
		VALUES (
			${doctorId}, ${patientId}, ${name}, 'Laboratory', ${nowLocal().date},
			${facility}, 'ordered', ${orderingMd}, false
		)
		RETURNING id
	`;
	const uid = chartCode('LAB', doctorId, patient.pid, lab.id);
	await client`UPDATE dr_only_labs SET uid = ${uid}, panel_id = ${uid} WHERE id = ${lab.id}`;
}

export async function soloLabsFor(patientId: number, doctorId: number) {
	const [rows, results] = await Promise.all([
		client`
			SELECT * FROM dr_only_labs
			WHERE patient_id = ${patientId} AND doctor_id = ${doctorId}
			ORDER BY collected_on DESC NULLS LAST, id DESC
		`,
		client`
			SELECT r.*
			FROM dr_only_lab_results r
			JOIN dr_only_labs l ON l.id = r.lab_id
			WHERE l.patient_id = ${patientId} AND l.doctor_id = ${doctorId}
			ORDER BY r.sort_order, r.id
		`
	]);
	return rows.map((row) => ({
		...row,
		results: results.filter((result) => result.lab_id === row.id)
	}));
}

export async function soloLabById(patientId: number, labId: number, doctorId: number) {
	const all = await soloLabsFor(patientId, doctorId);
	return all.find((item) => Number(item.id) === labId) ?? null;
}

export async function soloAcknowledgeLab(labId: number, patientId: number, doctorId: number) {
	await client`
		UPDATE dr_only_labs
		SET acknowledged = true
		WHERE id = ${labId} AND patient_id = ${patientId} AND doctor_id = ${doctorId}
	`;
}

export async function soloImagingFor(patientId: number, doctorId: number) {
	return client`
		SELECT * FROM dr_only_imaging_studies
		WHERE patient_id = ${patientId} AND doctor_id = ${doctorId}
		ORDER BY performed_on DESC NULLS LAST, id DESC
	`;
}

export async function soloImagingById(patientId: number, studyId: number, doctorId: number) {
	const [row] = await client`
		SELECT * FROM dr_only_imaging_studies
		WHERE id = ${studyId} AND patient_id = ${patientId} AND doctor_id = ${doctorId}
	`;
	return row ?? null;
}

export async function soloTaskFileForDoctor(taskId: number, doctorId: number) {
	const [row] = await client<{ id: number; file_name: string | null; stored_name: string | null; file_bytes: Buffer | null }[]>`
		SELECT id, file_name, stored_name, file_bytes
		FROM dr_only_tasks
		WHERE id = ${taskId} AND doctor_id = ${doctorId} AND stored_name IS NOT NULL
	`;
	return row ?? null;
}

export async function soloChartForPatient(patientId: number, doctor: { id: number; name: string }) {
	const [
		encounters,
		prescriptions,
		imaging,
		labs,
		tasks,
		consultations,
		vaccinations,
		monitoring,
		certificates,
		appointments
	] = await Promise.all([
		client`
			SELECT e.*, c.started_at
			FROM dr_only_encounters e
			LEFT JOIN dr_only_consultations c ON c.id = e.consultation_id
			WHERE e.patient_id = ${patientId} AND e.doctor_id = ${doctor.id}
			ORDER BY COALESCE(c.started_at, e.occurred_on::timestamptz) DESC, e.id DESC
		`,
		soloPrescriptionsFor(patientId, doctor.id),
		soloImagingFor(patientId, doctor.id),
		soloLabsFor(patientId, doctor.id),
		client`
			SELECT t.*, c.code AS consultation_code, c.uid AS consultation_uid, c.started_at,
				o.kind AS order_kind, d.name AS doctor_name,
				mp.id AS monitoring_plan_id, mp.status AS monitoring_status,
				'ordered'::text AS monitoring_source,
				v.id AS vaccination_id, (v.proof_name IS NOT NULL) AS has_proof
			FROM dr_only_tasks t
			JOIN dr_only_consultations c ON c.id = t.consultation_id
			JOIN doctors d ON d.id = t.doctor_id
			LEFT JOIN dr_only_consultation_orders o ON o.id = t.order_id
			LEFT JOIN dr_only_monitoring_plans mp ON mp.order_id = t.order_id AND mp.doctor_id = t.doctor_id
			LEFT JOIN dr_only_vaccinations v ON v.order_id = t.order_id AND v.doctor_id = t.doctor_id
			WHERE t.patient_id = ${patientId} AND t.doctor_id = ${doctor.id}
			ORDER BY t.id DESC
		`,
		client`
			SELECT c.id, c.status, c.modality, c.narrative, c.code, c.started_at, c.doctor_id,
				d.name AS doctor_name, d.credentials, d.specialty
			FROM dr_only_consultations c
			JOIN doctors d ON d.id = c.doctor_id
			WHERE c.patient_id = ${patientId} AND c.doctor_id = ${doctor.id}
			ORDER BY c.started_at DESC, c.id DESC
		`,
		client`
			SELECT v.id, v.doctor_id, v.name, v.given_on, v.source, v.status, v.note, v.lot, v.site, v.proof_name, v.order_id,
				d.name AS doctor_name, d.credentials
			FROM dr_only_vaccinations v
			JOIN doctors d ON d.id = v.doctor_id
			WHERE v.patient_id = ${patientId} AND v.doctor_id = ${doctor.id} AND v.status = 'done'
			ORDER BY v.given_on DESC NULLS LAST, v.id DESC
		`,
		soloMonitoringForPatient(patientId, doctor.id),
		client`
			SELECT mc.id, mc.doctor_id, mc.code, mc.reason, mc.rest_from, mc.rest_until, mc.issued_on, mc.status,
				d.name AS doctor_name, d.credentials, d.specialty
			FROM dr_only_medical_certificates mc
			JOIN doctors d ON d.id = mc.doctor_id
			WHERE mc.patient_id = ${patientId} AND mc.doctor_id = ${doctor.id} AND mc.status = 'issued'
			ORDER BY mc.issued_on DESC, mc.id DESC
		`,
		client`
			SELECT a.*, d.name AS doctor_name, d.credentials, d.specialty
			FROM dr_only_appointments a
			JOIN doctors d ON d.id = a.doctor_id
			WHERE a.patient_id = ${patientId}
			  AND a.doctor_id = ${doctor.id}
			  AND a.starts_at::date >= ${CLINIC_DAY}::date
			  AND a.status NOT IN ('cancelled', 'declined')
			ORDER BY a.starts_at
		`
	]);

	return {
		encounters,
		prescriptions,
		imaging,
		labs,
		tasks,
		reports: [] as never[],
		consultations,
		vaccinations,
		monitoringPlans: monitoring.plans,
		monitoringEntries: monitoring.entries,
		vitals: [] as never[],
		doseLogs: [] as never[],
		certificates,
		appointments
	};
}

async function soloConsultParts(patientId: number, consultId: number, doctorId: number) {
	const [consult] = await client<
		{
			id: number;
			doctor_id: number;
			code: string;
			status: string;
			modality: string;
			narrative: string | null;
			completes_on: Date | string | null;
			started_at: Date | string;
			edit_copy: boolean;
			doctor_name: string;
			credentials: string;
			specialty: string;
			practice: string;
			location: string;
		}[]
	>`
		SELECT c.*, d.name AS doctor_name, d.credentials, d.specialty, d.practice, d.location
		FROM dr_only_consultations c
		JOIN doctors d ON d.id = c.doctor_id
		WHERE c.id = ${consultId} AND c.patient_id = ${patientId} AND c.doctor_id = ${doctorId}
	`;
	if (!consult) return null;
	const [entries, orders, tasks, photos, certificates, allPrescriptions] = await Promise.all([
		client<{ id: number; kind: string; label: string; detail: string | null }[]>`
			SELECT id, kind, label, detail FROM dr_only_consultation_entries
			WHERE consultation_id = ${consultId} ORDER BY id
		`,
		client<{ id: number; kind: string; title: string; detail: string | null; note: string | null; completes_on: Date | string | null }[]>`
			SELECT id, kind, title, detail, note, completes_on FROM dr_only_consultation_orders
			WHERE consultation_id = ${consultId} ORDER BY id
		`,
		client<{ id: number; title: string; detail: string | null; note: string | null; status: string }[]>`
			SELECT id, title, detail, note, status FROM dr_only_tasks
			WHERE consultation_id = ${consultId} AND doctor_id = ${doctorId} ORDER BY id
		`,
		soloPrescriptionPhotos(consultId, doctorId),
		client<
			{ id: number; code: string | null; reason: string; rest_from: Date | string; rest_until: Date | string; issued_on: Date | string; status: string }[]
		>`
			SELECT id, code, reason, rest_from, rest_until, issued_on, status
			FROM dr_only_medical_certificates
			WHERE consultation_id = ${consultId} AND doctor_id = ${doctorId}
		`,
		soloPrescriptionsFor(patientId, doctorId)
	]);
	const prescriptions = allPrescriptions.filter((rx) => Number(rx.consultation_id) === consultId);
	return { consult, entries, orders, tasks, photos, certificates, prescriptions };
}

export async function soloVisitByConsult(
	patientId: number,
	consultId: number,
	doctor: { id: number; name: string },
	pid: string
): Promise<VisitRecord | null> {
	const parts = await soloConsultParts(patientId, consultId, doctor.id);
	if (!parts) return null;
	const { consult, entries, orders, tasks, photos, certificates, prescriptions } = parts;
	const [enc] = await client<{ focus: string | null }[]>`
		SELECT focus FROM dr_only_encounters
		WHERE patient_id = ${patientId} AND consultation_id = ${consultId} AND doctor_id = ${doctor.id}
		ORDER BY id DESC LIMIT 1
	`;
	const open = consult.status === 'in_session';
	const editable = consult.status === 'signed';
	const docLabel = [consult.doctor_name, consult.credentials].filter(Boolean).join(', ');
	return {
		when: consult.started_at,
		status: consult.status,
		code: consult.code,
		modality: consult.modality ?? '',
		doctor: docLabel,
		role: consult.specialty ?? '',
		practice: consult.practice ?? '',
		location: consult.location ?? '',
		kind: consult.specialty ? `${consult.specialty} Consult` : 'Consultation',
		focus: enc?.focus?.trim() || (consult.narrative?.trim() ? consult.narrative.trim().split('\n')[0] : 'Consultation in progress'),
		findings: '',
		plan: '',
		narrative: consult.narrative ?? '',
		continueHref: open ? `/doctors/app/patients/${pid}/consult` : '',
		editHref: editable ? `/doctors/app/patients/${pid}/consults/${consult.id}/prescription` : '',
		deleteId: consult.id,
		keepsChartVisit: Boolean(consult.edit_copy),
		photos,
		certificates,
		entries,
		orders,
		tasks,
		prescriptions,
		referrals: []
	};
}

export async function soloVisitByEncounter(
	patientId: number,
	encounterId: number,
	doctor: { id: number; name: string },
	pid: string
): Promise<VisitRecord | null> {
	const [visit] = await client<
		{
			id: number;
			consultation_id: number | null;
			occurred_on: Date | string;
			status: string;
			doctor_name: string;
			doctor_role: string;
			practice: string | null;
			location: string | null;
			kind: string;
			focus: string;
			findings: string | null;
			plan: string | null;
		}[]
	>`
		SELECT * FROM dr_only_encounters
		WHERE id = ${encounterId} AND patient_id = ${patientId} AND doctor_id = ${doctor.id}
	`;
	if (!visit) return null;
	const linked = visit.consultation_id ? await soloConsultParts(patientId, visit.consultation_id, doctor.id) : null;
	const open = linked?.consult.status === 'in_session';
	const editable = linked?.consult.status === 'signed';
	return {
		when: linked?.consult.started_at ?? visit.occurred_on,
		status: visit.status,
		code: linked?.consult.code ?? '',
		modality: linked?.consult.modality ?? '',
		doctor: visit.doctor_name,
		role: visit.doctor_role,
		practice: visit.practice ?? '',
		location: visit.location ?? '',
		kind: visit.kind,
		focus: visit.focus,
		findings: visit.findings ?? '',
		plan: visit.plan ?? '',
		narrative: linked && linked.consult.narrative !== visit.findings ? (linked.consult.narrative ?? '') : '',
		continueHref: open ? `/doctors/app/patients/${pid}/consult` : '',
		editHref:
			editable && linked
				? `/doctors/app/patients/${pid}/consults/${linked.consult.id}/prescription`
				: !linked
					? `/doctors/app/patients/${pid}/visits/${visit.id}/prescription`
					: '',
		deleteId: linked ? linked.consult.id : 0,
		keepsChartVisit: Boolean(linked?.consult.edit_copy),
		photos: linked?.photos ?? [],
		certificates: linked?.certificates ?? [],
		entries: linked?.entries ?? [],
		orders: linked?.orders ?? [],
		tasks: linked?.tasks ?? [],
		prescriptions: linked?.prescriptions ?? [],
		referrals: [],
		encounterId: visit.id
	};
}

// ============================================================================
// History & Practice Analytics (dr_only_*)
// ============================================================================

export async function soloConsultHistory(doctorId: number): Promise<ConsultHistoryItem[]> {
	const [consults, encounters] = await Promise.all([
		client<
			{
				id: number;
				code: string;
				narrative: string | null;
				focus: string | null;
				started_at: Date | string;
				pid: string;
				first_name: string;
				last_name: string;
				specialty: string;
			}[]
		>`
			SELECT c.id, c.code, c.narrative, c.started_at, p.pid, p.first_name, p.last_name, d.specialty,
				(SELECT e.focus FROM dr_only_encounters e WHERE e.consultation_id = c.id ORDER BY e.id DESC LIMIT 1) AS focus
			FROM dr_only_consultations c
			JOIN dr_only_patients p ON p.id = c.patient_id
			JOIN doctors d ON d.id = c.doctor_id
			WHERE c.doctor_id = ${doctorId}
			  AND c.status = 'signed'
			  AND c.edit_copy = false
			ORDER BY c.started_at DESC
		`,
		client<
			{
				id: number;
				focus: string;
				occurred_on: Date | string;
				pid: string;
				first_name: string;
				last_name: string;
				doctor_role: string;
			}[]
		>`
			SELECT e.id, e.focus, e.occurred_on, p.pid, p.first_name, p.last_name, e.doctor_role
			FROM dr_only_encounters e
			JOIN dr_only_patients p ON p.id = e.patient_id
			WHERE e.doctor_id = ${doctorId}
			  AND (
				e.consultation_id IS NULL
				OR NOT EXISTS (
					SELECT 1 FROM dr_only_consultations c
					WHERE c.id = e.consultation_id
					  AND c.doctor_id = ${doctorId}
					  AND c.status = 'signed'
					  AND c.edit_copy = false
				)
			  )
			ORDER BY e.occurred_on DESC
		`
	]);

	const rows: ConsultHistoryItem[] = [
		...consults.map((consult) => ({
			kind: 'consult' as const,
			id: consult.id,
			code: consult.code,
			when: consult.started_at,
			title: consult.focus?.trim() || consult.narrative?.trim().split('\n')[0] || 'Signed consultation',
			pid: consult.pid,
			first_name: consult.first_name,
			last_name: consult.last_name,
			specialty: consult.specialty ?? '',
			href: `/doctors/app/patients/${consult.pid}/consults/${consult.id}`
		})),
		...encounters.map((visit) => ({
			kind: 'encounter' as const,
			id: visit.id,
			code: '',
			when: visit.occurred_on,
			title: visit.focus,
			pid: visit.pid,
			first_name: visit.first_name,
			last_name: visit.last_name,
			specialty: visit.doctor_role ?? '',
			href: `/doctors/app/patients/${visit.pid}/visits/${visit.id}`
		}))
	];
	rows.sort((a, b) => asDate(b.when).getTime() - asDate(a.when).getTime());
	return rows;
}

function activityStamp(value: Date | string) {
	return isoDate(value) ? (value instanceof Date ? value.toISOString() : String(value)) : '';
}

function activityDay(value: Date | string) {
	return isoDate(value);
}

function activityName(raw: string | null) {
	return (raw ?? '').replace(/\s+/g, ' ').trim();
}

function bookedMinutes(
	appointments: { patient_id: number; starts_at: Date | string; duration_min: number }[],
	patientId: number,
	when: Date | string
) {
	const day = activityDay(when);
	const hit = appointments.find((a) => a.patient_id === patientId && activityDay(a.starts_at) === day);
	return hit ? Number(hit.duration_min) : null;
}

export async function soloPracticeActivity(doctorId: number): Promise<PracticeActivity> {
	const [consults, encounters, appointments, prescribed, ordered] = await Promise.all([
		client<{ id: number; patient_id: number; started_at: Date | string; status: string; minutes: number | null }[]>`
			SELECT c.id, c.patient_id, c.started_at, c.status,
				CASE
					WHEN c.ended_at IS NOT NULL AND c.ended_at >= c.started_at
					THEN GREATEST(1, ROUND(EXTRACT(EPOCH FROM (c.ended_at - c.started_at)) / 60.0))::int
					ELSE NULL
				END AS minutes
			FROM dr_only_consultations c
			WHERE c.doctor_id = ${doctorId}
			  AND c.edit_copy = false
			  AND c.status IN ('signed', 'in_session')
		`,
		client<{ patient_id: number; occurred_on: Date | string; consultation_id: number | null }[]>`
			SELECT patient_id, occurred_on, consultation_id
			FROM dr_only_encounters
			WHERE doctor_id = ${doctorId}
		`,
		client<{ patient_id: number; starts_at: Date | string; duration_min: number }[]>`
			SELECT patient_id, starts_at, duration_min
			FROM dr_only_appointments
			WHERE doctor_id = ${doctorId}
		`,
		client<{ patient_id: number; at: Date | string; name: string }[]>`
			SELECT rx.patient_id, rx.ordered_at AS at, i.name
			FROM dr_only_prescription_items i
			JOIN dr_only_prescriptions rx ON rx.id = i.prescription_id
			WHERE rx.doctor_id = ${doctorId}
		`,
		client<{ patient_id: number; at: Date | string; title: string }[]>`
			SELECT c.patient_id, c.started_at AS at, o.title
			FROM dr_only_consultation_orders o
			JOIN dr_only_consultations c ON c.id = o.consultation_id
			WHERE c.doctor_id = ${doctorId}
			  AND c.edit_copy = false
			  AND c.status IN ('signed', 'in_session')
			  AND o.kind = 'medication'
		`
	]);

	const consultIds = new Set(consults.map((row) => row.id));
	const visits: PracticeActivity['visits'] = [];
	for (const consult of consults) {
		const recorded = consult.minutes == null ? null : Number(consult.minutes);
		const minutes =
			recorded && recorded > 0
				? recorded
				: consult.status === 'signed'
					? bookedMinutes(appointments, consult.patient_id, consult.started_at)
					: null;
		visits.push({ at: activityStamp(consult.started_at), minutes });
	}
	for (const visit of encounters) {
		if (visit.consultation_id && consultIds.has(visit.consultation_id)) continue;
		visits.push({
			at: activityStamp(visit.occurred_on),
			minutes: bookedMinutes(appointments, visit.patient_id, visit.occurred_on)
		});
	}

	const seen = new Set<string>();
	const scripts: PracticeActivity['scripts'] = [];
	const keep = (patientId: number, at: Date | string, raw: string | null) => {
		const name = activityName(raw);
		if (!name) return;
		const key = `${patientId}|${activityDay(at)}|${name.toLowerCase()}`;
		if (seen.has(key)) return;
		seen.add(key);
		scripts.push({ at: activityStamp(at), name });
	};
	for (const row of prescribed) keep(row.patient_id, row.at, row.name);
	for (const row of ordered) keep(row.patient_id, row.at, row.title);
	return { visits, scripts };
}

export { formatLongDate, formatTime };
