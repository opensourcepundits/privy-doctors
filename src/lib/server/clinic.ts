import { randomBytes } from 'node:crypto';

function sealText(patientId: unknown, column: string, value: string | null) {
	if (typeof patientId !== 'number') throw new Error('Patient not found.');
	return sealField(patientId, column, value);
}

function attach<T, E extends Record<string, unknown>>(row: T, extra: E): T & E {
	return { ...(row as object), ...extra } as T & E;
}
import { tagsFrom } from '#lib/doses';
import {
	DEFAULT_DOCTOR_SHARING,
	parseDoctorSharing,
	sharingModuleForOrderKind,
	type DoctorSharingModule,
	type DoctorSharingSettings
} from '#lib/doctor-sharing';
import { eyesOn } from '#lib/eyes';
import { parseGoogleMapsPin } from '#lib/maps';
import {
	describeMonitoringPlan,
	extractBpHrFromEntry,
	parseMonitoringFormula,
	parseMonitoringReadings,
	readMonitoringEntryForm,
	type MonitoringEntryRecord,
	type MonitoringFormula,
	type MonitoringPlanRecord
} from '#lib/monitoring';
import { medsLabel, parseMeds } from '#lib/report-form';
import { CLINIC_DAY, asDate, formatDate, formatLongDate, formatTime, isoDate, liveDay, money } from '#lib/format';
import { priorityOf } from '#lib/priority';
import { addDays, localStamp, openSlots, parseClock, type WindowRow } from '#lib/schedule';
import {
	ChartDeleted,
	discardDek,
	identityIndex,
	openPatientFile,
	presentChart,
	presentEach,
	rebindChart,
	sealPatientFile,
	sealText as sealField,
	shredPatient as shredPatientRecord
} from './chart-crypto';
import { client, type ClinicSql } from './db';
import { clockNow } from './clock';
import type { PushCategory } from '#lib/notifications';
import { sendPushNotification } from './push';
import { isSoloMode } from './solo-mode';
import { resolveImagePaths } from './storage';
import { currentChartViewer, type ChartViewer } from './viewer-context';
import {
	deletePrescriptionPhoto,
	deleteReportFile,
	deleteTaskPdf,
	deleteVaccineProof,
	readPrescriptionPhoto,
	readVaccineProof,
	savePrescriptionPhoto,
	saveVaccineProof
} from './uploads';

export type PatientRow = {
	id: number;
	user_id: number | null;
	primary_doctor_id: number | null;
	pid: string;
	record_token: string | null;
	first_name: string;
	last_name: string;
	other_names: string | null;
	dob: Date | string | null;
	shredded?: boolean;
	sex: string;
	blood_type: string | null;
	allergies: string[];
	conditions: string[];
	surgeries: { year: string; name: string; eyes_only?: boolean }[];
	phone: string | null;
	nic: string | null;
	passport: string | null;
	concierge_note: string | null;
	insurance_name: string | null;
	insurance_group: string | null;
	insurance_member: string | null;
	pharmacy_name: string | null;
	pharmacy_address: string | null;
	pharmacy_phone: string | null;
};

export async function doctorForUser(userId: number) {
	const [doctor] = await client`
		SELECT * FROM doctors WHERE user_id = ${userId}
	`;
	if (!doctor) return null;
	return {
		...doctor,
		sharing_settings: parseDoctorSharing(doctor.sharing_settings)
	};
}

function isMissingSharingSettingsColumn(error: unknown) {
	if (!error || typeof error !== 'object') return false;
	const rec = error as { code?: unknown; message?: unknown };
	const code = typeof rec.code === 'string' ? rec.code : '';
	const message = typeof rec.message === 'string' ? rec.message : '';
	return (
		(code === '42703' && /sharing_settings/i.test(message)) ||
		/column\s+[^\s]*sharing_settings[^\s]*\s+does not exist/i.test(message) ||
		/column\s+"?sharing_settings"?\s+of relation "doctors" does not exist/i.test(message)
	);
}

type DoctorSharingEntry = { id: number; name: string; settings: DoctorSharingSettings };

async function doctorSharingIndex(): Promise<DoctorSharingEntry[]> {
	try {
		const rows = await client<{ id: number; name: string; sharing_settings: unknown }[]>`
			SELECT id, name, sharing_settings FROM doctors
		`;
		return rows.map((row) => ({
			id: Number(row.id),
			name: String(row.name ?? ''),
			settings: parseDoctorSharing(row.sharing_settings)
		}));
	} catch (error) {
		if (!isMissingSharingSettingsColumn(error)) throw error;
		const rows = await client<{ id: number; name: string }[]>`SELECT id, name FROM doctors`;
		return rows.map((row) => ({
			id: Number(row.id),
			name: String(row.name ?? ''),
			settings: { ...DEFAULT_DOCTOR_SHARING }
		}));
	}
}

function findAuthorDoctor(
	index: DoctorSharingEntry[],
	ref: { doctorId?: number | null; doctorName?: string | null }
): DoctorSharingEntry | null {
	if (ref.doctorId != null && Number.isInteger(Number(ref.doctorId)) && Number(ref.doctorId) > 0) {
		const byId = index.find((entry) => entry.id === Number(ref.doctorId));
		if (byId) return byId;
	}
	const rawName = (ref.doctorName ?? '').trim();
	if (!rawName) return null;
	const lower = rawName.toLowerCase();
	if (lower === 'self-reported' || lower === 'patient') return null;
	return index.find((entry) => sameClinician(rawName, entry.name)) ?? null;
}

function canSeeDoctorModule(
	viewer: ChartViewer | null,
	author: DoctorSharingEntry | null,
	module: DoctorSharingModule
): boolean {
	if (!viewer || !author) return true;
	if (viewer.role === 'doctor') {
		if (viewer.doctorId === author.id) return true;
		return author.settings[module];
	}
	return author.settings.shareWithPatients;
}

export async function canViewerSeeDoctorRecord(
	ref: { doctorId?: number | null; doctorName?: string | null },
	module: DoctorSharingModule,
	viewerOverride?: ChartViewer | null
): Promise<boolean> {
	const viewer = viewerOverride !== undefined ? viewerOverride : currentChartViewer();
	if (!viewer) return true;
	const index = await doctorSharingIndex();
	const author = findAuthorDoctor(index, ref);
	return canSeeDoctorModule(viewer, author, module);
}

export async function updateDoctorSharingSettings(doctorId: number, input: DoctorSharingSettings) {
	const clean = parseDoctorSharing(input);
	try {
		await client`
			UPDATE doctors
			SET sharing_settings = ${JSON.stringify(clean)}::jsonb
			WHERE id = ${doctorId}
		`;
		return { ok: true as const, settings: clean };
	} catch (error) {
		if (isMissingSharingSettingsColumn(error)) {
			return {
				error:
					'Chart visibility settings are not enabled in the database yet. Run the SQL migration to add doctors.sharing_settings.'
			};
		}
		throw error;
	}
}

function isMissingLocationPinColumn(error: unknown) {
	if (!error || typeof error !== 'object') return false;
	const rec = error as { code?: unknown; message?: unknown };
	const code = typeof rec.code === 'string' ? rec.code : '';
	const message = typeof rec.message === 'string' ? rec.message : '';
	return (
		(code === '42703' && /location_pin_url/i.test(message)) ||
		/column\s+[^\s]*location_pin_url[^\s]*\s+does not exist/i.test(message) ||
		/column\s+"?location_pin_url"?\s+of relation "doctors" does not exist/i.test(message)
	);
}

export async function updateDoctorProfile(
	doctorId: number,
	userId: number | null,
	input: {
		name: string;
		credentials: string;
		specialty: string;
		practice: string;
		location: string;
		locationPinUrl?: string;
		phone: string;
	}
) {
	const name = input.name.trim();
	const credentials = input.credentials.trim();
	const specialty = input.specialty.trim();
	const practice = input.practice.trim();
	const location = input.location.trim();
	const phone = input.phone.trim();
	const parsedPin = parseGoogleMapsPin(input.locationPinUrl ?? '');
	if (name.length < 2 || name.length > 80) return { error: 'Enter the name as it should appear on the profile.' };
	if (credentials.length < 2 || credentials.length > 40) return { error: 'Enter the credentials, such as MD, FACC.' };
	if (specialty.length < 2 || specialty.length > 80) return { error: 'Enter the specialty.' };
	if (practice.length < 2 || practice.length > 160) return { error: 'Enter the practice name.' };
	if (location.length < 2 || location.length > 160) return { error: 'Enter the practice location.' };
	if (parsedPin.error) return { error: parsedPin.error };
	if (phone && (phone.length > 40 || !/^[+0-9()\-.\s]+$/.test(phone))) {
		return { error: 'Enter a phone number using digits, spaces, and + ( ) - .' };
	}
	try {
		await client.begin(async (sql) => {
			await sql`
				UPDATE doctors
				SET name = ${name}, credentials = ${credentials}, specialty = ${specialty},
					practice = ${practice}, location = ${location}, location_pin_url = ${parsedPin.url},
					phone = ${phone || null}
				WHERE id = ${doctorId}
			`;
			if (userId) await sql`UPDATE users SET name = ${name} WHERE id = ${userId}`;
		});
	} catch (err) {
		if (!isMissingLocationPinColumn(err)) throw err;
		if (parsedPin.url) {
			return { error: 'Google Maps pin storage is not enabled in the database yet. Add doctors.location_pin_url first.' };
		}
		await client.begin(async (sql) => {
			await sql`
				UPDATE doctors
				SET name = ${name}, credentials = ${credentials}, specialty = ${specialty},
					practice = ${practice}, location = ${location}, phone = ${phone || null}
				WHERE id = ${doctorId}
			`;
			if (userId) await sql`UPDATE users SET name = ${name} WHERE id = ${userId}`;
		});
	}
	clinicianDirectoryCache = null;
	return { ok: true as const };
}

export async function accountEmail(userId: number | null) {
	if (!userId) return null;
	const [user] = await client<{ email: string }[]>`SELECT email FROM users WHERE id = ${userId}`;
	return user?.email ?? null;
}

const patientFields = new Set([
	'first_name',
	'last_name',
	'other_names',
	'dob',
	'sex',
	'blood_type',
	'nic',
	'passport',
	'phone',
	'email',
	'conditions',
	'allergies',
	'surgeries',
	'insurance_name',
	'insurance_group',
	'insurance_member'
]);

function listLines(value: string, limit: number) {
	const items = value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
	if (items.length > limit) return { error: `Keep this list to ${limit} lines.` };
	if (items.some((item) => item.length > 120)) return { error: 'Keep each line under 120 characters.' };
	return { items };
}

export async function updatePatientField(patientId: number, field: string, raw: string) {
	if (!patientFields.has(field)) return { error: 'Choose a detail to update.' };
	const [stored] = await client<PatientRow[]>`SELECT * FROM patients WHERE id = ${patientId}`;
	if (!stored) return { error: 'That chart could not be found.' };
	const patient = await presentChart(stored.id, stored);
	if (patient.shredded) return { error: 'This medical record was deleted.' };
	const value = raw.trim();
	const identity = /^[A-Za-z0-9][A-Za-z0-9\s-]{4,31}$/;

	try {
		if (field === 'first_name' || field === 'last_name') {
			if (value.length < 2 || value.length > 40) return { error: 'Enter a name using 2 to 40 characters.' };
			const first = field === 'first_name' ? value : patient.first_name;
			const last = field === 'last_name' ? value : patient.last_name;
			if (first === patient.first_name && last === patient.last_name) return { error: 'That is already on file.' };
			await client.begin(async (sql) => {
				if (field === 'first_name') await sql`UPDATE patients SET first_name = ${await sealText(patientId, 'first_name', value)} WHERE id = ${patientId}`;
				else await sql`UPDATE patients SET last_name = ${await sealText(patientId, 'last_name', value)} WHERE id = ${patientId}`;
				if (patient.user_id) await sql`UPDATE users SET name = 'Patient' WHERE id = ${patient.user_id} AND role = 'patient'`;
			});
			return { ok: true as const };
		}

		if (field === 'other_names') {
			if (value.length > 120) return { error: 'Keep other names to 120 characters.' };
			if ((value || null) === (patient.other_names ?? null)) return { error: 'That is already on file.' };
			await client`UPDATE patients SET other_names = ${await sealText(patientId, 'other_names', value || null)} WHERE id = ${patientId}`;
			return { ok: true as const };
		}

		if (field === 'dob') {
			if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))) return { error: 'Enter a valid date of birth.' };
			if (value < '1900-01-01' || value > liveDay()) return { error: 'Enter a date of birth on or before today.' };
			const current = patient.dob ? String(patient.dob).slice(0, 10) : '';
			if (value === current) return { error: 'That is already on file.' };
			await client`UPDATE patients SET dob = ${await sealText(patientId, 'dob', value)} WHERE id = ${patientId}`;
			return { ok: true as const };
		}

		if (field === 'sex') {
			if (value !== 'Female' && value !== 'Male') return { error: 'Choose Female or Male.' };
			if (value === patient.sex) return { error: 'That is already on file.' };
			await client`UPDATE patients SET sex = ${await sealText(patientId, 'sex', value)} WHERE id = ${patientId}`;
			return { ok: true as const };
		}

		if (field === 'blood_type') {
			if (value && !/^(A|B|AB|O)[+-]$/.test(value)) return { error: 'Enter a blood type such as A+ or O-.' };
			if ((value || null) === (patient.blood_type ?? null)) return { error: 'That is already on file.' };
			await client`UPDATE patients SET blood_type = ${await sealText(patientId, 'blood_type', value || null)} WHERE id = ${patientId}`;
			return { ok: true as const };
		}

		if (field === 'nic' || field === 'passport') {
			if (value && !identity.test(value)) return { error: 'Use 5 to 32 letters and numbers.' };
			const nextNic = field === 'nic' ? value : (patient.nic ?? '');
			const nextPassport = field === 'passport' ? value : (patient.passport ?? '');
			if (!nextNic && !nextPassport) return { error: 'Keep a NIC or a passport number on the chart.' };
			if ((value || null) === ((field === 'nic' ? patient.nic : patient.passport) ?? null)) {
				return { error: 'That is already on file.' };
			}
			if (field === 'nic') {
				await client`UPDATE patients SET nic = ${await sealText(patientId, 'nic', value || null)}, nic_bidx = ${identityIndex(value)} WHERE id = ${patientId}`;
			} else {
				await client`UPDATE patients SET passport = ${await sealText(patientId, 'passport', value || null)}, passport_bidx = ${identityIndex(value)} WHERE id = ${patientId}`;
			}
			return { ok: true as const };
		}

		if (field === 'phone') {
			if (value && (value.length > 40 || !/^[+0-9()\-.\s]+$/.test(value))) {
				return { error: 'Enter a phone number using digits, spaces, and + ( ) - .' };
			}
			if ((value || null) === (patient.phone ?? null)) return { error: 'That is already on file.' };
			await client`UPDATE patients SET phone = ${await sealText(patientId, 'phone', value || null)} WHERE id = ${patientId}`;
			return { ok: true as const };
		}

		if (field === 'email') {
			if (!patient.user_id) return { error: 'This chart has no sign-in email to change.' };
			if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) || value.length > 120) return { error: 'Enter a valid email address.' };
			const current = await accountEmail(patient.user_id);
			if (value.toLowerCase() === current?.toLowerCase()) return { error: 'That is already on file.' };
			const [taken] = await client<{ id: number }[]>`SELECT id FROM users WHERE lower(email) = lower(${value}) AND id <> ${patient.user_id}`;
			if (taken) return { error: 'Another account already uses that email.' };
			await client`UPDATE users SET email = ${value} WHERE id = ${patient.user_id}`;
			return { ok: true as const };
		}

		if (field === 'conditions' || field === 'allergies') {
			const parsed = listLines(value, 12);
			if ('error' in parsed) return parsed;
			const current = field === 'conditions' ? patient.conditions : patient.allergies;
			if (parsed.items.join('\n') === current.join('\n')) return { error: 'That is already on file.' };
			if (field === 'conditions') {
				await client`UPDATE patients SET conditions = ${JSON.stringify(await sealText(patientId, 'conditions', JSON.stringify(parsed.items)))}::jsonb WHERE id = ${patientId}`;
			} else {
				await client`UPDATE patients SET allergies = ${JSON.stringify(await sealText(patientId, 'allergies', JSON.stringify(parsed.items)))}::jsonb WHERE id = ${patientId}`;
			}
			return { ok: true as const };
		}

		if (field === 'surgeries') {
			const parsed = listLines(value, 12);
			if ('error' in parsed) return parsed;
			const surgeries: { year: string; name: string; eyes_only?: boolean }[] = [];
			const hidden = new Set(patient.surgeries.filter((item) => eyesOn(item.eyes_only)).map((item) => `${item.year}\n${item.name}`));
			for (const line of parsed.items) {
				const yearFirst = /^(\d{4})\s*[—–-]\s*(.+)$/.exec(line);
				const nameFirst = /^(.+?)\s*[—–-]\s*(\d{4})$/.exec(line);
				const year = yearFirst?.[1] ?? nameFirst?.[2];
				const name = (yearFirst?.[2] ?? nameFirst?.[1] ?? '').trim();
				if (!year || !name || name.length > 80) return { error: 'Write each procedure as 1998 — Appendectomy.' };
				surgeries.push(hidden.has(`${year}\n${name}`) ? { year, name, eyes_only: true } : { year, name });
			}
			const current = patient.surgeries.map((item) => `${item.year} — ${item.name}`).join('\n');
			const next = surgeries.map((item) => `${item.year} — ${item.name}`).join('\n');
			if (next === current) return { error: 'That is already on file.' };
			await client`UPDATE patients SET surgeries = ${JSON.stringify(await sealText(patientId, 'surgeries', JSON.stringify(surgeries)))}::jsonb WHERE id = ${patientId}`;
			return { ok: true as const };
		}

		if (field === 'insurance_name' || field === 'insurance_group' || field === 'insurance_member') {
			if (value.length > 120) return { error: 'Keep this under 120 characters.' };
			const current =
				field === 'insurance_name' ? patient.insurance_name : field === 'insurance_group' ? patient.insurance_group : patient.insurance_member;
			if ((value || null) === (current ?? null)) return { error: 'That is already on file.' };
			if (field === 'insurance_name') await client`UPDATE patients SET insurance_name = ${await sealText(patientId, 'insurance_name', value || null)} WHERE id = ${patientId}`;
			else if (field === 'insurance_group') await client`UPDATE patients SET insurance_group = ${await sealText(patientId, 'insurance_group', value || null)} WHERE id = ${patientId}`;
			else await client`UPDATE patients SET insurance_member = ${await sealText(patientId, 'insurance_member', value || null)} WHERE id = ${patientId}`;
			return { ok: true as const };
		}
	} catch (error) {
		const constraint = error && typeof error === 'object' && 'constraint_name' in error ? String(error.constraint_name) : '';
		if (error && typeof error === 'object' && 'code' in error && error.code === '23505') {
			return { error: constraint.includes('passport') ? 'A chart already uses that passport number.' : 'A chart already uses that NIC.' };
		}
		if (error instanceof ChartDeleted) return { error: 'This medical record was deleted.' };
		throw error;
	}

	return { error: 'Choose a detail to update.' };
}

export async function patientForUser(userId: number) {
	const [patient] = await client<PatientRow[]>`SELECT * FROM patients WHERE user_id = ${userId}`;
	return patient ? presentChart(patient.id, patient) : null;
}

export async function patientByPid(pid: string) {
	const [patient] = await client<PatientRow[]>`SELECT * FROM patients WHERE pid = ${pid}`;
	return patient ? presentChart(patient.id, patient) : null;
}

export async function lookupPatientByPid(doctorId: number, rawPid: string) {
	const cleaned = rawPid.trim().replace(/\s+/g, '-');
	if (!cleaned) return { error: 'Enter a patient ID (for example, PID-4089).' as const };
	const numericMatch = cleaned.match(/^(?:pid-?)?(\d+)$/i);
	const normalized = numericMatch ? `PID-${numericMatch[1]}` : cleaned;
	const [row] = await client<PatientRow[]>`
		SELECT * FROM patients
		WHERE lower(pid) = lower(${cleaned}) OR lower(pid) = lower(${normalized})
		LIMIT 1
	`;
	if (!row) return { error: 'No patient matches that PID.' as const };
	const opened = await presentChart(row.id, row);
	if (opened.shredded) return { error: 'No patient matches that PID.' as const };
	const access = await accessStatus(row.id, doctorId);
	return {
		patient: {
			pid: opened.pid,
			first_name: opened.first_name,
			last_name: opened.last_name,
			dob: opened.dob ? isoDate(opened.dob) : null,
			sex: opened.sex,
			access,
			has_portal: Boolean(row.user_id)
		}
	};
}

export async function portalPatient() {
	const [patient] = await client<PatientRow[]>`
		SELECT * FROM patients WHERE pid = 'PID-4089'
	`;
	return patient ? presentChart(patient.id, patient) : patient;
}

export async function actingPatient(user: { id: number; role: 'doctor' | 'patient' }) {
	if (user.role === 'doctor') return portalPatient();
	return patientForUser(user.id);
}

export async function portalPatientFor(locals: App.Locals) {
	if (!locals.user) return null;
	if (locals.user.role === 'doctor') return portalPatient();
	if (locals.circle) return patientByPid(locals.circle.pid);
	return patientForUser(locals.user.id);
}

export async function todayAppointments(doctorId: number) {
	const rows = await client`
		SELECT a.*, p.first_name, p.last_name, p.pid, p.dob, p.sex
		FROM appointments a
		JOIN patients p ON p.id = a.patient_id
		WHERE a.doctor_id = ${doctorId}
		  AND a.starts_at::date = ${CLINIC_DAY}
		  AND a.status NOT IN ('cancelled', 'declined')
		ORDER BY a.starts_at
	`;
	return presentEach(rows);
}

export async function patientAppointments(patientId: number) {
	let rows: Record<string, unknown>[];
	try {
		rows = await client`
			SELECT a.*, d.name AS doctor_name, d.credentials, d.specialty, d.location_pin_url,
				(a.starts_at::date = ${CLINIC_DAY}::date) AS on_clinic_day
			FROM appointments a
			JOIN doctors d ON d.id = a.doctor_id
			WHERE a.patient_id = ${patientId}
			  AND a.starts_at::date >= ${CLINIC_DAY}::date
			  AND a.status NOT IN ('cancelled', 'declined')
			ORDER BY a.starts_at
		`;
	} catch (err) {
		if (!isMissingLocationPinColumn(err)) throw err;
		rows = await client`
			SELECT a.*, d.name AS doctor_name, d.credentials, d.specialty, NULL::text AS location_pin_url,
				(a.starts_at::date = ${CLINIC_DAY}::date) AS on_clinic_day
			FROM appointments a
			JOIN doctors d ON d.id = a.doctor_id
			WHERE a.patient_id = ${patientId}
			  AND a.starts_at::date >= ${CLINIC_DAY}::date
			  AND a.status NOT IN ('cancelled', 'declined')
			ORDER BY a.starts_at
		`;
	}
	const onClinicDay = (row: { on_clinic_day?: unknown }) => row.on_clinic_day === true || row.on_clinic_day === 't';
	return {
		today: rows.filter((row) => onClinicDay(row)),
		upcoming: rows.filter((row) => !onClinicDay(row))
	};
}

export async function upcomingForDoctor(doctorId: number) {
	const rows = await client`
		SELECT a.*, p.first_name, p.last_name, p.pid
		FROM appointments a
		JOIN patients p ON p.id = a.patient_id
		WHERE a.doctor_id = ${doctorId}
		  AND a.starts_at::date > ${CLINIC_DAY}
		  AND a.status NOT IN ('cancelled', 'declined')
		ORDER BY a.starts_at
	`;
	return presentEach(rows);
}

type AvailabilityRow = WindowRow & { id: number; doctor_id: number };

export async function doctorSchedule(doctorId: number) {
	return client<AvailabilityRow[]>`
		SELECT * FROM availability
		WHERE doctor_id = ${doctorId}
		ORDER BY kind, weekday, start_time
	`;
}

export async function setDayAvailability(
	doctorId: number,
	input: { kind: string; weekday: number; ranges: { start: string; end: string }[] }
) {
	if (input.kind !== 'clinic' && input.kind !== 'home') {
		return { error: 'Choose clinic hours or at-home hours.' };
	}
	if (!Number.isInteger(input.weekday) || input.weekday < 0 || input.weekday > 6) {
		return { error: 'Choose a day.' };
	}
	const filled = input.ranges.filter((range) => range.start.trim() || range.end.trim());
	if (!filled.length) return { error: 'Add at least one time range.' };
	if (filled.length > 3) return { error: 'A day can have at most three time ranges.' };
	const parsed: { start: string; end: string }[] = [];
	for (const range of filled) {
		const start = parseClock(range.start);
		const end = parseClock(range.end);
		if (!start || !end) return { error: 'Enter a start and end for each range.' };
		if (start >= end) return { error: 'Each range needs an end time later than its start.' };
		parsed.push({ start, end });
	}
	parsed.sort((left, right) => left.start.localeCompare(right.start));
	for (let index = 1; index < parsed.length; index += 1) {
		if (parsed[index].start < parsed[index - 1].end) {
			return { error: 'Ranges on the same day cannot overlap.' };
		}
	}
	await client.begin(async (sql) => {
		await sql`
			DELETE FROM availability
			WHERE doctor_id = ${doctorId} AND kind = ${input.kind} AND weekday = ${input.weekday}
		`;
		for (const range of parsed) {
			await sql`
				INSERT INTO availability (doctor_id, kind, weekday, start_time, end_time)
				VALUES (${doctorId}, ${input.kind}, ${input.weekday}, ${range.start}, ${range.end})
			`;
		}
	});
	return { ok: true as const };
}

export async function removeAvailability(doctorId: number, id: number) {
	await client`DELETE FROM availability WHERE id = ${id} AND doctor_id = ${doctorId}`;
}

export async function bookingBoard() {
	type BookableDoctorRow = {
		id: number;
		name: string;
		credentials: string;
		specialty: string;
		gender: string;
		practice: string;
		location: string;
		location_pin_url: string | null;
		phone: string | null;
	};
	let doctors: BookableDoctorRow[];
	try {
		doctors = await client<BookableDoctorRow[]>`
			SELECT id, name, credentials, specialty, gender, practice, location, location_pin_url, phone
			FROM doctors d
			WHERE EXISTS (SELECT 1 FROM availability a WHERE a.doctor_id = d.id)
			ORDER BY name
		`;
	} catch (err) {
		if (!isMissingLocationPinColumn(err)) throw err;
		doctors = await client<BookableDoctorRow[]>`
			SELECT id, name, credentials, specialty, gender, practice, location, NULL::text AS location_pin_url, phone
			FROM doctors d
			WHERE EXISTS (SELECT 1 FROM availability a WHERE a.doctor_id = d.id)
			ORDER BY name
		`;
	}
	const hours = await client<AvailabilityRow[]>`
		SELECT * FROM availability ORDER BY doctor_id, weekday, start_time
	`;
	const horizon = addDays(CLINIC_DAY, 21);
	const taken = await client<{ doctor_id: number; starts_at: Date | string; duration_min: number }[]>`
		SELECT doctor_id, starts_at, duration_min
		FROM appointments
		WHERE starts_at::date >= ${CLINIC_DAY}
		  AND starts_at::date <= ${horizon}
		  AND status NOT IN ('cancelled', 'declined')
	`;
	return doctors.map((doctor) => {
		const windows = hours.filter((row) => row.doctor_id === doctor.id);
		const blocks = taken
			.filter((row) => row.doctor_id === doctor.id)
			.map((row) => ({ start: localStamp(row.starts_at), duration: Number(row.duration_min) }));
		return { ...doctor, hours: windows, slots: openSlots(windows, blocks) };
	});
}

export async function bookAppointment(
	patientId: number,
	input: { doctorId: number; kind: string; startsAt: string; reason: string }
) {
	if (input.kind !== 'clinic' && input.kind !== 'home') {
		return { error: 'Choose a clinic visit or an at-home visit.' };
	}
	if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(input.startsAt)) {
		return { error: 'Choose an open time.' };
	}
	const board = await bookingBoard();
	const doctor = board.find((row) => row.id === input.doctorId);
	if (!doctor) return { error: 'That clinician is not on the schedule.' };
	const slot = doctor.slots.find((item) => item.kind === input.kind && item.startsAt === input.startsAt);
	if (!slot) return { error: 'That time is no longer open. Choose another.' };
	const reason = input.reason.trim().slice(0, 240) || 'Requested from the patient portal';
	const title = input.kind === 'home' ? 'At-home visit' : 'Clinic consultation';
	const location = input.kind === 'home' ? "At the patient's home" : doctor.location;
	const [created] = await client<{ id: number }[]>`
		INSERT INTO appointments (
			patient_id, doctor_id, starts_at, duration_min, title, reason, status, location, last_visit_label
		) VALUES (
			${patientId}, ${doctor.id}, ${input.startsAt}, 30, ${title}, ${reason}, 'requested',
			${location}, 'Booked from the patient portal'
		)
		RETURNING id
	`;
	await grantAccess(patientId, doctor.id, 'appointment');
	const [[doctorAccount], [patientRow]] = await Promise.all([
		client<{ user_id: number | null }[]>`SELECT user_id FROM doctors WHERE id = ${doctor.id}`,
		client<{ first_name: string; last_name: string }[]>`SELECT first_name, last_name FROM patients WHERE id = ${patientId}`
	]);
	if (doctorAccount?.user_id && patientRow) {
		const open = await presentChart(patientId, patientRow);
		const when = `${formatLongDate(input.startsAt)} at ${formatTime(input.startsAt)}`;
		await notify(
			doctorAccount.user_id,
			'Appointment request',
			`${open.first_name} ${open.last_name} sent a ${input.kind === 'home' ? 'home visit' : 'clinic consultation'} request for ${when}.`,
			patientId,
			{ category: 'appointment_requested', url: '/doctor', tag: `appt-req-${created.id}` }
		);
	}
	return { ok: true as const };
}

export async function rescheduleSlots(doctorId: number) {
	const hours = await doctorSchedule(doctorId);
	const horizon = addDays(CLINIC_DAY, 21);
	const taken = await client<{ starts_at: Date | string; duration_min: number }[]>`
		SELECT starts_at, duration_min
		FROM appointments
		WHERE doctor_id = ${doctorId}
		  AND starts_at::date >= ${CLINIC_DAY}
		  AND starts_at::date <= ${horizon}
		  AND status NOT IN ('cancelled', 'declined')
	`;
	const blocks = taken.map((row) => ({ start: localStamp(row.starts_at), duration: Number(row.duration_min) }));
	return openSlots(hours, blocks);
}

export async function respondToAppointment(
	doctorId: number,
	id: number,
	action: 'accept' | 'decline' | 'reschedule',
	input: { note?: string; startsAt?: string }
) {
	const [row] = await client<
		{
			id: number;
			patient_id: number;
			starts_at: Date | string;
			location: string | null;
			status: string;
			user_id: number | null;
			doctor_name: string;
		}[]
	>`
		SELECT a.id, a.patient_id, a.starts_at, a.location, a.status, p.user_id, d.name AS doctor_name
		FROM appointments a
		JOIN patients p ON p.id = a.patient_id
		JOIN doctors d ON d.id = a.doctor_id
		WHERE a.id = ${id} AND a.doctor_id = ${doctorId}
	`;
	if (!row) return { error: 'That booking is not on your schedule.' };
	if (row.status === 'declined' || row.status === 'cancelled') return { error: 'This booking is already closed.' };
	const when = `${formatLongDate(row.starts_at)} at ${formatTime(row.starts_at)}`;
	if (action === 'accept') {
		await client`
			UPDATE appointments SET status = 'accepted', responded_at = ${nowLocal().stamp}
			WHERE id = ${id}
		`;
		await notify(
			row.user_id,
			'Appointment approved',
			`${row.doctor_name} approved your visit on ${when}.`,
			row.patient_id,
			{ category: 'appointment_approved', url: '/patient/tasks#visits', tag: `appt-${id}` }
		);
		return { ok: true as const, status: 'accepted' as const };
	}
	if (action === 'decline') {
		const note = (input.note ?? '').trim().slice(0, 240);
		const wasRequested = row.status === 'requested';
		const nextStatus = wasRequested ? 'declined' : 'cancelled';
		await client`
			UPDATE appointments
			SET status = ${nextStatus}, response_note = ${note || null}, responded_at = ${nowLocal().stamp}
			WHERE id = ${id}
		`;
		await notify(
			row.user_id,
			wasRequested ? 'Appointment declined' : 'Appointment cancelled',
			`${row.doctor_name} ${wasRequested ? 'declined' : 'cancelled'} your visit on ${when}.${note ? ` ${note}` : ''}`,
			row.patient_id,
			{ category: 'appointment_cancelled', url: '/patient/tasks#visits', tag: `appt-${id}` }
		);
		return { ok: true as const, status: nextStatus };
	}
	const startsAt = input.startsAt ?? '';
	if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(startsAt)) return { error: 'Choose a new time.' };
	if (localStamp(row.starts_at).slice(0, 19) === startsAt) return { error: 'Choose a different time.' };
	const kind = String(row.location ?? '').startsWith('At the patient') ? 'home' : 'clinic';
	const slots = await rescheduleSlots(doctorId);
	if (!slots.some((slot) => slot.kind === kind && slot.startsAt === startsAt)) {
		return { error: 'That time is not open.' };
	}
	await client`
		UPDATE appointments
		SET starts_at = ${startsAt}, status = 'rescheduled', responded_at = ${nowLocal().stamp}
		WHERE id = ${id}
	`;
	const next = `${formatLongDate(startsAt)} at ${formatTime(startsAt)}`;
	await notify(
		row.user_id,
		'Appointment rescheduled',
		`${row.doctor_name} moved your visit from ${when} to ${next}.`,
		row.patient_id,
		{ category: 'appointment_approved', url: '/patient/tasks#visits', tag: `appt-${id}` }
	);
	return { ok: true as const, status: 'rescheduled' as const };
}

export async function cancelOwnAppointment(patientId: number, id: number, noteInput = '') {
	const [row] = await client<
		{
			id: number;
			starts_at: Date | string;
			status: string;
			doctor_user_id: number | null;
			first_name: string;
			last_name: string;
		}[]
	>`
		SELECT a.id, a.starts_at, a.status, d.user_id AS doctor_user_id,
			p.first_name, p.last_name
		FROM appointments a
		JOIN doctors d ON d.id = a.doctor_id
		JOIN patients p ON p.id = a.patient_id
		WHERE a.id = ${id} AND a.patient_id = ${patientId}
	`;
	if (!row) return { error: 'That visit is not on your list.' };
	if (row.status === 'cancelled' || row.status === 'declined') {
		return { error: 'This visit is already closed.' };
	}
	const note = noteInput.trim().slice(0, 240);
	await client`
		UPDATE appointments
		SET status = 'cancelled', response_note = ${note || null}, responded_at = ${nowLocal().stamp}
		WHERE id = ${id}
	`;
	const open = await presentChart(patientId, row);
	const when = `${formatLongDate(row.starts_at)} at ${formatTime(row.starts_at)}`;
	await notify(
		row.doctor_user_id,
		'Appointment cancelled',
		`${open.first_name} ${open.last_name} cancelled their visit on ${when}.${note ? ` ${note}` : ''}`,
		patientId,
		{ category: 'appointment_cancelled', url: '/doctor', tag: `appt-${id}` }
	);
	return { ok: true as const };
}

export async function rescheduleOwnAppointment(patientId: number, id: number, startsAt: string) {
	const [row] = await client<
		{
			id: number;
			starts_at: Date | string;
			location: string | null;
			status: string;
			doctor_id: number;
			doctor_user_id: number | null;
			first_name: string;
			last_name: string;
		}[]
	>`
		SELECT a.id, a.starts_at, a.location, a.status, a.doctor_id, d.user_id AS doctor_user_id,
			p.first_name, p.last_name
		FROM appointments a
		JOIN doctors d ON d.id = a.doctor_id
		JOIN patients p ON p.id = a.patient_id
		WHERE a.id = ${id} AND a.patient_id = ${patientId}
	`;
	if (!row) return { error: 'That visit is not on your list.' };
	if (row.status !== 'accepted' && row.status !== 'confirmed' && row.status !== 'rescheduled') {
		return { error: 'Only an approved or rescheduled visit can be moved from tasks.' };
	}
	if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(startsAt)) return { error: 'Choose a new time.' };
	if (localStamp(row.starts_at).slice(0, 19) === startsAt) return { error: 'Choose a different time.' };
	const kind = String(row.location ?? '').startsWith('At the patient') ? 'home' : 'clinic';
	const slots = await rescheduleSlots(row.doctor_id);
	if (!slots.some((slot) => slot.kind === kind && slot.startsAt === startsAt)) {
		return { error: 'That time is not open.' };
	}
	await client`
		UPDATE appointments
		SET starts_at = ${startsAt}, status = 'rescheduled', responded_at = ${nowLocal().stamp}
		WHERE id = ${id}
	`;
	const open = await presentChart(patientId, row);
	const when = `${formatLongDate(row.starts_at)} at ${formatTime(row.starts_at)}`;
	const next = `${formatLongDate(startsAt)} at ${formatTime(startsAt)}`;
	const approved = row.status === 'accepted' || row.status === 'confirmed';
	await notify(
		row.doctor_user_id,
		'Appointment rescheduled',
		`${open.first_name} ${open.last_name} moved ${approved ? 'an approved visit' : 'a visit'} from ${when} to ${next}.`,
		patientId,
		{ category: 'appointment_cancelled', url: '/doctor', tag: `appt-${id}` }
	);
	return { ok: true as const };
}

export async function taskVisits(patientId: number) {
	type UpcomingVisitRow = {
		id: number;
		starts_at: Date | string;
		duration_min: number;
		title: string;
		reason: string | null;
		status: string;
		location: string | null;
		response_note: string | null;
		doctor_id: number;
		doctor_name: string;
		credentials: string | null;
		location_pin_url: string | null;
	};
	let rows: UpcomingVisitRow[];
	try {
		rows = await client<UpcomingVisitRow[]>`
			SELECT a.id, a.starts_at, a.duration_min, a.title, a.reason, a.status, a.location, a.response_note,
				a.doctor_id, d.name AS doctor_name, d.credentials, d.location_pin_url
			FROM appointments a
			JOIN doctors d ON d.id = a.doctor_id
			WHERE a.patient_id = ${patientId}
			  AND a.starts_at::date >= ${CLINIC_DAY}::date
			  AND a.status NOT IN ('cancelled', 'declined')
			ORDER BY a.starts_at
		`;
	} catch (err) {
		if (!isMissingLocationPinColumn(err)) throw err;
		rows = await client<UpcomingVisitRow[]>`
			SELECT a.id, a.starts_at, a.duration_min, a.title, a.reason, a.status, a.location, a.response_note,
				a.doctor_id, d.name AS doctor_name, d.credentials, NULL::text AS location_pin_url
			FROM appointments a
			JOIN doctors d ON d.id = a.doctor_id
			WHERE a.patient_id = ${patientId}
			  AND a.starts_at::date >= ${CLINIC_DAY}::date
			  AND a.status NOT IN ('cancelled', 'declined')
			ORDER BY a.starts_at
		`;
	}
	const movable = new Set(['accepted', 'confirmed', 'rescheduled']);
	const doctorIds = [...new Set(rows.filter((row) => movable.has(row.status)).map((row) => row.doctor_id))];
	const slots = new Map<number, Awaited<ReturnType<typeof rescheduleSlots>>>();
	await Promise.all(doctorIds.map(async (doctorId) => slots.set(doctorId, await rescheduleSlots(doctorId))));
	return rows.map((row) => ({
		...row,
		slots: movable.has(row.status) ? (slots.get(row.doctor_id) ?? []) : []
	}));
}

function identityKey(value: string | null | undefined) {
	return (value ?? '').trim().toLowerCase();
}

function asList<T>(value: unknown): T[] {
	if (Array.isArray(value)) return value;
	if (typeof value === 'string') {
		try {
			const parsed = JSON.parse(value);
			return Array.isArray(parsed) ? parsed : [];
		} catch {
			return [];
		}
	}
	return [];
}

function mergeTextLists(left: unknown, right: unknown) {
	const seen = new Set<string>();
	const items: string[] = [];
	for (const item of [...asList<string>(left), ...asList<string>(right)]) {
		const text = String(item).trim();
		const key = text.toLowerCase();
		if (!text || seen.has(key)) continue;
		seen.add(key);
		items.push(text);
	}
	return items;
}

function mergeSurgeries(left: unknown, right: unknown) {
	const seen = new Set<string>();
	const items: { year: string; name: string }[] = [];
	for (const item of [...asList<{ year?: string; name?: string }>(left), ...asList<{ year?: string; name?: string }>(right)]) {
		const year = String(item?.year ?? '').trim();
		const name = String(item?.name ?? '').trim();
		const key = `${year}|${name}`.toLowerCase();
		if (!name || seen.has(key)) continue;
		seen.add(key);
		items.push({ year, name });
	}
	return items;
}

type IdentityChart = {
	id: number;
	pid: string;
	user_id: number | null;
	nic: string | null;
	passport: string | null;
};

async function chartsForIdentity(nic: string, passport: string) {
	const nicKey = nic.trim();
	const passportKey = passport.trim();
	if (!nicKey && !passportKey) return [] as IdentityChart[];
	const nicIdx = identityIndex(nicKey);
	const passportIdx = identityIndex(passportKey);
	return client<IdentityChart[]>`
		SELECT id, pid, user_id, nic_bidx AS nic, passport_bidx AS passport
		FROM patients
		WHERE (${nicIdx}::text IS NOT NULL AND nic_bidx = ${nicIdx})
		   OR (${passportIdx}::text IS NOT NULL AND passport_bidx = ${passportIdx})
	`;
}

function accountConflict(rows: IdentityChart[], nic: string, passport: string) {
	const taken = rows.find((row) => row.user_id);
	if (!taken) return null;
	if (identityIndex(nic) && taken.nic === identityIndex(nic)) {
		return 'A patient with that NIC already has an account. Search for them and ask for access.';
	}
	if (identityIndex(passport) && taken.passport === identityIndex(passport)) {
		return 'A patient with that passport number already has an account. Search for them and ask for access.';
	}
	return 'That NIC or passport already belongs to an account. Search for the patient and ask for access.';
}

function registrationConflict(rows: IdentityChart[], nic: string, passport: string) {
	const taken = rows.find((row) => row.user_id);
	if (!taken) return null;
	if (identityIndex(nic) && taken.nic === identityIndex(nic)) {
		return 'An account already uses that NIC. Sign in instead.';
	}
	if (identityIndex(passport) && taken.passport === identityIndex(passport)) {
		return 'An account already uses that passport number. Sign in instead.';
	}
	return 'An account already uses that NIC or passport. Sign in instead.';
}

async function patientById(id: number) {
	const [patient] = await client<PatientRow[]>`SELECT * FROM patients WHERE id = ${id}`;
	return patient ? presentChart(patient.id, patient) : null;
}

async function mergeUnsignedChart(sql: ClinicSql, keepId: number, dropId: number, dropped: number[]) {
	if (keepId === dropId) return;
	const [keepRow] = await sql<PatientRow[]>`SELECT * FROM patients WHERE id = ${keepId}`;
	const [dropRow] = await sql<PatientRow[]>`SELECT * FROM patients WHERE id = ${dropId}`;
	if (!keepRow || !dropRow || dropRow.user_id) return;
	await rebindChart(sql, dropId, keepId);
	const keep = await presentChart(keepId, keepRow);
	const drop = await presentChart(dropId, dropRow);
	await sql`UPDATE appointments SET patient_id = ${keepId} WHERE patient_id = ${dropId}`;
	await sql`UPDATE encounters SET patient_id = ${keepId} WHERE patient_id = ${dropId}`;
	await sql`UPDATE vitals SET patient_id = ${keepId} WHERE patient_id = ${dropId}`;
	await sql`UPDATE prescriptions SET patient_id = ${keepId} WHERE patient_id = ${dropId}`;
	await sql`UPDATE prescription_item_notes SET patient_id = ${keepId} WHERE patient_id = ${dropId}`;
	await sql`UPDATE dose_logs SET patient_id = ${keepId} WHERE patient_id = ${dropId}`;
	await sql`UPDATE labs SET patient_id = ${keepId} WHERE patient_id = ${dropId}`;
	await sql`UPDATE imaging_studies SET patient_id = ${keepId} WHERE patient_id = ${dropId}`;
	await sql`UPDATE care_orders SET patient_id = ${keepId} WHERE patient_id = ${dropId}`;
	await sql`UPDATE invoices SET patient_id = ${keepId} WHERE patient_id = ${dropId}`;
	await sql`UPDATE consultations SET patient_id = ${keepId} WHERE patient_id = ${dropId}`;
	await sql`UPDATE patient_tasks SET patient_id = ${keepId} WHERE patient_id = ${dropId}`;
	await sql`UPDATE vaccinations SET patient_id = ${keepId} WHERE patient_id = ${dropId}`;
	await sql`UPDATE refill_requests SET patient_id = ${keepId} WHERE patient_id = ${dropId}`;
	await sql`UPDATE referrals SET patient_id = ${keepId} WHERE patient_id = ${dropId}`;
	await sql`UPDATE access_codes SET patient_id = ${keepId} WHERE patient_id = ${dropId}`;
	await sql`UPDATE self_reports SET patient_id = ${keepId} WHERE patient_id = ${dropId}`;
	await sql`UPDATE medical_certificates SET patient_id = ${keepId} WHERE patient_id = ${dropId}`;
	await sql`UPDATE signup_invites SET patient_id = ${keepId} WHERE patient_id = ${dropId}`;
	await sql`
		INSERT INTO patient_access (patient_id, doctor_id, status, source, created_at)
		SELECT ${keepId}, doctor_id, status, source, created_at
		FROM patient_access
		WHERE patient_id = ${dropId}
		ON CONFLICT (patient_id, doctor_id) DO UPDATE
		SET status = CASE
			WHEN patient_access.status = 'granted' OR EXCLUDED.status = 'granted' THEN 'granted'
			WHEN patient_access.status = 'pending' OR EXCLUDED.status = 'pending' THEN 'pending'
			ELSE patient_access.status
		END
	`;
	await sql`DELETE FROM patient_access WHERE patient_id = ${dropId}`;
	await sql`
		UPDATE patients
		SET nic = NULL, nic_bidx = NULL, passport = NULL, passport_bidx = NULL, record_token = NULL, invite_token = NULL
		WHERE id = ${dropId}
	`;
	const nic = keep.nic || drop.nic;
	const passport = keep.passport || drop.passport;
	const phone = keep.phone || drop.phone;
	const dob = keep.dob || drop.dob;
	const blood = keep.blood_type || drop.blood_type;
	await sql`
		UPDATE patients
		SET nic = ${await sealText(keepId, 'nic', nic)},
			nic_bidx = ${identityIndex(nic)},
			passport = ${await sealText(keepId, 'passport', passport)},
			passport_bidx = ${identityIndex(passport)},
			phone = ${await sealText(keepId, 'phone', phone)},
			dob = ${await sealText(keepId, 'dob', dob ? String(dob).slice(0, 10) : null)},
			blood_type = ${await sealText(keepId, 'blood_type', blood)},
			record_token = ${keep.record_token || drop.record_token},
			allergies = ${JSON.stringify(await sealText(keepId, 'allergies', JSON.stringify(mergeTextLists(keep.allergies, drop.allergies))))}::jsonb,
			conditions = ${JSON.stringify(await sealText(keepId, 'conditions', JSON.stringify(mergeTextLists(keep.conditions, drop.conditions))))}::jsonb,
			surgeries = ${JSON.stringify(await sealText(keepId, 'surgeries', JSON.stringify(mergeSurgeries(keep.surgeries, drop.surgeries))))}::jsonb
		WHERE id = ${keepId}
	`;
	await sql`DELETE FROM patients WHERE id = ${dropId}`;
	dropped.push(dropId);
}

export async function ensureSignupInvite(patientId: number) {
	const [row] = await client<{ invite_token: string | null; user_id: number | null }[]>`
		SELECT invite_token, user_id FROM patients WHERE id = ${patientId}
	`;
	if (!row || row.user_id) return null;
	if (row.invite_token) {
		await client`
			INSERT INTO signup_invites (token, patient_id, created_at)
			VALUES (${row.invite_token}, ${patientId}, ${nowLocal().stamp})
			ON CONFLICT (token) DO NOTHING
		`;
		return row.invite_token;
	}
	const token = randomBytes(24).toString('hex');
	const [saved] = await client<{ invite_token: string }[]>`
		UPDATE patients
		SET invite_token = ${token}
		WHERE id = ${patientId} AND user_id IS NULL AND invite_token IS NULL
		RETURNING invite_token
	`;
	const [again] = saved?.invite_token
		? [saved]
		: await client<{ invite_token: string | null }[]>`
			SELECT invite_token FROM patients WHERE id = ${patientId}
		`;
	if (!again?.invite_token) return null;
	await client`
		INSERT INTO signup_invites (token, patient_id, created_at)
		VALUES (${again.invite_token}, ${patientId}, ${nowLocal().stamp})
		ON CONFLICT (token) DO NOTHING
	`;
	return again.invite_token;
}

export async function createWalkInPatient(
	doctorId: number,
	input: {
		firstName: string;
		lastName: string;
		otherNames: string;
		dob: string;
		sex: string;
		phone: string;
		nic: string;
		passport: string;
	}
) {
	const nic = input.nic.trim();
	const passport = input.passport.trim();
	if (!nic && !passport) return { error: 'Enter a NIC or a passport number.' as const };
	const matches = await chartsForIdentity(nic, passport);
	const blocked = accountConflict(matches, nic, passport);
	if (blocked) return { error: blocked as string };
	const unsigned = matches.filter((row) => !row.user_id);
	if (unsigned.length) {
		const ids = unsigned.map((row) => row.id);
		const [primary] = await client<{ id: number }[]>`
			SELECT p.id
			FROM patients p
			WHERE p.id = ANY(${ids})
			ORDER BY (SELECT COUNT(*) FROM consultations c WHERE c.patient_id = p.id) DESC, p.id
			LIMIT 1
		`;
		if (!primary) return { error: 'That chart could not be opened.' as const };
		const dropped: number[] = [];
		await client.begin(async (sql) => {
			for (const row of unsigned) {
				if (row.id !== primary.id) await mergeUnsignedChart(sql, primary.id, row.id, dropped);
			}
			const [current] = await sql<PatientRow[]>`SELECT * FROM patients WHERE id = ${primary.id}`;
			const open = current ? await presentChart(primary.id, current) : null;
			const nextNic = open?.nic || nic;
			const nextPassport = open?.passport || passport;
			const nextPhone = open?.phone || input.phone;
			const nextDob = open?.dob || input.dob;
			const nextOtherNames = open?.other_names || input.otherNames;
			await sql`
				UPDATE patients
				SET nic = ${await sealText(primary.id, 'nic', nextNic || null)},
					nic_bidx = ${identityIndex(nextNic)},
					passport = ${await sealText(primary.id, 'passport', nextPassport || null)},
					passport_bidx = ${identityIndex(nextPassport)},
					phone = ${await sealText(primary.id, 'phone', nextPhone || null)},
					dob = ${await sealText(primary.id, 'dob', nextDob ? String(nextDob).slice(0, 10) : null)},
					other_names = ${await sealText(primary.id, 'other_names', nextOtherNames || null)}
				WHERE id = ${primary.id}
			`;
		});
		for (const id of dropped) await discardDek(id);
		await grantAccess(primary.id, doctorId, 'registered');
		await ensureSignupInvite(primary.id);
		const patient = await patientById(primary.id);
		if (!patient) return { error: 'That chart could not be opened.' as const };
		return { patient, continued: true as const };
	}
	const recordToken = randomBytes(24).toString('hex');
	const inviteToken = randomBytes(24).toString('hex');
	const created = await client.begin(async (sql) => {
		const [row] = await sql<{ id: number }[]>`
			INSERT INTO patients (
				primary_doctor_id, pid, record_token, first_name, last_name, other_names, dob, sex, phone, nic, passport, concierge_note, invite_token
			)
			VALUES (
				${doctorId},
				(
					SELECT 'PID-' || (COALESCE(MAX(CAST(SUBSTRING(pid FROM 5) AS int)), 1000) + 1)
					FROM patients
					WHERE pid ~ '^PID-[0-9]+$'
				),
				${recordToken},
				${input.firstName},
				${input.lastName},
				${input.otherNames || null},
				${input.dob || null},
				${input.sex},
				${input.phone || null},
				${nic || null},
				${passport || null},
				'Added during a consultation. No portal account.',
				${inviteToken}
			)
			RETURNING id
		`;
		await sql`
			UPDATE patients
			SET first_name = ${await sealText(row.id, 'first_name', input.firstName)},
				last_name = ${await sealText(row.id, 'last_name', input.lastName)},
				other_names = ${await sealText(row.id, 'other_names', input.otherNames || null)},
				dob = ${await sealText(row.id, 'dob', input.dob || null)},
				sex = ${await sealText(row.id, 'sex', input.sex)},
				phone = ${await sealText(row.id, 'phone', input.phone || null)},
				nic = ${await sealText(row.id, 'nic', nic || null)},
				nic_bidx = ${identityIndex(nic)},
				passport = ${await sealText(row.id, 'passport', passport || null)},
				passport_bidx = ${identityIndex(passport)},
				concierge_note = ${await sealText(row.id, 'concierge_note', 'Added during a consultation. No portal account.')},
				allergies = ${JSON.stringify(await sealText(row.id, 'allergies', '[]'))}::jsonb,
				conditions = ${JSON.stringify(await sealText(row.id, 'conditions', '[]'))}::jsonb,
				surgeries = ${JSON.stringify(await sealText(row.id, 'surgeries', '[]'))}::jsonb
			WHERE id = ${row.id}
		`;
		return row.id;
	});
	const patient = await patientById(created);
	if (!patient) return { error: 'That chart could not be opened.' as const };
	await grantAccess(patient.id, doctorId, 'registered');
	await client`
		INSERT INTO signup_invites (token, patient_id, created_at)
		VALUES (${inviteToken}, ${patient.id}, ${nowLocal().stamp})
		ON CONFLICT (token) DO NOTHING
	`;
	return { patient, continued: false as const };
}

export async function registerPatient(input: {
	email: string;
	passwordHash: string;
	firstName: string;
	lastName: string;
	otherNames: string;
	sex: string;
	dob: string;
	phone: string;
	nic: string;
	passport: string;
}) {
	const nic = input.nic.trim();
	const passport = input.passport.trim();
	const identity = /^[A-Za-z0-9][A-Za-z0-9\s-]{4,31}$/;
	if (!nic && !passport) return { error: 'Enter a NIC or a passport number.' as const };
	if (nic && !identity.test(nic)) return { error: 'Enter a NIC using letters and numbers.' as const };
	if (passport && !identity.test(passport)) return { error: 'Enter a passport number using letters and numbers.' as const };
	const matches = await chartsForIdentity(nic, passport);
	const blocked = registrationConflict(matches, nic, passport);
	if (blocked) return { error: blocked };
	const unsigned = matches.filter((row) => !row.user_id);
	if (unsigned.length) {
		let primaryId = unsigned[0].id;
		if (unsigned.length > 1) {
			const ids = unsigned.map((row) => row.id);
			const [primary] = await client<{ id: number }[]>`
				SELECT p.id
				FROM patients p
				WHERE p.id = ANY(${ids})
				ORDER BY (SELECT COUNT(*) FROM consultations c WHERE c.patient_id = p.id) DESC, p.id
				LIMIT 1
			`;
			if (!primary) return { error: 'That chart could not be opened.' as const };
			primaryId = primary.id;
		}
		const dropped: number[] = [];
		try {
			const userId = await client.begin(async (sql) => {
				const [user] = await sql<{ id: number }[]>`
					INSERT INTO users (email, password_hash, role, name)
					VALUES (${input.email}, ${input.passwordHash}, 'patient', 'Patient')
					RETURNING id
				`;
				for (const row of unsigned) {
					if (row.id !== primaryId) await mergeUnsignedChart(sql, primaryId, row.id, dropped);
				}
				const [current] = await sql<PatientRow[]>`SELECT * FROM patients WHERE id = ${primaryId}`;
				const open = current ? await presentChart(primaryId, current) : null;
				const nextNic = nic || open?.nic || '';
				const nextPassport = passport || open?.passport || '';
				const [claimed] = await sql<{ id: number }[]>`
					UPDATE patients
					SET user_id = ${user.id},
						invite_token = NULL,
						first_name = ${await sealText(primaryId, 'first_name', input.firstName)},
						last_name = ${await sealText(primaryId, 'last_name', input.lastName)},
						other_names = ${await sealText(primaryId, 'other_names', input.otherNames || null)},
						dob = ${await sealText(primaryId, 'dob', input.dob || null)},
						sex = ${await sealText(primaryId, 'sex', input.sex)},
						phone = ${await sealText(primaryId, 'phone', input.phone || null)},
						nic = ${await sealText(primaryId, 'nic', nextNic || null)},
						nic_bidx = ${identityIndex(nextNic)},
						passport = ${await sealText(primaryId, 'passport', nextPassport || null)},
						passport_bidx = ${identityIndex(nextPassport)},
						concierge_note = ${await sealText(primaryId, 'concierge_note', 'Registered from the patient portal.')}
					WHERE id = ${primaryId} AND user_id IS NULL
					RETURNING id
				`;
				if (!claimed) throw new Error('signup-used');
				await sql`DELETE FROM signup_invites WHERE patient_id = ${primaryId}`;
				return user.id as number;
			});
			for (const id of dropped) await discardDek(id);
			return { userId, joined: true as const };
		} catch (error) {
			if (error instanceof Error && error.message === 'signup-used') {
				return { error: 'An account already uses that NIC or passport. Sign in instead.' as const };
			}
			const message = duplicateIdentity(error);
			if (message) return { error: message };
			throw error;
		}
	}
	const recordToken = randomBytes(24).toString('hex');
	try {
		return await client.begin(async (sql) => {
			const [user] = await sql<{ id: number }[]>`
				INSERT INTO users (email, password_hash, role, name)
				VALUES (${input.email}, ${input.passwordHash}, 'patient', 'Patient')
				RETURNING id
			`;
			const [patient] = await sql<{ id: number }[]>`
				INSERT INTO patients (
					user_id, pid, record_token, first_name, last_name, other_names, dob, sex, phone, nic, passport, concierge_note
				)
				VALUES (
					${user.id},
					(
						SELECT 'PID-' || (COALESCE(MAX(CAST(SUBSTRING(pid FROM 5) AS int)), 1000) + 1)
						FROM patients
						WHERE pid ~ '^PID-[0-9]+$'
					),
					${recordToken},
					${input.firstName},
					${input.lastName},
					${input.otherNames || null},
					${input.dob || null},
					${input.sex},
					${input.phone || null},
					${nic || null},
					${passport || null},
					'Registered from the patient portal.'
				)
				RETURNING id
			`;
			await sql`
				UPDATE patients
				SET first_name = ${await sealText(patient.id, 'first_name', input.firstName)},
					last_name = ${await sealText(patient.id, 'last_name', input.lastName)},
					other_names = ${await sealText(patient.id, 'other_names', input.otherNames || null)},
					dob = ${await sealText(patient.id, 'dob', input.dob || null)},
					sex = ${await sealText(patient.id, 'sex', input.sex)},
					phone = ${await sealText(patient.id, 'phone', input.phone || null)},
					nic = ${await sealText(patient.id, 'nic', nic || null)},
					nic_bidx = ${identityIndex(nic)},
					passport = ${await sealText(patient.id, 'passport', passport || null)},
					passport_bidx = ${identityIndex(passport)},
					concierge_note = ${await sealText(patient.id, 'concierge_note', 'Registered from the patient portal.')},
					allergies = ${JSON.stringify(await sealText(patient.id, 'allergies', '[]'))}::jsonb,
					conditions = ${JSON.stringify(await sealText(patient.id, 'conditions', '[]'))}::jsonb,
					surgeries = ${JSON.stringify(await sealText(patient.id, 'surgeries', '[]'))}::jsonb
				WHERE id = ${patient.id}
			`;
			return { userId: user.id as number, joined: false as const };
		});
	} catch (error) {
		const message = duplicateIdentity(error);
		if (message) return { error: message };
		throw error;
	}
}

function duplicateIdentity(error: unknown) {
	if (!error || typeof error !== 'object' || !('code' in error) || error.code !== '23505') return null;
	const constraint = 'constraint_name' in error ? String(error.constraint_name) : '';
	if (constraint.includes('email') || constraint.includes('users')) return 'An account already uses that email.';
	if (constraint.includes('passport')) return 'A chart already uses that passport number.';
	if (constraint.includes('nic')) return 'A chart already uses that NIC.';
	return 'That detail is already on another chart.';
}

export async function signupPreview(token: string) {
	if (!/^[a-f0-9]{32,64}$/.test(token)) return null;
	const [chart] = await client<PatientRow[]>`
		SELECT p.*
		FROM signup_invites s
		JOIN patients p ON p.id = s.patient_id
		WHERE s.token = ${token} AND p.user_id IS NULL
	`;
	if (!chart) return null;
	const open = await presentChart(chart.id, chart);
	const nic = open.nic ?? '';
	const passport = open.passport ?? '';
	const nicIdx = identityIndex(nic);
	const passportIdx = identityIndex(passport);
	const [count] = await client<{ count: number }[]>`
		SELECT COUNT(*)::int AS count
		FROM encounters e
		JOIN patients p ON p.id = e.patient_id
		WHERE p.id = ${chart.id}
		   OR (
			p.user_id IS NULL
			AND (
				(${nicIdx}::text IS NOT NULL AND p.nic_bidx = ${nicIdx})
				OR (${passportIdx}::text IS NOT NULL AND p.passport_bidx = ${passportIdx})
			)
		   )
	`;
	return {
		firstName: open.first_name,
		lastName: chart.last_name,
		dob: open.dob,
		sex: open.sex,
		phone: open.phone ?? '',
		nic,
		passport,
		consultations: count?.count ?? 0
	};
}

export async function claimSignupInvite(
	token: string,
	input: { email: string; passwordHash: string; nic: string; passport: string; phone: string }
) {
	if (!/^[a-f0-9]{32,64}$/.test(token)) return { error: 'This signup link is not valid.' as const };
	const [chart] = await client<PatientRow[]>`
		SELECT p.*
		FROM signup_invites s
		JOIN patients p ON p.id = s.patient_id
		WHERE s.token = ${token}
	`;
	if (!chart || chart.user_id) return { error: 'This signup link has already been used. Sign in instead.' as const };
	const openChart = await presentChart(chart.id, chart);
	if (openChart.shredded) return { error: 'This medical record was deleted.' as const };
	const nic = input.nic.trim();
	const passport = input.passport.trim();
	const identity = /^[A-Za-z0-9][A-Za-z0-9\s-]{4,31}$/;
	if (openChart.nic && identityKey(nic) !== identityKey(openChart.nic)) {
		return { error: 'Enter the NIC recorded at the clinic.' as const };
	}
	if (openChart.passport && identityKey(passport) !== identityKey(openChart.passport)) {
		return { error: 'Enter the passport number recorded at the clinic.' as const };
	}
	if (nic && !openChart.nic && !identity.test(nic)) return { error: 'Enter a NIC using letters and numbers.' as const };
	if (passport && !openChart.passport && !identity.test(passport)) {
		return { error: 'Enter a passport number using letters and numbers.' as const };
	}
	const nextNic = openChart.nic || nic;
	const nextPassport = openChart.passport || passport;
	const matches = await chartsForIdentity(nextNic, nextPassport);
	const blocked = accountConflict(matches, nextNic, nextPassport);
	if (blocked) return { error: blocked };
	const phone = input.phone.trim();
	if (phone && (phone.length > 40 || !/^[+0-9()\-.\s]+$/.test(phone))) {
		return { error: 'Enter a phone number using digits, spaces, and + ( ) - .' as const };
	}
	try {
		const dropped: number[] = [];
		const userId = await client.begin(async (sql) => {
			const [user] = await sql<{ id: number }[]>`
				INSERT INTO users (email, password_hash, role, name)
				VALUES (${input.email}, ${input.passwordHash}, 'patient', 'Patient')
				RETURNING id
			`;
			for (const row of matches) {
				if (!row.user_id && row.id !== chart.id) await mergeUnsignedChart(sql, chart.id, row.id, dropped);
			}
			const sealedPhone = phone ? await sealText(chart.id, 'phone', phone) : null;
			const [claimed] = await sql<{ id: number }[]>`
				UPDATE patients
				SET user_id = ${user.id},
					invite_token = NULL,
					nic = ${await sealText(chart.id, 'nic', nextNic || null)},
					nic_bidx = ${identityIndex(nextNic)},
					passport = ${await sealText(chart.id, 'passport', nextPassport || null)},
					passport_bidx = ${identityIndex(nextPassport)},
					phone = COALESCE(${sealedPhone}, phone),
					concierge_note = ${await sealText(chart.id, 'concierge_note', 'Signed up from the consultation link.')}
				WHERE id = ${chart.id} AND user_id IS NULL
				RETURNING id
			`;
			if (!claimed) throw new Error('signup-used');
			await sql`DELETE FROM signup_invites WHERE patient_id = ${chart.id}`;
			return user.id as number;
		});
		for (const id of dropped) await discardDek(id);
		return { userId };
	} catch (error) {
		if (error instanceof Error && error.message === 'signup-used') {
			return { error: 'This signup link has already been used. Sign in instead.' as const };
		}
		const message = duplicateIdentity(error);
		if (message) return { error: message };
		throw error;
	}
}

export async function issueColleagueInvite(doctorId: number, rotate = false) {
	if (rotate) {
		await client`DELETE FROM colleague_invites WHERE doctor_id = ${doctorId} AND claimed_at IS NULL`;
	}
	const [open] = await client<{ token: string }[]>`
		SELECT token FROM colleague_invites
		WHERE doctor_id = ${doctorId} AND claimed_at IS NULL
		ORDER BY created_at DESC
		LIMIT 1
	`;
	if (open) return open.token;
	const token = randomBytes(24).toString('hex');
	try {
		await client`
			INSERT INTO colleague_invites (token, doctor_id, created_at)
			VALUES (${token}, ${doctorId}, ${nowLocal().stamp})
		`;
		return token;
	} catch (error) {
		if (!error || typeof error !== 'object' || !('code' in error) || error.code !== '23505') throw error;
		const [again] = await client<{ token: string }[]>`
			SELECT token FROM colleague_invites
			WHERE doctor_id = ${doctorId} AND claimed_at IS NULL
			LIMIT 1
		`;
		if (again) return again.token;
		throw error;
	}
}

export async function colleagueInvitePreview(token: string) {
	if (!/^[a-f0-9]{32,64}$/.test(token)) return null;
	const [row] = await client<
		{ name: string; credentials: string; specialty: string; practice: string; location: string }[]
	>`
		SELECT d.name, d.credentials, d.specialty, d.practice, d.location
		FROM colleague_invites i
		JOIN doctors d ON d.id = i.doctor_id
		WHERE i.token = ${token} AND i.claimed_at IS NULL
	`;
	return row ?? null;
}

export async function claimColleagueInvite(
	token: string,
	input: {
		email: string;
		passwordHash: string;
		name: string;
		credentials: string;
		specialty: string;
		gender: string;
		practice: string;
		location: string;
		phone: string;
	}
) {
	if (!/^[a-f0-9]{32,64}$/.test(token)) return { error: 'This invite link is not valid.' as const };
	const name = input.name.trim();
	const credentials = input.credentials.trim();
	const specialty = input.specialty.trim();
	const practice = input.practice.trim();
	const location = input.location.trim();
	const phone = input.phone.trim();
	const gender = input.gender === 'Female' || input.gender === 'Male' ? input.gender : '';
	if (name.length < 2 || name.length > 80) return { error: 'Enter the name as it should appear on the profile.' as const };
	if (credentials.length < 2 || credentials.length > 40) return { error: 'Enter the credentials, such as MD, FACC.' as const };
	if (specialty.length < 2 || specialty.length > 80) return { error: 'Enter the specialty.' as const };
	if (!gender) return { error: 'Choose a gender.' as const };
	if (practice.length < 2 || practice.length > 160) return { error: 'Enter the practice name.' as const };
	if (location.length < 2 || location.length > 160) return { error: 'Enter the practice location.' as const };
	if (phone && (phone.length > 40 || !/^[+0-9()\-.\s]+$/.test(phone))) {
		return { error: 'Enter a phone number using digits, spaces, and + ( ) - .' as const };
	}
	try {
		const claimedResult = await client.begin(async (sql) => {
			const [invite] = await sql<{ doctor_id: number; claimed_at: Date | null; inviter_user_id: number | null }[]>`
				SELECT i.doctor_id, i.claimed_at, d.user_id AS inviter_user_id
				FROM colleague_invites i
				JOIN doctors d ON d.id = i.doctor_id
				WHERE i.token = ${token}
				FOR UPDATE OF i
			`;
			if (!invite || invite.claimed_at) throw new Error('invite-used');
			const [user] = await sql<{ id: number }[]>`
				INSERT INTO users (email, password_hash, role, name)
				VALUES (${input.email}, ${input.passwordHash}, 'doctor', ${name})
				RETURNING id
			`;
			const [doctor] = await sql<{ id: number }[]>`
				INSERT INTO doctors (user_id, name, credentials, specialty, gender, practice, location, phone)
				VALUES (
					${user.id}, ${name}, ${credentials}, ${specialty}, ${gender},
					${practice}, ${location}, ${phone || null}
				)
				RETURNING id
			`;
			const [claimed] = await sql<{ token: string }[]>`
				UPDATE colleague_invites
				SET claimed_at = ${nowLocal().stamp}, claimed_doctor_id = ${doctor.id}
				WHERE token = ${token} AND claimed_at IS NULL
				RETURNING token
			`;
			if (!claimed) throw new Error('invite-used');
			if (invite.inviter_user_id) {
				await sql`
					INSERT INTO notifications (user_id, title, body, created_at)
					VALUES (
						${invite.inviter_user_id},
						'Colleague joined',
						${`${name} joined careOS from your invite.`},
						${nowLocal().stamp}
					)
				`;
			}
			return { userId: user.id as number, inviterUserId: invite.inviter_user_id };
		});
		clinicianDirectoryCache = null;
		if (claimedResult.inviterUserId) {
			await sendPushNotification(claimedResult.inviterUserId, {
				title: 'Colleague joined',
				body: `${name} joined careOS from your invite.`,
				url: '/doctor/profile',
				tag: `colleague-${claimedResult.userId}`,
				category: 'colleague_joined'
			});
		}
		return { userId: claimedResult.userId };
	} catch (error) {
		if (error instanceof Error && error.message === 'invite-used') {
			return { error: 'This invite link has already been used. Ask your colleague for a new one.' as const };
		}
		const message = duplicateIdentity(error);
		if (message) return { error: message };
		throw error;
	}
}

function patientHaystack(patient: PatientRow) {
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

async function filterPatients<T extends PatientRow>(rows: T[], query: string) {
	const opened = await presentEach(rows);
	const needle = query.trim().toLowerCase();
	const visible = opened.filter((row) => !row.shredded);
	const matched = needle ? visible.filter((row) => patientHaystack(row).includes(needle)) : visible;
	matched.sort(
		(a, b) =>
			a.last_name.trim().localeCompare(b.last_name.trim(), undefined, { sensitivity: 'base' }) ||
			a.first_name.trim().localeCompare(b.first_name.trim(), undefined, { sensitivity: 'base' }) ||
			a.id - b.id
	);
	return matched;
}

export async function searchPatients(doctorId: number, query: string) {
	const rows = await client<(PatientRow & { access: string })[]>`
		SELECT p.*, COALESCE(a.status, 'none') AS access
		FROM patients p
		LEFT JOIN patient_access a ON a.patient_id = p.id AND a.doctor_id = ${doctorId}
		ORDER BY p.id
	`;
	return filterPatients(rows, query);
}

export async function patientsForDoctor(doctorId: number, query: string) {
	const rows = await client<PatientRow[]>`
		SELECT p.*
		FROM patients p
		JOIN patient_access a ON a.patient_id = p.id AND a.doctor_id = ${doctorId} AND a.status = 'granted'
		ORDER BY p.id
	`;
	return filterPatients(rows, query);
}

export type DoctorPatientChartItem = {
	kind: 'consult' | 'encounter';
	id: number;
	code: string;
	when: Date | string;
	title: string;
	status: string;
	summary: string;
	href: string;
};

export type DoctorPatientPrescriptionItem = {
	id: number;
	name: string;
	strength: string | null;
	frequency: string | null;
	schedule_detail: string | null;
	sig: string | null;
	completes_on: Date | string | null;
};

export type DoctorPatientPrescription = {
	id: number;
	code: string;
	ordered_at: Date | string;
	status: string;
	course_label: string | null;
	completes_on: Date | string | null;
	items: DoctorPatientPrescriptionItem[];
	photoCount: number;
	href: string;
};

export type DoctorPatientLabItem = {
	id: number;
	name: string;
	category: string;
	when: Date | string | null;
	due_label: string | null;
	status: string;
	facility: string | null;
	href: string;
};

export type DoctorPatientWithRecords = {
	id: number;
	pid: string;
	first_name: string;
	last_name: string;
	other_names: string | null;
	dob: Date | string | null;
	sex: string;
	blood_type: string | null;
	phone: string | null;
	allergies: string[];
	conditions: string[];
	charts: DoctorPatientChartItem[];
	prescriptions: DoctorPatientPrescription[];
	labs: DoctorPatientLabItem[];
	labCount: number;
	certificateCount: number;
};

export async function patientsForDoctorWithRecords(
	doctor: { id: number; name: string },
	query = ''
): Promise<DoctorPatientWithRecords[]> {
	const patients = await patientsForDoctor(doctor.id, query);
	if (!patients.length) return [];
	const patientIds = patients.map((p) => p.id);
	const rxPrefix = `RX-${doctor.id}-%`;
	const labPrefix = `LAB-${doctor.id}-%`;

	const [rawConsults, rawEncounters, rawPrescriptions, rawRxItems, photoCounts, rawLabs, certCounts] = await Promise.all([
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
			FROM consultations
			WHERE doctor_id = ${doctor.id}
			  AND patient_id = ANY(${patientIds})
			  AND edit_copy = false
			  AND NOT COALESCE(eyes_only, false)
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
			FROM encounters e
			LEFT JOIN consultations c ON c.id = e.consultation_id
			WHERE e.patient_id = ANY(${patientIds})
			  AND NOT COALESCE(e.eyes_only, false)
			  AND (c.doctor_id = ${doctor.id} OR e.doctor_name ILIKE ${doctor.name} || '%')
			ORDER BY COALESCE(c.started_at, e.occurred_on::timestamptz) DESC, e.id DESC
		`,
		client<
			{
				id: number;
				patient_id: number;
				code: string;
				ordered_at: Date | string;
				status: string;
				course_label: string | null;
				completes_on: Date | string | null;
			}[]
		>`
			SELECT id, patient_id, code, ordered_at, status, course_label, completes_on
			FROM prescriptions
			WHERE patient_id = ANY(${patientIds})
			  AND NOT COALESCE(eyes_only, false)
			  AND (prescriber ILIKE ${doctor.name} || '%' OR code LIKE ${rxPrefix})
			ORDER BY ordered_at DESC, id DESC
		`,
		client<
			{
				id: number;
				prescription_id: number;
				patient_id: number;
				name: string;
				strength: string | null;
				frequency: string | null;
				schedule_detail: string | null;
				sig: string | null;
				completes_on: Date | string | null;
			}[]
		>`
			SELECT i.id, i.prescription_id, p.patient_id, i.name, i.strength, i.frequency, i.schedule_detail, i.sig, i.completes_on
			FROM prescription_items i
			JOIN prescriptions p ON p.id = i.prescription_id
			WHERE p.patient_id = ANY(${patientIds})
			  AND NOT COALESCE(p.eyes_only, false)
			  AND (p.prescriber ILIKE ${doctor.name} || '%' OR p.code LIKE ${rxPrefix})
			ORDER BY i.sort_order, i.id
		`,
		client<{ patient_id: number; code: string; legacy_code: string; count: number }[]>`
			SELECT c.patient_id,
				('RX-' || c.doctor_id::text || '-' || regexp_replace(p.pid, '^PID-', '') || '-' || c.id::text) AS code,
				('RX-' || c.id::text) AS legacy_code,
				COUNT(*)::int AS count
			FROM prescription_photos ph
			JOIN consultations c ON c.id = ph.consultation_id
			JOIN patients p ON p.id = c.patient_id
			WHERE c.doctor_id = ${doctor.id}
			  AND c.patient_id = ANY(${patientIds})
			  AND NOT COALESCE(c.eyes_only, false)
			GROUP BY c.patient_id, c.doctor_id, p.pid, c.id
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
			SELECT DISTINCT ON (l.id)
				l.id, l.patient_id, l.name, l.category, l.collected_on, l.due_label, l.status, l.facility
			FROM labs l
			LEFT JOIN consultations c ON c.uid = l.consultation_uid AND c.patient_id = l.patient_id
			WHERE l.patient_id = ANY(${patientIds})
			  AND NOT COALESCE(l.eyes_only, false)
			  AND (c.doctor_id = ${doctor.id} OR l.uid LIKE ${labPrefix} OR l.ordering_md ILIKE ${doctor.name} || '%')
			ORDER BY l.id, l.collected_on DESC NULLS LAST
		`,
		client<{ patient_id: number; count: number }[]>`
			SELECT patient_id, COUNT(*)::int AS count
			FROM medical_certificates
			WHERE doctor_id = ${doctor.id}
			  AND patient_id = ANY(${patientIds})
			  AND status = 'issued'
			GROUP BY patient_id
		`
	]);

	const [consults, encounters, prescriptions, rxItems, labs] = await Promise.all([
		presentEach(rawConsults),
		presentEach(rawEncounters),
		presentEach(rawPrescriptions),
		presentEach(rawRxItems),
		presentEach(rawLabs)
	]);

	const consultById = new Map(consults.map((c) => [c.id, c]));
	const itemsByRx = new Map<number, DoctorPatientPrescriptionItem[]>();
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
	const photosByCode = new Map<string, number>();
	for (const row of photoCounts) {
		photosByCode.set(`${row.patient_id}:${row.code}`, row.count);
		photosByCode.set(`${row.patient_id}:${row.legacy_code}`, row.count);
	}
	const certCountByPatient = new Map(certCounts.map((row) => [row.patient_id, row.count]));
	const pidById = new Map(patients.map((p) => [p.id, p.pid]));

	const labsByPatient = new Map<number, DoctorPatientLabItem[]>();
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
			href: `/doctor/patients/${pid}/labs/${lab.id}`
		});
		labsByPatient.set(lab.patient_id, list);
	}

	const chartsByPatient = new Map<number, DoctorPatientChartItem[]>();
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
			title: (visit.focus ?? '').trim() || 'Consultation',
			status: visit.status,
			summary: (visit.findings ?? '').trim().slice(0, 140),
			href: `/doctor/patients/${pid}/visits/${visit.id}`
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
			href: live ? `/doctor/patients/${pid}/consult` : `/doctor/patients/${pid}/consults/${consult.id}`
		});
		chartsByPatient.set(consult.patient_id, list);
	}

	const rxByPatient = new Map<number, DoctorPatientPrescription[]>();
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
			photoCount: photosByCode.get(`${rx.patient_id}:${rx.code}`) ?? 0,
			href: `/doctor/patients/${pid}/prescriptions/${rx.id}`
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
			allergies: Array.isArray(patient.allergies) ? patient.allergies : [],
			conditions: Array.isArray(patient.conditions) ? patient.conditions : [],
			charts,
			prescriptions: patientRx,
			labs: patientLabs,
			labCount: patientLabs.length,
			certificateCount: certCountByPatient.get(patient.id) ?? 0
		};
	});
}

export async function encountersFor(patientId: number) {
	const rows = await client`
		SELECT e.*, c.started_at, c.doctor_id AS consult_doctor_id
		FROM encounters e
		LEFT JOIN consultations c ON c.id = e.consultation_id
		WHERE e.patient_id = ${patientId}
		ORDER BY COALESCE(c.started_at, e.occurred_on::timestamptz) DESC, e.id DESC
	`;
	const opened = await presentChart(patientId, rows);
	const viewer = currentChartViewer();
	if (!viewer) return opened;
	const index = await doctorSharingIndex();
	return opened.flatMap((row) => {
		const author = findAuthorDoctor(index, {
			doctorId: row.consult_doctor_id != null ? Number(row.consult_doctor_id) : null,
			doctorName: typeof row.doctor_name === 'string' ? row.doctor_name : null
		});
		if (!canSeeDoctorModule(viewer, author, 'consultNotes')) return [];
		if (!canSeeDoctorModule(viewer, author, 'treatments')) {
			return [{ ...row, plan: '' }];
		}
		return [row];
	});
}

export async function consultationsFor(patientId: number) {
	const rows = await client`
		SELECT c.id, c.status, c.modality, c.narrative, c.code, c.started_at, c.doctor_id,
			d.name AS doctor_name, d.credentials, d.specialty
		FROM consultations c
		JOIN doctors d ON d.id = c.doctor_id
		WHERE c.patient_id = ${patientId}
		ORDER BY c.started_at DESC
	`;
	const opened = await presentChart(patientId, rows);
	const viewer = currentChartViewer();
	if (!viewer) return opened;
	const index = await doctorSharingIndex();
	return opened.filter((row) => {
		const author = findAuthorDoctor(index, {
			doctorId: row.doctor_id != null ? Number(row.doctor_id) : null,
			doctorName: typeof row.doctor_name === 'string' ? row.doctor_name : null
		});
		return canSeeDoctorModule(viewer, author, 'consultNotes');
	});
}

type VisitEntry = { id: number; kind: string; label: string; detail: string | null };
type VisitOrder = {
	id: number;
	kind: string;
	title: string;
	detail: string | null;
	note: string | null;
	completes_on: Date | string | null;
};
type VisitTask = { id: number; title: string; detail: string | null; note: string | null; status: string };
type VisitReferral = {
	id: number;
	note: string | null;
	status: string;
	created_at: Date | string;
	from_name: string;
	from_credentials: string;
	from_specialty: string;
	to_name: string;
	to_credentials: string;
	to_specialty: string;
};

export type VisitRecord = {
	when: Date | string;
	status: string;
	code: string;
	modality: string;
	doctor: string;
	role: string;
	practice: string;
	location: string;
	kind: string;
	focus: string;
	findings: string;
	plan: string;
	narrative: string;
	continueHref: string;
	editHref: string;
	deleteId: number;
	keepsChartVisit: boolean;
	photos: { id: number; file_name: string; content_type: string }[];
	certificates: VisitCertificate[];
	entries: VisitEntry[];
	orders: VisitOrder[];
	tasks: VisitTask[];
	prescriptions: Awaited<ReturnType<typeof prescriptionsFor>>;
	referrals: VisitReferral[];
	encounterId?: number;
	eyesOnly?: boolean;
};

type MedicineNoteRow = {
	id: number;
	prescription_item_id: number;
	body: string;
	created_at: Date | string;
};

type MedicineNote = {
	id: number;
	body: string;
	created_at: Date | string;
};

type EarlierMedicineNote = MedicineNote & { code: string; itemId: number };

function medicineKey(name: unknown) {
	return typeof name === 'string' ? name.trim().toLowerCase() : '';
}

function notesForItem(itemId: unknown, notes: MedicineNoteRow[]): MedicineNote[] {
	const id = Number(itemId);
	return notes
		.filter((note) => note.prescription_item_id === id)
		.map(({ id: noteId, body, created_at }) => ({ id: noteId, body, created_at }));
}

async function medicineNoteRows(patientId: number) {
	return client<MedicineNoteRow[]>`
		SELECT id, prescription_item_id, body, created_at
		FROM prescription_item_notes
		WHERE patient_id = ${patientId}
		ORDER BY created_at, id
	`;
}

function reactionIndex(items: { id: unknown; name: unknown; code: unknown; notes: MedicineNote[] }[]) {
	const byName = new Map<string, EarlierMedicineNote[]>();
	for (const item of items) {
		const key = medicineKey(item.name);
		if (!key) continue;
		const list = byName.get(key) ?? [];
		const code = typeof item.code === 'string' ? item.code : '';
		for (const note of item.notes) list.push({ ...note, code, itemId: Number(item.id) });
		byName.set(key, list);
	}
	return byName;
}

function withReactions<T extends { items: { notes: MedicineNote[] }[] }>(orders: T[]) {
	const byName = reactionIndex(
		orders.flatMap((order) => {
			const code = (order as { code?: unknown }).code;
			return order.items.map((item) => {
				const row = item as { id?: unknown; name?: unknown; notes: MedicineNote[] };
				return { id: row.id, name: row.name, code, notes: row.notes };
			});
		})
	);
	return applyReactions(orders, byName);
}

function applyReactions<T extends { items: object[] }>(orders: T[], byName: Map<string, EarlierMedicineNote[]>) {
	return orders.map((order) => ({
		...order,
		items: order.items.map((item) => {
			const row = item as { id?: unknown; name?: unknown };
			return {
				...item,
				earlier: (byName.get(medicineKey(row.name)) ?? [])
					.filter((note) => note.itemId !== Number(row.id))
					.map((note) => ({ id: note.id, body: note.body, created_at: note.created_at, code: note.code }))
			};
		})
	}));
}

export type VisitCertificate = {
	id: number;
	code: string | null;
	reason: string;
	rest_from: Date | string;
	rest_until: Date | string;
	issued_on: Date | string;
	status: string;
};

async function prescriptionsOnVisit(patientId: number, day: string, doctorName: string, consultId: number | null) {
	const code = consultId ? `RX-${consultId}` : '';
	const rows = await client`
		SELECT * FROM prescriptions
		WHERE patient_id = ${patientId}
		  AND (
			(${consultId}::int IS NOT NULL AND code = ${code})
			OR (
				ordered_at::date = ${day}::date
				AND (${doctorName} ILIKE prescriber || '%' OR prescriber ILIKE ${doctorName} || '%')
			)
		  )
		ORDER BY ordered_at DESC
	`;
	if (!rows.length) return [];
	const ids = rows.map((row) => row.id);
	const [items, photos, notes, catalog] = await Promise.all([
		client`
			SELECT * FROM prescription_items
			WHERE prescription_id = ANY(${ids})
			ORDER BY sort_order, id
		`,
		photosByPatient(patientId),
		medicineNoteRows(patientId),
		client<{ id: number; name: string; code: string }[]>`
			SELECT i.id, i.name, p.code
			FROM prescription_items i
			JOIN prescriptions p ON p.id = i.prescription_id
			WHERE p.patient_id = ${patientId}
		`
	]);
	const opened = await presentChart(
		patientId,
		rows.map((row) => ({
			...row,
			items: items
				.filter((item) => item.prescription_id === row.id)
				.map((item) => ({ ...item, notes: notesForItem(item.id, notes) })),
			photos: photos
				.filter((photo) => photo.code === row.code)
				.map(({ id, file_name, content_type }) => ({ id, file_name, content_type }))
		}))
	);
	const named = await presentChart(
		patientId,
		catalog.map((item) => ({ ...item, notes: notesForItem(item.id, notes) }))
	);
	return applyReactions(opened, reactionIndex(named));
}

async function photosByPatient(patientId: number) {
	return client<{ id: number; file_name: string; content_type: string; code: string }[]>`
		SELECT ph.id, ph.file_name, ph.content_type,
			('RX-' || c.doctor_id::text || '-' || regexp_replace(p.pid, '^PID-', '') || '-' || c.id::text) AS code
		FROM prescription_photos ph
		JOIN consultations c ON c.id = ph.consultation_id
		JOIN patients p ON p.id = c.patient_id
		WHERE c.patient_id = ${patientId}
		ORDER BY ph.id
	`;
}

export async function prescriptionPhotos(consultId: number) {
	const rows = await client<{ id: number; file_name: string; content_type: string; patient_id: number }[]>`
		SELECT ph.id, ph.file_name, ph.content_type, c.patient_id
		FROM prescription_photos ph
		JOIN consultations c ON c.id = ph.consultation_id
		WHERE ph.consultation_id = ${consultId}
		ORDER BY ph.id
	`;
	if (!rows.length) return [];
	const opened = await presentChart(rows[0].patient_id, rows);
	return opened.map(({ id, file_name, content_type }) => ({ id, file_name, content_type }));
}

async function certificatesOnVisit(patientId: number, consultId: number | null) {
	if (!consultId) return [];
	const rows = await client<VisitCertificate[]>`
		SELECT id, code, reason, rest_from, rest_until, issued_on, status
		FROM medical_certificates
		WHERE consultation_id = ${consultId}
		ORDER BY id
	`;
	return presentChart(patientId, rows);
}

export type PatientCertificate = {
	id: number;
	doctor_id: number;
	code: string | null;
	reason: string;
	rest_from: Date | string;
	rest_until: Date | string;
	issued_on: Date | string;
	status: string;
	doctor_name: string;
	credentials: string;
	specialty: string;
};

export async function certificatesForPatient(patientId: number) {
	const rows = await client<PatientCertificate[]>`
		SELECT mc.id, mc.doctor_id, mc.code, mc.reason, mc.rest_from, mc.rest_until, mc.issued_on, mc.status,
			d.name AS doctor_name, d.credentials, d.specialty
		FROM medical_certificates mc
		JOIN doctors d ON d.id = mc.doctor_id
		WHERE mc.patient_id = ${patientId} AND mc.status = 'issued'
		ORDER BY mc.issued_on DESC, mc.id DESC
	`;
	const opened = await presentChart(patientId, rows);
	const viewer = currentChartViewer();
	if (!viewer) return opened;
	const index = await doctorSharingIndex();
	return opened.filter((row) => {
		const author = findAuthorDoctor(index, { doctorId: row.doctor_id, doctorName: row.doctor_name });
		return canSeeDoctorModule(viewer, author, 'certificates');
	});
}

export async function consultCertificate(consultId: number) {
	const [owner] = await client<{ patient_id: number }[]>`SELECT patient_id FROM consultations WHERE id = ${consultId}`;
	if (!owner) return null;
	const [row] = await certificatesOnVisit(owner.patient_id, consultId);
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

export async function saveConsultCertificate(
	consultId: number,
	fields: { reason: string; restFrom: string; restUntil: string; issuedOn: string }
) {
	const [consult] = await client<{ id: number; patient_id: number; doctor_id: number; status: string }[]>`
		SELECT id, patient_id, doctor_id, status FROM consultations WHERE id = ${consultId}
	`;
	if (!consult || consult.status !== 'in_session') return { error: 'This consultation is no longer open.' as const };
	const [existing] = await client<{ status: string }[]>`
		SELECT status FROM medical_certificates WHERE consultation_id = ${consultId}
	`;
	if (existing?.status === 'issued') return { error: 'This certificate has already been issued.' as const };
	await client`
		INSERT INTO medical_certificates (
			consultation_id, patient_id, doctor_id, reason, rest_from, rest_until, issued_on, status, created_at
		) VALUES (
			${consultId}, ${consult.patient_id}, ${consult.doctor_id}, ${await sealText(consult.patient_id, 'reason', fields.reason)},
			${fields.restFrom}, ${fields.restUntil}, ${fields.issuedOn}, 'draft', ${nowLocal().stamp}
		)
		ON CONFLICT (consultation_id) DO UPDATE SET
			reason = EXCLUDED.reason,
			rest_from = EXCLUDED.rest_from,
			rest_until = EXCLUDED.rest_until,
			issued_on = EXCLUDED.issued_on
		WHERE medical_certificates.status = 'draft'
	`;
	return { saved: true as const };
}

export async function removeConsultCertificate(consultId: number) {
	await client`
		DELETE FROM medical_certificates
		WHERE consultation_id = ${consultId} AND status = 'draft'
	`;
}

export async function issueConsultCertificate(consultId: number) {
	const [row] = await client<
		{
			id: number;
			patient_id: number;
			doctor_id: number;
			status: string;
			code: string | null;
			rest_from: Date | string;
			rest_until: Date | string;
		}[]
	>`
		SELECT id, patient_id, doctor_id, status, code, rest_from, rest_until
		FROM medical_certificates
		WHERE consultation_id = ${consultId}
	`;
	if (!row) return null;
	if (row.status === 'issued') return row;
	const pid = await patientPid(row.patient_id);
	if (!pid) return null;
	const code = chartCode('MC', row.doctor_id, pid, row.id);
	const [issued] = await client<typeof row[]>`
		UPDATE medical_certificates
		SET status = 'issued', code = ${code}
		WHERE id = ${row.id} AND status = 'draft'
		RETURNING id, patient_id, doctor_id, status, code, rest_from, rest_until
	`;
	return issued ?? { ...row, status: 'issued', code };
}

export type CertificateDocument = {
	id: number;
	consultation_id: number;
	patient_id: number;
	doctor_id: number;
	code: string | null;
	reason: string;
	rest_from: Date | string;
	rest_until: Date | string;
	issued_on: Date | string;
	status: string;
	consult_code: string;
	consult_status: string;
	encounter_id: number | null;
	first_name: string;
	last_name: string;
	pid: string;
	dob: Date | string | null;
	sex: string;
	nic: string | null;
	passport: string | null;
	doctor_name: string;
	credentials: string;
	specialty: string;
	practice: string;
	location: string;
	npi: string | null;
	phone: string | null;
};

export async function medicalCertificateView(id: number, patientId: number) {
	if (!Number.isInteger(id) || id <= 0) return null;
	const [row] = await client<CertificateDocument[]>`
		SELECT mc.id, mc.consultation_id, mc.patient_id, mc.doctor_id, mc.code, mc.reason,
			mc.rest_from, mc.rest_until, mc.issued_on, mc.status,
			c.code AS consult_code, c.status AS consult_status,
			(
				SELECT e.id FROM encounters e
				WHERE e.consultation_id = mc.consultation_id
				ORDER BY e.id DESC
				LIMIT 1
			) AS encounter_id,
			p.first_name, p.last_name, p.pid, p.dob, p.sex, p.nic, p.passport,
			d.name AS doctor_name, d.credentials, d.specialty, d.practice, d.location, d.npi, d.phone
		FROM medical_certificates mc
		JOIN consultations c ON c.id = mc.consultation_id
		JOIN patients p ON p.id = mc.patient_id
		JOIN doctors d ON d.id = mc.doctor_id
		WHERE mc.id = ${id} AND mc.patient_id = ${patientId}
	`;
	if (!row) return null;
	if (!(await canViewerSeeDoctorRecord({ doctorId: row.doctor_id, doctorName: row.doctor_name }, 'certificates'))) {
		return null;
	}
	return presentChart(patientId, row);
}

export async function prescriptionPhotoBytes(id: number) {
	const [row] = await client<{ stored_name: string; patient_id: number }[]>`
		SELECT p.stored_name, c.patient_id
		FROM prescription_photos p
		JOIN consultations c ON c.id = p.consultation_id
		WHERE p.id = ${id}
	`;
	if (!row) return null;
	const bytes = await readPrescriptionPhoto(row.stored_name);
	if (!bytes) return null;
	return openPatientFile(row.patient_id, bytes);
}

async function referralsOnVisit(patientId: number, day: string, doctorName: string, consultId: number | null) {
	const rows = await client<(VisitReferral & { to_doctor_id: number })[]>`
		SELECT r.id, r.note, r.status, r.created_at, r.to_doctor_id,
			f.name AS from_name, f.credentials AS from_credentials, f.specialty AS from_specialty,
			t.name AS to_name, t.credentials AS to_credentials, t.specialty AS to_specialty
		FROM referrals r
		JOIN doctors f ON f.id = r.from_doctor_id
		JOIN doctors t ON t.id = r.to_doctor_id
		WHERE r.patient_id = ${patientId}
		  AND (
			(${consultId}::int IS NOT NULL AND (r.source_consult_id = ${consultId} OR r.follow_consult_id = ${consultId}))
			OR (
				r.created_at::date >= ${day}::date
				AND r.created_at::date <= (${day}::date + 21)
				AND (${doctorName} ILIKE f.name || '%' OR f.name ILIKE ${doctorName} || '%')
			)
		  )
		ORDER BY r.created_at DESC
	`;
	return presentChart(patientId, rows);
}

async function consultParts(patientId: number, consultId: number) {
	const [consult] = await client<
		{
			id: number;
			status: string;
			modality: string | null;
			narrative: string | null;
			code: string;
			started_at: Date | string;
			doctor_id: number;
			doctor_name: string;
			credentials: string | null;
			specialty: string | null;
			practice: string | null;
			location: string | null;
			edit_copy: boolean;
		}[]
	>`
		SELECT c.*, d.name AS doctor_name, d.credentials, d.specialty, d.practice, d.location
		FROM consultations c
		JOIN doctors d ON d.id = c.doctor_id
		WHERE c.id = ${consultId} AND c.patient_id = ${patientId}
	`;
	if (!consult) return null;
	const [entries, orders, tasks] = await Promise.all([
		client<VisitEntry[]>`SELECT id, kind, label, detail FROM consultation_entries WHERE consultation_id = ${consultId} ORDER BY id`,
		client<VisitOrder[]>`SELECT id, kind, title, detail, note, completes_on FROM consultation_orders WHERE consultation_id = ${consultId} ORDER BY id`,
		client<(VisitTask & { order_kind: string | null })[]>`
			SELECT t.id, t.title, t.detail, t.note, t.status, o.kind AS order_kind
			FROM patient_tasks t
			LEFT JOIN consultation_orders o ON o.id = t.order_id
			WHERE t.consultation_id = ${consultId}
			ORDER BY t.id
		`
	]);
	return {
		consult: await presentChart(patientId, consult),
		entries: await presentChart(patientId, entries),
		orders: await presentChart(patientId, orders),
		tasks: await presentChart(patientId, tasks)
	};
}

function visitShape(
	when: Date | string,
	fields: Omit<VisitRecord, 'when' | 'prescriptions' | 'referrals' | 'entries' | 'orders' | 'tasks'>,
	parts: { entries: VisitEntry[]; orders: VisitOrder[]; tasks: VisitTask[] },
	prescriptions: VisitRecord['prescriptions'],
	referrals: VisitReferral[]
): VisitRecord {
	return { when, ...fields, ...parts, prescriptions, referrals };
}

export function sameClinician(encounterName: string, doctorName: string) {
	const recorded = encounterName.trim().toLowerCase();
	const current = doctorName.trim().toLowerCase();
	if (!recorded || !current) return false;
	return recorded.startsWith(current) || current.startsWith(recorded);
}

export async function visitByEncounter(
	patientId: number,
	encounterId: number,
	doctorId: number,
	pid: string,
	options?: { hidePrivate?: boolean }
) {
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
			focus: string | null;
			findings: string | null;
			plan: string | null;
			eyes_only: boolean | null;
		}[]
	>`
		SELECT * FROM encounters WHERE id = ${encounterId} AND patient_id = ${patientId}
	`;
	if (!visit) return null;
	const openedVisit = await presentChart(patientId, visit);
	if (options?.hidePrivate && eyesOn(openedVisit.eyes_only)) return null;
	const linked = openedVisit.consultation_id ? await consultParts(patientId, openedVisit.consultation_id) : null;
	const viewer = currentChartViewer();
	const sharingIndex = viewer ? await doctorSharingIndex() : null;
	const author = sharingIndex
		? findAuthorDoctor(sharingIndex, {
				doctorId: linked?.consult.doctor_id ?? null,
				doctorName: openedVisit.doctor_name
			})
		: null;
	if (!canSeeDoctorModule(viewer, author, 'consultNotes')) return null;
	const showRx = canSeeDoctorModule(viewer, author, 'prescriptions');
	const showTreatments = canSeeDoctorModule(viewer, author, 'treatments');
	const showCertificates = canSeeDoctorModule(viewer, author, 'certificates');
	const day = isoDate(openedVisit.occurred_on);
	const consultId = linked?.consult.id ?? null;
	const [prescriptions, referrals, photos, certificates] = await Promise.all([
		showRx ? prescriptionsOnVisit(patientId, day, openedVisit.doctor_name, consultId) : Promise.resolve([]),
		referralsOnVisit(patientId, day, openedVisit.doctor_name, consultId),
		showRx && consultId ? prescriptionPhotos(consultId) : Promise.resolve([]),
		showCertificates ? certificatesOnVisit(patientId, consultId) : Promise.resolve([])
	]);
	const visibleOrders = (linked?.orders ?? []).filter((order) =>
		canSeeDoctorModule(viewer, author, sharingModuleForOrderKind(order.kind))
	);
	const visibleTasks = (linked?.tasks ?? [])
		.filter((task) => canSeeDoctorModule(viewer, author, sharingModuleForOrderKind(task.order_kind)))
		.map(({ order_kind: _orderKind, ...task }) => task);
	const visibleReferrals = referrals
		.filter((ref) => showTreatments || (viewer?.role === 'doctor' && ref.to_doctor_id === viewer.doctorId))
		.map(({ to_doctor_id: _toId, ...ref }) => ref);
	const open = linked?.consult.status === 'in_session' && linked.consult.doctor_id === doctorId;
	const editable = Boolean(linked && linked.consult.status === 'signed' && linked.consult.doctor_id === doctorId);
	const [actor] = await client<{ name: string }[]>`SELECT name FROM doctors WHERE id = ${doctorId}`;
	const ownsEncounter = Boolean(!linked && actor && sameClinician(openedVisit.doctor_name, actor.name));
	return visitShape(
		openedVisit.occurred_on,
		{
			status: openedVisit.status,
			code: linked?.consult.code ?? '',
			modality: linked?.consult.modality ?? '',
			doctor: openedVisit.doctor_name,
			role: openedVisit.doctor_role,
			practice: openedVisit.practice ?? '',
			location: openedVisit.location ?? '',
			kind: openedVisit.kind,
			focus: openedVisit.focus ?? '',
			findings: openedVisit.findings ?? '',
			plan: showTreatments ? (openedVisit.plan ?? '') : '',
			narrative: linked && linked.consult.narrative !== openedVisit.findings ? (linked.consult.narrative ?? '') : '',
			continueHref: open ? `/doctor/patients/${pid}/consult` : '',
			editHref: editable && linked
				? `/doctor/patients/${pid}/consults/${linked.consult.id}/prescription`
				: ownsEncounter
					? `/doctor/patients/${pid}/visits/${openedVisit.id}/prescription`
					: '',
			deleteId: linked && linked.consult.doctor_id === doctorId ? linked.consult.id : 0,
			keepsChartVisit: Boolean(linked?.consult.edit_copy),
			photos,
			certificates,
			encounterId: openedVisit.id,
			eyesOnly: eyesOn(openedVisit.eyes_only)
		},
		{ entries: linked?.entries ?? [], orders: visibleOrders, tasks: visibleTasks },
		options?.hidePrivate ? prescriptions.filter((order) => !eyesOn(order.eyes_only)) : prescriptions,
		visibleReferrals
	);
}

async function encounterFocus(patientId: number, consultId: number) {
	const [row] = await client<{ focus: string | null }[]>`
		SELECT focus FROM encounters WHERE patient_id = ${patientId} AND consultation_id = ${consultId} ORDER BY id DESC LIMIT 1
	`;
	if (!row?.focus) return '';
	const opened = await presentChart(patientId, row);
	return opened.focus?.trim() ?? '';
}

export async function visitByConsult(patientId: number, consultId: number, doctorId: number, pid: string) {
	const linked = await consultParts(patientId, consultId);
	if (!linked) return null;
	const { consult, entries, orders, tasks } = linked;
	const viewer = currentChartViewer();
	const sharingIndex = viewer ? await doctorSharingIndex() : null;
	const author = sharingIndex
		? findAuthorDoctor(sharingIndex, { doctorId: consult.doctor_id, doctorName: consult.doctor_name })
		: null;
	if (!canSeeDoctorModule(viewer, author, 'consultNotes')) return null;
	const showRx = canSeeDoctorModule(viewer, author, 'prescriptions');
	const showTreatments = canSeeDoctorModule(viewer, author, 'treatments');
	const showCertificates = canSeeDoctorModule(viewer, author, 'certificates');
	const doctor = [consult.doctor_name, consult.credentials].filter(Boolean).join(', ');
	const day = isoDate(consult.started_at);
	const [prescriptions, referrals, photos, certificates, titled] = await Promise.all([
		showRx ? prescriptionsOnVisit(patientId, day, doctor, consult.id) : Promise.resolve([]),
		referralsOnVisit(patientId, day, consult.doctor_name, consult.id),
		showRx ? prescriptionPhotos(consult.id) : Promise.resolve([]),
		showCertificates ? certificatesOnVisit(patientId, consult.id) : Promise.resolve([]),
		encounterFocus(patientId, consult.id)
	]);
	const visibleOrders = orders.filter((order) =>
		canSeeDoctorModule(viewer, author, sharingModuleForOrderKind(order.kind))
	);
	const visibleTasks = tasks
		.filter((task) => canSeeDoctorModule(viewer, author, sharingModuleForOrderKind(task.order_kind)))
		.map(({ order_kind: _orderKind, ...task }) => task);
	const visibleReferrals = referrals
		.filter((ref) => showTreatments || (viewer?.role === 'doctor' && ref.to_doctor_id === viewer.doctorId))
		.map(({ to_doctor_id: _toId, ...ref }) => ref);
	const open = consult.status === 'in_session' && consult.doctor_id === doctorId;
	const editable = consult.status === 'signed' && consult.doctor_id === doctorId;
	return visitShape(
		consult.started_at,
		{
			status: consult.status,
			code: consult.code,
			modality: consult.modality ?? '',
			doctor,
			role: consult.specialty ?? '',
			practice: consult.practice ?? '',
			location: consult.location ?? '',
			kind: consult.specialty ? `${consult.specialty} Consult` : 'Consultation',
			focus: titled || (consult.narrative?.trim() ? consult.narrative.trim().split('\n')[0] : 'Consultation in progress'),
			findings: '',
			plan: '',
			narrative: consult.narrative ?? '',
			continueHref: open ? `/doctor/patients/${pid}/consult` : '',
			editHref: editable ? `/doctor/patients/${pid}/consults/${consult.id}/prescription` : '',
			deleteId: consult.doctor_id === doctorId ? consult.id : 0,
			keepsChartVisit: Boolean(consult.edit_copy),
			photos,
			certificates
		},
		{ entries, orders: visibleOrders, tasks: visibleTasks },
		prescriptions,
		visibleReferrals
	);
}

export type SelfReportEdit = {
	changed_at: Date | string;
	changes: { field: string; from: string; to: string }[];
};

export async function selfReportsFor(patientId: number) {
	const rows = await client<
		{
			id: number;
			occurred_on: Date | string;
			title: string;
			detail: string | null;
			duration: string | null;
			severity: string | null;
			meds_taken: string | null;
			ongoing: boolean;
			created_at: Date | string;
			added_by_patient_id: number | null;
			kind: string | null;
			location: string | null;
			doctors_seen: string | null;
			ended_on: Date | string | null;
			eyes_only: boolean | null;
		}[]
	>`
		SELECT * FROM self_reports WHERE patient_id = ${patientId} ORDER BY occurred_on DESC, id DESC
	`;
	if (!rows.length) return presentChart(patientId, rows.map((row) => ({ ...row, edits: [] as SelfReportEdit[], files: [], alerted: [] as string[] })));
	const ids = rows.map((row) => row.id);
	const edits = await client<{ report_id: number; changed_at: Date | string; changes: SelfReportEdit['changes'] }[]>`
		SELECT report_id, changed_at, changes
		FROM self_report_edits
		WHERE report_id = ANY(${ids})
		ORDER BY changed_at DESC
	`;
	const files = await client<{ id: number; report_id: number; file_name: string; content_type: string }[]>`
		SELECT id, report_id, file_name, content_type
		FROM self_report_files
		WHERE report_id = ANY(${ids})
		ORDER BY id
	`;
	const alerts = await client<{ report_id: number; name: string }[]>`
		SELECT a.report_id, d.name
		FROM self_report_alerts a
		JOIN doctors d ON d.id = a.doctor_id
		WHERE a.report_id = ANY(${ids})
		ORDER BY d.name
	`;
	return withAddedBy(
		await presentChart(
			patientId,
			rows.map((row) => ({
				...row,
				edits: edits.filter((edit) => edit.report_id === row.id).map((edit) => ({ changed_at: edit.changed_at, changes: edit.changes })),
				files: files.filter((file) => file.report_id === row.id),
				alerted: alerts.filter((alert) => alert.report_id === row.id).map((alert) => alert.name)
			}))
		)
	);
}

export async function selfReportById(patientId: number, id: number) {
	const rows = await selfReportsFor(patientId);
	return rows.find((row) => row.id === id) ?? null;
}

async function syncSelfReportVital(
	patientId: number,
	reportId: number,
	occurredOn: string,
	bp: { systolic: number; diastolic: number; heartRate: number | null } | null | undefined,
	detail: string
) {
	const sourceTag = `self-report:${reportId}`;
	if (!bp) {
		await client`DELETE FROM vitals WHERE patient_id = ${patientId} AND source = ${sourceTag}`;
		return;
	}
	const { date, stamp } = nowLocal();
	const recordedAt = occurredOn === date ? stamp : `${occurredOn} 12:00:00`;
	const [existing] = await client<{ id: number }[]>`
		SELECT id FROM vitals WHERE patient_id = ${patientId} AND source = ${sourceTag} LIMIT 1
	`;
	const sealedSys = await sealText(patientId, 'systolic', String(bp.systolic));
	const sealedDia = await sealText(patientId, 'diastolic', String(bp.diastolic));
	const sealedHr = bp.heartRate != null ? await sealText(patientId, 'heart_rate', String(bp.heartRate)) : null;
	const sealedNote = await sealText(patientId, 'note', detail || 'Logged via self report');
	if (existing) {
		await client`
			UPDATE vitals
			SET recorded_at = ${recordedAt},
				systolic = ${sealedSys},
				diastolic = ${sealedDia},
				heart_rate = ${sealedHr},
				note = ${sealedNote}
			WHERE id = ${existing.id} AND patient_id = ${patientId}
		`;
		return;
	}
	await client`
		INSERT INTO vitals (patient_id, recorded_at, systolic, diastolic, heart_rate, source, note)
		VALUES (${patientId}, ${recordedAt}, ${sealedSys}, ${sealedDia}, ${sealedHr}, ${sourceTag}, ${sealedNote})
	`;
}

export async function addSelfReport(
	patientId: number,
	input: {
		kind?: string;
		title: string;
		occurredOn: string;
		endedOn?: string;
		location?: string;
		doctors?: string;
		detail: string;
		duration: string;
		severity: string;
		meds: string;
		ongoing: boolean;
		addedBy?: number | null;
		bp?: { systolic: number; diastolic: number; heartRate: number | null } | null;
	}
) {
	const [row] = await client<{ id: number }[]>`
		INSERT INTO self_reports (
			patient_id, occurred_on, ended_on, title, detail, duration, severity, meds_taken, ongoing, created_at, added_by_patient_id, kind, location, doctors_seen
		) VALUES (
			${patientId}, ${input.occurredOn}, ${input.endedOn || null}, ${await sealText(patientId, 'title', input.title)},
			${await sealText(patientId, 'detail', input.detail || null)},
			${await sealText(patientId, 'duration', input.duration || null)},
			${await sealText(patientId, 'severity', input.severity || null)},
			${await sealText(patientId, 'meds_taken', input.meds || null)},
			${input.ongoing}, ${nowLocal().stamp}, ${input.addedBy ?? null},
			${await sealText(patientId, 'kind', input.kind || null)},
			${await sealText(patientId, 'location', input.location || null)},
			${await sealText(patientId, 'doctors_seen', input.doctors || null)}
		)
		RETURNING id
	`;
	if (input.kind === 'blood_pressure' && input.bp) {
		await syncSelfReportVital(patientId, row.id, input.occurredOn, input.bp, input.detail);
	}
	return row.id;
}

export async function addReportFile(reportId: number, fileName: string, storedName: string, contentType: string) {
	const [report] = await client<{ patient_id: number }[]>`SELECT patient_id FROM self_reports WHERE id = ${reportId}`;
	if (!report) return;
	await client`
		INSERT INTO self_report_files (report_id, file_name, stored_name, content_type, created_at)
		VALUES (${reportId}, ${await sealText(report.patient_id, 'file_name', fileName)}, ${storedName}, ${contentType}, ${nowLocal().stamp})
	`;
}

export async function reportFileFor(id: number) {
	const [file] = await client<
		{ id: number; report_id: number; patient_id: number; file_name: string; stored_name: string; content_type: string; eyes_only: boolean | null }[]
	>`
		SELECT f.id, f.report_id, r.patient_id, f.file_name, f.stored_name, f.content_type, r.eyes_only
		FROM self_report_files f
		JOIN self_reports r ON r.id = f.report_id
		WHERE f.id = ${id}
	`;
	return file ? presentChart(file.patient_id, file) : null;
}

export async function reportAlerted(reportId: number, doctorId: number) {
	const [row] = await client<{ id: number }[]>`
		SELECT id FROM self_report_alerts WHERE report_id = ${reportId} AND doctor_id = ${doctorId}
	`;
	return Boolean(row);
}

export async function alertClinicians(patientId: number) {
	return client<{ id: number; name: string; credentials: string; specialty: string }[]>`
		SELECT d.id, d.name, d.credentials, d.specialty
		FROM doctors d
		JOIN patient_access a ON a.doctor_id = d.id AND a.patient_id = ${patientId}
		WHERE a.status = 'granted' AND d.user_id IS NOT NULL
		ORDER BY d.name
	`;
}

export async function alertReportDoctors(
	reportId: number,
	patient: { first_name: string; last_name: string; pid: string },
	doctorIds: number[],
	title: string
) {
	const ids = [...new Set(doctorIds.filter((id) => Number.isInteger(id) && id > 0))];
	if (!ids.length) return [] as string[];
	const doctors = await client<{ id: number; name: string; user_id: number | null }[]>`
		SELECT d.id, d.name, d.user_id
		FROM doctors d
		JOIN patient_access a ON a.doctor_id = d.id AND a.status = 'granted'
		JOIN self_reports r ON r.patient_id = a.patient_id AND r.id = ${reportId}
		WHERE d.id = ANY(${ids}) AND d.user_id IS NOT NULL
	`;
	const names: string[] = [];
	for (const doctor of doctors) {
		await client`
			INSERT INTO self_report_alerts (report_id, doctor_id, created_at)
			VALUES (${reportId}, ${doctor.id}, ${nowLocal().stamp})
			ON CONFLICT (report_id, doctor_id) DO NOTHING
		`;
		const [report] = await client<{ patient_id: number }[]>`SELECT patient_id FROM self_reports WHERE id = ${reportId}`;
		await notify(
			doctor.user_id,
			'Patient self report',
			`${patient.first_name} ${patient.last_name} (${patient.pid}) filed “${title}”.`,
			report?.patient_id,
			{
				category: 'self_report_alert',
				url: `/doctor/patients/${patient.pid}/reports/${reportId}`,
				tag: `self-report-${reportId}`
			}
		);
		names.push(doctor.name);
	}
	return names;
}

export async function updateSelfReport(
	patientId: number,
	id: number,
	input: {
		kind: string;
		title: string;
		occurredOn: string;
		endedOn: string;
		location: string;
		doctors?: string;
		detail: string;
		duration: string;
		severity: string;
		meds: string;
		ongoing: boolean;
		bp?: { systolic: number; diastolic: number; heartRate: number | null } | null;
	}
) {
	const current = await selfReportById(patientId, id);
	if (!current) return { error: 'That self report is not on this record.' };
	const before = {
		kind: current.kind ?? '',
		title: current.title,
		occurred_on: isoDate(current.occurred_on),
		ended_on: isoDate(current.ended_on),
		location: current.location ?? '',
		doctors_seen: current.doctors_seen ?? '',
		detail: current.detail ?? '',
		duration: current.duration ?? '',
		severity: current.severity ?? '',
		meds_taken: current.meds_taken ?? '',
		ongoing: current.ongoing ? 'true' : 'false'
	};
	const sameMeds = JSON.stringify(parseMeds(before.meds_taken)) === JSON.stringify(parseMeds(input.meds));
	const after = {
		kind: input.kind,
		title: input.title,
		occurred_on: input.occurredOn,
		ended_on: input.endedOn,
		location: input.location,
		doctors_seen: input.doctors ?? '',
		detail: input.detail,
		duration: input.duration,
		severity: input.severity,
		meds_taken: sameMeds ? before.meds_taken : input.meds,
		ongoing: input.ongoing ? 'true' : 'false'
	};
	const changes = (Object.keys(before) as (keyof typeof before)[])
		.filter((field) => before[field] !== after[field])
		.map((field) => ({ field, from: before[field], to: after[field] }));
	if (!changes.length) return { unchanged: true as const };
	await client`
		UPDATE self_reports
		SET occurred_on = ${input.occurredOn},
			ended_on = ${input.endedOn || null},
			title = ${await sealText(patientId, 'title', input.title)},
			detail = ${await sealText(patientId, 'detail', input.detail || null)},
			duration = ${await sealText(patientId, 'duration', input.duration || null)},
			severity = ${await sealText(patientId, 'severity', input.severity || null)},
			meds_taken = ${await sealText(patientId, 'meds_taken', after.meds_taken || null)},
			ongoing = ${input.ongoing},
			kind = ${await sealText(patientId, 'kind', input.kind || null)},
			location = ${await sealText(patientId, 'location', input.location || null)},
			doctors_seen = ${await sealText(patientId, 'doctors_seen', after.doctors_seen || null)}
		WHERE id = ${id} AND patient_id = ${patientId}
	`;
	await client`
		INSERT INTO self_report_edits (report_id, changed_at, changes)
		VALUES (${id}, ${nowLocal().stamp}, ${JSON.stringify(await sealText(patientId, 'changes', JSON.stringify(changes)))}::jsonb)
	`;
	await syncSelfReportVital(
		patientId,
		id,
		input.occurredOn,
		input.kind === 'blood_pressure' ? input.bp : null,
		input.detail
	);
	return { saved: true as const };
}

export async function prescriptionsFor(patientId: number) {
	const [rows, items, photos, notes, consultDoctors] = await Promise.all([
		client`
			SELECT * FROM prescriptions WHERE patient_id = ${patientId} ORDER BY ordered_at DESC
		`,
		client`
			SELECT i.* FROM prescription_items i
			JOIN prescriptions p ON p.id = i.prescription_id
			WHERE p.patient_id = ${patientId}
			ORDER BY i.sort_order, i.id
		`,
		photosByPatient(patientId),
		medicineNoteRows(patientId),
		client<{ code: string; doctor_id: number }[]>`
			SELECT code, doctor_id FROM consultations WHERE patient_id = ${patientId}
		`
	]);
	const opened = await presentChart(
		patientId,
		rows.map((row) =>
			attach(row, {
				items: items
					.filter((item) => item.prescription_id === row.id)
					.map((item) => ({ ...item, notes: notesForItem(item.id, notes) })),
				photos: photos
					.filter((photo) => photo.code === row.code)
					.map(({ id, file_name, content_type }) => ({ id, file_name, content_type }))
			})
		)
	);
	const withRx = await withReactions(opened);
	const viewer = currentChartViewer();
	if (!viewer) return withRx;
	const index = await doctorSharingIndex();
	const consultByCode = new Map(consultDoctors.map((c) => [c.code, Number(c.doctor_id)]));
	return withRx.filter((row) => {
		const code = String(row.code ?? '');
		const prescriber = String(row.prescriber ?? '');
		if (code === 'OTC-SELF' || prescriber.trim().toLowerCase() === 'self-reported') return true;
		const matchedConsultDoc =
			consultByCode.get(code) ??
			consultDoctors.find((c) => code.startsWith(`${c.code}-`))?.doctor_id ??
			null;
		const author = findAuthorDoctor(index, {
			doctorId: matchedConsultDoc,
			doctorName: prescriber
		});
		return canSeeDoctorModule(viewer, author, 'prescriptions');
	});
}

export async function addPrescriptionItemNote(patientId: number, itemId: number, body: string) {
	const text = body.trim();
	if (!text) return { error: 'Write how this medicine or treatment affected you.' as const };
	if (text.length > 500) return { error: 'Keep the note to 500 characters.' as const };
	const [owned] = await client<{ id: number }[]>`
		SELECT i.id
		FROM prescription_items i
		JOIN prescriptions p ON p.id = i.prescription_id
		WHERE i.id = ${itemId} AND p.patient_id = ${patientId}
	`;
	if (!owned) return { error: 'That medicine is not on your record.' as const };
	const existing = await presentChart(
		patientId,
		await client<{ body: string }[]>`
			SELECT body FROM prescription_item_notes
			WHERE patient_id = ${patientId} AND prescription_item_id = ${itemId}
		`
	);
	if (existing.some((note) => note.body.trim().toLowerCase() === text.toLowerCase())) {
		return { error: 'That note is already saved on this medicine.' as const };
	}
	await client`
		INSERT INTO prescription_item_notes (patient_id, prescription_item_id, body, created_at)
		VALUES (${patientId}, ${itemId}, ${await sealText(patientId, 'body', text)}, ${nowLocal().stamp})
	`;
	return { saved: true as const };
}

export async function removePrescriptionItemNote(patientId: number, noteId: number) {
	const [row] = await client<{ id: number }[]>`
		DELETE FROM prescription_item_notes
		WHERE id = ${noteId} AND patient_id = ${patientId}
		RETURNING id
	`;
	if (!row) return { error: 'That note is not on your record.' as const };
	return { removed: true as const };
}

export async function prescriptionById(patientId: number, id: number) {
	const all = await prescriptionsFor(patientId);
	return all.find((row) => row.id === id) ?? null;
}

export async function labsFor(patientId: number) {
	await ensureChartLinks(patientId);
	const rows = await client`
		SELECT l.*, c.doctor_id AS consult_doctor_id
		FROM labs l
		LEFT JOIN consultations c ON c.uid = l.consultation_uid AND c.patient_id = l.patient_id
		WHERE l.patient_id = ${patientId}
		ORDER BY l.collected_on DESC NULLS LAST
	`;
	const results = await client`
		SELECT r.* FROM lab_results r
		JOIN labs l ON l.id = r.lab_id
		WHERE l.patient_id = ${patientId}
		ORDER BY r.sort_order, r.id
	`;
	const opened = await presentChart(
		patientId,
		rows.map((row) =>
			attach(row, {
				results: results.filter((result) => result.lab_id === row.id)
			})
		)
	);
	const viewer = currentChartViewer();
	if (!viewer) return opened;
	const index = await doctorSharingIndex();
	return opened.filter((row) => {
		const author = findAuthorDoctor(index, {
			doctorId: row.consult_doctor_id != null ? Number(row.consult_doctor_id) : null,
			doctorName: typeof row.ordering_md === 'string' ? row.ordering_md : null
		});
		return canSeeDoctorModule(viewer, author, 'diagnostics');
	});
}

export async function labById(patientId: number, id: number) {
	const all = await labsFor(patientId);
	return all.find((row) => row.id === id) ?? null;
}

async function patientNames(ids: number[]) {
	const names = new Map<number, string>();
	for (const id of [...new Set(ids)]) {
		const [row] = await client<{ first_name: string; last_name: string }[]>`
			SELECT first_name, last_name FROM patients WHERE id = ${id}
		`;
		if (!row) continue;
		const open = await presentChart(id, row);
		names.set(id, `${open.first_name} ${open.last_name}`.trim());
	}
	return names;
}

async function withAddedBy<T extends { added_by_patient_id?: number | null }>(rows: T[]) {
	const names = await patientNames(rows.flatMap((row) => (row.added_by_patient_id ? [row.added_by_patient_id] : [])));
	return rows.map((row) => ({
		...row,
		added_by: row.added_by_patient_id ? (names.get(row.added_by_patient_id) ?? '') : ''
	}));
}

export async function imagingFor(patientId: number) {
	const rows = await client<(Record<string, unknown> & { image_path: string | null; added_by_patient_id?: number | null })[]>`
		SELECT * FROM imaging_studies WHERE patient_id = ${patientId} ORDER BY performed_on DESC NULLS LAST
	`;
	const opened = await withAddedBy(await presentChart(patientId, await resolveImagePaths(rows)));
	const viewer = currentChartViewer();
	if (!viewer) return opened;
	const index = await doctorSharingIndex();
	return opened.filter((row) => {
		if (row.added_by_patient_id != null) return true;
		const author = findAuthorDoctor(index, {
			doctorName: typeof row.radiologist === 'string' ? row.radiologist : null
		});
		return canSeeDoctorModule(viewer, author, 'diagnostics');
	});
}

export async function imagingById(patientId: number, id: number) {
	const [row] = await client<(Record<string, unknown> & { image_path: string | null; added_by_patient_id?: number | null })[]>`
		SELECT * FROM imaging_studies WHERE patient_id = ${patientId} AND id = ${id}
	`;
	if (!row) return null;
	const [resolved] = await resolveImagePaths([row]);
	const [opened] = await withAddedBy([await presentChart(patientId, resolved)]);
	if (!opened) return null;
	if (opened.added_by_patient_id == null) {
		const ok = await canViewerSeeDoctorRecord(
			{ doctorName: typeof opened.radiologist === 'string' ? opened.radiologist : null },
			'diagnostics'
		);
		if (!ok) return null;
	}
	return opened;
}

export async function vitalsFor(patientId: number) {
	const rows = await client`
		SELECT * FROM vitals WHERE patient_id = ${patientId} ORDER BY recorded_at
	`;
	return presentChart(patientId, rows);
}

export async function latestVital(patientId: number) {
	const [row] = await client`
		SELECT * FROM vitals WHERE patient_id = ${patientId} ORDER BY recorded_at DESC LIMIT 1
	`;
	return row ? presentChart(patientId, row) : null;
}

export async function careOrdersFor(patientId: number) {
	await ensureChartLinks(patientId);
	const rows = await client`SELECT * FROM care_orders WHERE patient_id = ${patientId} ORDER BY id`;
	return presentChart(patientId, rows);
}

export async function doseLogsFor(patientId: number) {
	const rows = await client`
		SELECT * FROM dose_logs WHERE patient_id = ${patientId} AND log_date = ${CLINIC_DAY} ORDER BY id
	`;
	return presentChart(patientId, rows);
}

export async function allDoseLogsFor(patientId: number) {
	const rows = await client`
		SELECT * FROM dose_logs WHERE patient_id = ${patientId} ORDER BY log_date, id
	`;
	return presentChart(patientId, rows);
}

export type InvoiceLineItem = {
	id: number;
	invoice_id: number;
	description: string;
	amount: string | number;
};

export type LinkedInvoiceInfo = {
	consultation: {
		encounterId: number;
		consultationId: number | null;
		code: string;
		focus: string;
		doctorName: string;
		doctorRole: string;
		practice: string;
		location: string;
		occurredOn: Date | string;
		findings: string;
		plan: string;
		status: string;
	} | null;
	prescriptions: {
		id: number;
		code: string;
		prescriber: string;
		status: string;
		orderedAt: Date | string;
		items: string[];
	}[];
	certificates: {
		id: number;
		code: string;
		reason: string;
		restFrom: Date | string;
		restUntil: Date | string;
		issuedOn: Date | string;
	}[];
	imaging: {
		id: number;
		modality: string;
		title: string;
		facility: string;
		performedOn: Date | string | null;
		summary: string;
	}[];
	labs: {
		id: number;
		name: string;
		facility: string;
		orderingMd: string;
		collectedOn: Date | string | null;
		status: string;
	}[];
	orders: {
		id: number;
		kind: string;
		title: string;
		detail: string;
	}[];
};

function consultIdFromInvoiceCode(code: string) {
	const match = /^INV-\d+-\d+-(\d+)$/.exec(code.trim());
	return match ? Number(match[1]) : null;
}

export async function invoicesFor(patientId: number) {
	const [
		rows,
		lines,
		rawEncounters,
		rawConsultations,
		rawPrescriptions,
		rawRxItems,
		rawCertificates,
		rawImaging,
		rawLabs,
		rawConsultOrders
	] = await Promise.all([
		client<
			{
				id: number;
				patient_id: number;
				code: string;
				title: string;
				issued_on: Date | string;
				due_on: Date | string | null;
				status: string;
				insurance_note: string | null;
				patient_due: string | number;
				paid_via: string | null;
				paid_on: Date | string | null;
			}[]
		>`SELECT * FROM invoices WHERE patient_id = ${patientId} ORDER BY issued_on DESC, id DESC`,
		client<InvoiceLineItem[]>`
			SELECT l.id, l.invoice_id, l.description, l.amount
			FROM invoice_lines l
			JOIN invoices i ON i.id = l.invoice_id
			WHERE i.patient_id = ${patientId}
			ORDER BY l.id
		`,
		client<
			{
				id: number;
				consultation_id: number | null;
				occurred_on: Date | string;
				doctor_name: string;
				doctor_role: string;
				practice: string | null;
				location: string | null;
				kind: string;
				focus: string | null;
				findings: string | null;
				plan: string | null;
				status: string;
			}[]
		>`SELECT id, consultation_id, occurred_on, doctor_name, doctor_role, practice, location, kind, focus, findings, plan, status FROM encounters WHERE patient_id = ${patientId} ORDER BY occurred_on DESC, id DESC`,
		client<{ id: number; uid: string | null; code: string }[]>`
			SELECT id, uid, code FROM consultations WHERE patient_id = ${patientId}
		`,
		client<
			{
				id: number;
				code: string;
				prescriber: string;
				status: string;
				ordered_at: Date | string;
			}[]
		>`SELECT id, code, prescriber, status, ordered_at FROM prescriptions WHERE patient_id = ${patientId} ORDER BY ordered_at DESC`,
		client<{ prescription_id: number; name: string; strength: string | null }[]>`
			SELECT i.prescription_id, i.name, i.strength
			FROM prescription_items i
			JOIN prescriptions p ON p.id = i.prescription_id
			WHERE p.patient_id = ${patientId}
			ORDER BY i.sort_order, i.id
		`,
		client<
			{
				id: number;
				consultation_id: number;
				code: string | null;
				reason: string;
				rest_from: Date | string;
				rest_until: Date | string;
				issued_on: Date | string;
				status: string;
			}[]
		>`SELECT id, consultation_id, code, reason, rest_from, rest_until, issued_on, status FROM medical_certificates WHERE patient_id = ${patientId} AND status = 'issued' ORDER BY issued_on DESC`,
		client<
			{
				id: number;
				modality: string;
				title: string;
				performed_on: Date | string | null;
				facility: string | null;
				summary: string | null;
				impression: string | null;
			}[]
		>`SELECT id, modality, title, performed_on, facility, summary, impression FROM imaging_studies WHERE patient_id = ${patientId} ORDER BY performed_on DESC NULLS LAST, id DESC`,
		client<
			{
				id: number;
				consultation_uid: string | null;
				name: string;
				collected_on: Date | string | null;
				facility: string | null;
				ordering_md: string | null;
				status: string;
			}[]
		>`SELECT id, consultation_uid, name, collected_on, facility, ordering_md, status FROM labs WHERE patient_id = ${patientId} ORDER BY collected_on DESC NULLS LAST, id DESC`,
		client<{ id: number; consultation_id: number; kind: string; title: string; detail: string | null }[]>`
			SELECT o.id, o.consultation_id, o.kind, o.title, o.detail
			FROM consultation_orders o
			JOIN consultations c ON c.id = o.consultation_id
			WHERE c.patient_id = ${patientId} AND o.kind <> 'medication'
			ORDER BY o.id
		`
	]);

	const [encounters, prescriptions, rxItems, certificates, imaging, labs, consultOrders] = await Promise.all([
		presentChart(patientId, rawEncounters),
		presentChart(patientId, rawPrescriptions),
		presentChart(patientId, rawRxItems),
		presentChart(patientId, rawCertificates),
		presentChart(patientId, rawImaging),
		presentChart(patientId, rawLabs),
		presentChart(patientId, rawConsultOrders)
	]);

	const chartDeleted = Boolean((encounters[0] as { shredded?: boolean } | undefined)?.shredded);
	const consultById = new Map(rawConsultations.map((c) => [c.id, c]));

	return rows.map((row) => {
		const rowLines = lines.filter((line) => line.invoice_id === row.id);
		const issuedIso = isoDate(row.issued_on);
		const consultId = consultIdFromInvoiceCode(row.code);
		const consult = consultId ? consultById.get(consultId) : undefined;

		let linked: LinkedInvoiceInfo = {
			consultation: null,
			prescriptions: [],
			certificates: [],
			imaging: [],
			labs: [],
			orders: []
		};

		if (!chartDeleted) {
			const matchedEncounter = consultId
				? encounters.find((e) => e.consultation_id === consultId)
				: encounters.find((e) => isoDate(e.occurred_on) === issuedIso);

			const effectiveConsultId = consultId ?? matchedEncounter?.consultation_id ?? null;
			const effectiveConsult = effectiveConsultId ? consultById.get(effectiveConsultId) : consult;

			const matchedPrescriptions = prescriptions.filter((rx) => {
				if (effectiveConsultId && new RegExp(`^RX-\\d+-\\d+-${effectiveConsultId}$`).test(rx.code)) {
					return true;
				}
				return Boolean(issuedIso && isoDate(rx.ordered_at) === issuedIso);
			});

			const matchedCertificates = certificates.filter((cert) => {
				if (effectiveConsultId && cert.consultation_id === effectiveConsultId) return true;
				return Boolean(issuedIso && isoDate(cert.issued_on) === issuedIso);
			});

			const matchedImaging = imaging.filter(
				(study) => Boolean(issuedIso && isoDate(study.performed_on) === issuedIso)
			);

			const matchedLabs = labs.filter((lab) => {
				if (effectiveConsult?.uid && lab.consultation_uid === effectiveConsult.uid) return true;
				return Boolean(issuedIso && isoDate(lab.collected_on) === issuedIso);
			});

			const matchedOrders = effectiveConsultId
				? consultOrders.filter((order) => order.consultation_id === effectiveConsultId)
				: [];

			linked = {
				consultation: matchedEncounter
					? {
							encounterId: matchedEncounter.id,
							consultationId: effectiveConsultId,
							code: effectiveConsult?.code ?? '',
							focus: matchedEncounter.focus?.trim() || 'Consultation',
							doctorName: matchedEncounter.doctor_name,
							doctorRole: matchedEncounter.doctor_role,
							practice: matchedEncounter.practice ?? '',
							location: matchedEncounter.location ?? '',
							occurredOn: matchedEncounter.occurred_on,
							findings: matchedEncounter.findings ?? '',
							plan: matchedEncounter.plan ?? '',
							status: matchedEncounter.status
						}
					: null,
				prescriptions: matchedPrescriptions.map((rx) => ({
					id: rx.id,
					code: rx.code,
					prescriber: rx.prescriber,
					status: rx.status,
					orderedAt: rx.ordered_at,
					items: rxItems
						.filter((item) => item.prescription_id === rx.id)
						.map((item) => [item.name, item.strength].filter(Boolean).join(' '))
				})),
				certificates: matchedCertificates.map((cert) => ({
					id: cert.id,
					code: cert.code ?? 'Medical certificate',
					reason: cert.reason,
					restFrom: cert.rest_from,
					restUntil: cert.rest_until,
					issuedOn: cert.issued_on
				})),
				imaging: matchedImaging.map((study) => ({
					id: study.id,
					modality: study.modality,
					title: study.title,
					facility: study.facility ?? '',
					performedOn: study.performed_on,
					summary: study.impression || study.summary || ''
				})),
				labs: matchedLabs.map((lab) => ({
					id: lab.id,
					name: lab.name,
					facility: lab.facility ?? '',
					orderingMd: lab.ordering_md ?? '',
					collectedOn: lab.collected_on,
					status: lab.status
				})),
				orders: matchedOrders.map((order) => ({
					id: order.id,
					kind: order.kind,
					title: order.title,
					detail: order.detail ?? ''
				}))
			};
		}

		return {
			...row,
			lines: rowLines,
			linked
		};
	});
}

type NotificationRow = {
	id: number;
	user_id: number;
	patient_id: number | null;
	title: string;
	body: string;
	created_at: Date | string;
	seen_at: Date | string | null;
	pid: string | null;
	role: string;
};

export async function notificationsFor(userId: number) {
	const rows = await client<NotificationRow[]>`
		SELECT n.*, p.pid, u.role
		FROM notifications n
		JOIN users u ON u.id = n.user_id
		LEFT JOIN patients p ON p.id = n.patient_id
		WHERE n.user_id = ${userId}
		ORDER BY n.created_at DESC
	`;
	const opened = await presentEach(rows);
	return opened.map(({ pid, role, ...note }) => ({ ...note, link: notificationLink(role, note.title, pid) }));
}

function notificationLink(role: string, title: string, pid: string | null) {
	if (role === 'patient') {
		switch (title) {
			case 'Record access request':
				return '/patient/physicians#requests';
			case 'Record access granted':
			case 'Specialist added':
				return '/patient/physicians';
			case 'Appointment approved':
			case 'Appointment declined':
			case 'Appointment cancelled':
			case 'Appointment rescheduled':
				return '/patient/tasks#visits';
			case 'New task assigned':
			case 'Vaccination ordered':
			case 'Monitoring plan ordered':
				return '/patient/tasks';
			case 'Vaccination recorded':
				return '/patient/vaccinations';
			case 'Medical certificate issued':
				return '/patient/certificates';
			case 'New invoice issued':
				return '/patient/billing';
			case 'Consultation finalized':
			case 'Consultation removed':
				return '/patient/history';
			default:
				return null;
		}
	}
	switch (title) {
		case 'Incoming referral':
		case 'Referral withdrawn':
		case 'Consultation removed':
			return '/doctor/referrals';
		case 'Appointment request':
		case 'Appointment confirmed':
		case 'Appointment cancelled':
		case 'Appointment rescheduled':
			return '/doctor';
		case 'Colleague joined':
			return '/doctor/profile';
		case 'Patient self report':
		case 'Record access allowed':
		case 'Record access declined':
		case 'Record access turned on':
		case 'Record access turned off':
			return pid ? `/doctor/patients/${pid}` : null;
		default:
			return null;
	}
}

export async function markNotificationsSeen(userId: number) {
	await client`
		UPDATE notifications
		SET seen_at = ${nowLocal().stamp}
		WHERE user_id = ${userId} AND seen_at IS NULL
	`;
}

export async function analytics() {
	const metrics = await client`SELECT * FROM practice_metrics ORDER BY sort_order`;
	const modalities = await client`SELECT * FROM modality_volumes ORDER BY sort_order`;
	const cohorts = await client`SELECT * FROM cohorts ORDER BY sort_order`;
	const referrals = await client`SELECT * FROM referral_sources ORDER BY sort_order`;
	const [note] = await client`SELECT body FROM practice_notes LIMIT 1`;
	const modalityTotal = modalities.reduce((sum, row) => sum + Number(row.units), 0);
	const referralTotal = referrals.reduce((sum, row) => sum + Number(row.patients), 0);
	const panel = cohorts.reduce((sum, row) => sum + Number(row.patients), 0);
	return { metrics, modalities, cohorts, referrals, note: note?.body ?? '', modalityTotal, referralTotal, panel };
}

export type PracticeActivity = {
	visits: { at: string; minutes: number | null }[];
	scripts: { at: string; name: string }[];
};

function activityStamp(value: Date | string | null | undefined) {
	if (!value) return '';
	if (typeof value === 'string') return value;
	const pad = (part: number) => String(part).padStart(2, '0');
	return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())} ${pad(value.getHours())}:${pad(value.getMinutes())}:${pad(value.getSeconds())}`;
}

function activityDay(value: Date | string) {
	if (typeof value === 'string') return value.slice(0, 10);
	return isoDate(value);
}

function activityName(value: string | null | undefined) {
	const name = value?.trim().replace(/\s+/g, ' ') ?? '';
	if (!name || name === 'Medical record deleted') return '';
	return name;
}

function bookedMinutes(
	rows: { patient_id: number; starts_at: Date | string; duration_min: number }[],
	patientId: number,
	at: Date | string
) {
	const day = activityDay(at);
	const target = asDate(at).getTime();
	let minutes: number | null = null;
	let gap = Infinity;
	for (const row of rows) {
		const length = Number(row.duration_min);
		if (row.patient_id !== patientId || activityDay(row.starts_at) !== day) continue;
		if (!Number.isFinite(length) || length <= 0) continue;
		const next = Math.abs(asDate(row.starts_at).getTime() - target);
		if (next < gap) {
			minutes = Math.round(length);
			gap = next;
		}
	}
	return minutes;
}

export async function practiceActivity(doctorId: number): Promise<PracticeActivity> {
	const consults = await client<
		{ id: number; patient_id: number; started_at: Date | string; status: string; minutes: number | null }[]
	>`
		SELECT c.id, c.patient_id, c.started_at, c.status,
			CASE
				WHEN c.ended_at IS NOT NULL AND c.ended_at >= c.started_at
				THEN GREATEST(1, ROUND(EXTRACT(EPOCH FROM (c.ended_at - c.started_at)) / 60.0))::int
				ELSE NULL
			END AS minutes
		FROM consultations c
		WHERE c.doctor_id = ${doctorId}
		  AND c.edit_copy = false
		  AND c.status IN ('signed', 'in_session')
	`;
	const consultIds = new Set(consults.map((row) => row.id));
	const encounters = await client<
		{ patient_id: number; occurred_on: Date | string; consultation_id: number | null }[]
	>`
		SELECT e.patient_id, e.occurred_on, e.consultation_id
		FROM encounters e
		JOIN doctors d ON d.id = ${doctorId}
		WHERE e.doctor_name ILIKE d.name || '%'
	`;
	const appointments = await client<{ patient_id: number; starts_at: Date | string; duration_min: number }[]>`
		SELECT patient_id, starts_at, duration_min
		FROM appointments
		WHERE doctor_id = ${doctorId}
	`;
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
	const prescribed = await presentEach(
		await client<{ patient_id: number; at: Date | string; name: string }[]>`
			SELECT rx.patient_id, rx.ordered_at AS at, i.name
			FROM prescription_items i
			JOIN prescriptions rx ON rx.id = i.prescription_id
			JOIN doctors d ON d.id = ${doctorId}
			WHERE rx.prescriber ILIKE d.name || '%'
		`
	);
	const ordered = await presentEach(
		await client<{ patient_id: number; at: Date | string; title: string }[]>`
			SELECT c.patient_id, c.started_at AS at, o.title
			FROM consultation_orders o
			JOIN consultations c ON c.id = o.consultation_id
			WHERE c.doctor_id = ${doctorId}
			  AND c.edit_copy = false
			  AND c.status IN ('signed', 'in_session')
			  AND o.kind = 'medication'
		`
	);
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

export type ConsultHistoryItem = {
	kind: 'consult' | 'encounter';
	id: number;
	code: string;
	when: Date | string;
	title: string;
	pid: string;
	first_name: string;
	last_name: string;
	specialty: string;
	href: string;
};

export async function consultHistory(doctorId: number) {
	const consults = await client<
		{
			id: number;
			patient_id: number;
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
		SELECT c.id, c.patient_id, c.code, c.narrative, c.started_at, p.pid, p.first_name, p.last_name, d.specialty,
			(SELECT e.focus FROM encounters e WHERE e.consultation_id = c.id ORDER BY e.id DESC LIMIT 1) AS focus
		FROM consultations c
		JOIN patients p ON p.id = c.patient_id
		JOIN doctors d ON d.id = c.doctor_id
		WHERE c.doctor_id = ${doctorId}
		  AND c.status = 'signed'
		  AND c.edit_copy = false
		  AND EXISTS (
			SELECT 1 FROM patient_access a
			WHERE a.patient_id = c.patient_id AND a.doctor_id = ${doctorId} AND a.status = 'granted'
		  )
		ORDER BY c.started_at DESC
	`;
	const encounters = await client<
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
		SELECT e.id, e.patient_id, e.focus, e.occurred_on, p.pid, p.first_name, p.last_name, e.doctor_role
		FROM encounters e
		JOIN patients p ON p.id = e.patient_id
		JOIN doctors d ON d.id = ${doctorId}
		WHERE e.doctor_name ILIKE d.name || '%'
		  AND (
			e.consultation_id IS NULL
			OR NOT EXISTS (
				SELECT 1 FROM consultations c
				WHERE c.id = e.consultation_id
				  AND c.doctor_id = ${doctorId}
				  AND c.status = 'signed'
				  AND c.edit_copy = false
			)
		  )
		  AND EXISTS (
			SELECT 1 FROM patient_access a
			WHERE a.patient_id = e.patient_id AND a.doctor_id = ${doctorId} AND a.status = 'granted'
		  )
		ORDER BY e.occurred_on DESC
	`;
	const openedConsults = await presentEach(consults);
	const openedEncounters = await presentEach(encounters);
	const rows: ConsultHistoryItem[] = [
		...openedConsults.map((consult) => ({
			kind: 'consult' as const,
			id: consult.id,
			code: consult.code,
			when: consult.started_at,
			title: consult.focus?.trim() || consult.narrative?.trim().split('\n')[0] || 'Signed consultation',
			pid: consult.pid,
			first_name: consult.first_name,
			last_name: consult.last_name,
			specialty: consult.specialty ?? '',
			href: `/doctor/patients/${consult.pid}/consults/${consult.id}`
		})),
		...openedEncounters.map((visit) => ({
			kind: 'encounter' as const,
			id: visit.id,
			code: '',
			when: visit.occurred_on,
			title: visit.focus,
			pid: visit.pid,
			first_name: visit.first_name,
			last_name: visit.last_name,
			specialty: visit.doctor_role ?? '',
			href: `/doctor/patients/${visit.pid}/visits/${visit.id}`
		}))
	];
	rows.sort((a, b) => asDate(b.when).getTime() - asDate(a.when).getTime());
	return rows;
}

export async function openConsultsForDoctor(doctorId: number) {
	const rows = await client<{ id: number; patient_id: number; started_at: Date | string; pid: string; first_name: string; last_name: string }[]>`
		SELECT c.id, c.patient_id, c.started_at, p.pid, p.first_name, p.last_name
		FROM consultations c
		JOIN patients p ON p.id = c.patient_id
		WHERE c.doctor_id = ${doctorId} AND c.status = 'in_session'
		ORDER BY c.started_at DESC
	`;
	return presentEach(rows);
}

export async function cancelConsult(consultId: number, doctorId: number) {
	const [consult] = await client`
		SELECT id FROM consultations
		WHERE id = ${consultId} AND doctor_id = ${doctorId} AND status = 'in_session'
	`;
	if (!consult) return { error: 'That consultation is not open.' };
	return deleteConsult(consultId, doctorId);
}

type ReferralNotice = {
	user_id: number | null;
	first_name: string;
	last_name: string;
	pid: string;
	from_name: string;
	status: string;
};

export async function deleteConsult(consultId: number, doctorId: number, patientId?: number) {
	const removed = await client.begin(async (sql) => {
		const [consult] = await sql<
			{
				id: number;
				patient_id: number;
				doctor_id: number;
				uid: string | null;
				edit_copy: boolean;
				pid: string;
				user_id: number | null;
				first_name: string;
				last_name: string;
				doctor_name: string;
			}[]
		>`
			SELECT c.id, c.patient_id, c.doctor_id, c.uid, c.edit_copy,
				p.pid, p.user_id, p.first_name, p.last_name, d.name AS doctor_name
			FROM consultations c
			JOIN patients p ON p.id = c.patient_id
			JOIN doctors d ON d.id = c.doctor_id
			WHERE c.id = ${consultId}
			  AND c.doctor_id = ${doctorId}
			  AND (${patientId ?? null}::int IS NULL OR c.patient_id = ${patientId ?? null})
			FOR UPDATE OF c
		`;
		if (!consult) return null;
		const meds = await sql<{ title: string }[]>`
			SELECT title FROM consultation_orders
			WHERE consultation_id = ${consultId} AND kind = 'medication'
		`;
		for (const med of meds) await applyMedicineUse(sql, doctorId, '', med.title, '', -1);
		const photos = await sql<{ stored_name: string }[]>`
			SELECT stored_name FROM prescription_photos WHERE consultation_id = ${consultId}
		`;
		const tasks = await sql<{ id: number }[]>`
			SELECT id FROM patient_tasks
			WHERE consultation_id = ${consultId} AND stored_name IS NOT NULL
		`;
		const proofs = await sql<{ id: number }[]>`
			SELECT id FROM vaccinations
			WHERE consultation_id = ${consultId} AND proof_name IS NOT NULL
		`;
		const followed = await sql<{ user_id: number | null; first_name: string; last_name: string; pid: string }[]>`
			SELECT f.user_id, p.first_name, p.last_name, p.pid
			FROM referrals r
			JOIN doctors f ON f.id = r.from_doctor_id
			JOIN patients p ON p.id = r.patient_id
			WHERE r.follow_consult_id = ${consultId}
		`;
		await sql`
			UPDATE referrals SET status = 'incoming', follow_consult_id = NULL
			WHERE follow_consult_id = ${consultId}
		`;
		const sourced = await sql<ReferralNotice[]>`
			SELECT d.user_id, p.first_name, p.last_name, p.pid, f.name AS from_name, r.status
			FROM referrals r
			JOIN doctors d ON d.id = r.to_doctor_id
			JOIN doctors f ON f.id = r.from_doctor_id
			JOIN patients p ON p.id = r.patient_id
			WHERE r.source_consult_id = ${consultId}
		`;
		await sql`DELETE FROM referrals WHERE source_consult_id = ${consultId}`;
		const rxCode = chartCode('RX', consult.doctor_id, consult.pid, consult.id);
		const legacyRx = `RX-${consult.id}`;
		const names = await presentChart(
			consult.patient_id,
			await sql<{ name: string }[]>`
				SELECT DISTINCT i.name
				FROM prescription_items i
				JOIN prescriptions rx ON rx.id = i.prescription_id
				WHERE rx.patient_id = ${consult.patient_id}
				  AND rx.code IN (${rxCode}, ${legacyRx})
			`
		);
		const others = await presentChart(
			consult.patient_id,
			await sql<{ name: string }[]>`
				SELECT i.name
				FROM prescription_items i
				JOIN prescriptions rx ON rx.id = i.prescription_id
				WHERE rx.patient_id = ${consult.patient_id}
				  AND rx.code NOT IN (${rxCode}, ${legacyRx})
			`
		);
		const logs = await presentChart(
			consult.patient_id,
			await sql<{ id: number; item_name: string }[]>`
				SELECT id, item_name FROM dose_logs WHERE patient_id = ${consult.patient_id}
			`
		);
		for (const item of names) {
			const kept = others.some((row) => row.name.toLowerCase() === item.name.toLowerCase());
			if (kept) continue;
			for (const log of logs) {
				if (log.item_name.toLowerCase() === item.name.toLowerCase()) {
					await sql`DELETE FROM dose_logs WHERE id = ${log.id}`;
				}
			}
		}
		await sql`
			DELETE FROM refill_requests
			WHERE prescription_id IN (
				SELECT id FROM prescriptions
				WHERE patient_id = ${consult.patient_id} AND code IN (${rxCode}, ${legacyRx})
			)
		`;
		await sql`
			DELETE FROM prescriptions
			WHERE patient_id = ${consult.patient_id} AND code IN (${rxCode}, ${legacyRx})
		`;
		const billCode = chartCode('INV', consult.doctor_id, consult.pid, consult.id);
		await sql`
			DELETE FROM invoices
			WHERE patient_id = ${consult.patient_id} AND code IN (${billCode}, ${`INV-${consult.id}`})
		`;
		await sql`
			DELETE FROM labs
			WHERE patient_id = ${consult.patient_id}
			  AND order_uid IN (
				SELECT uid FROM consultation_orders
				WHERE consultation_id = ${consultId} AND uid IS NOT NULL
			  )
		`;
		try {
			await sql`DELETE FROM monitoring_plans WHERE consultation_id = ${consultId}`;
		} catch (error) {
			if (!isMissingMonitoringRelation(error)) throw error;
		}
		await sql`
			DELETE FROM care_orders
			WHERE patient_id = ${consult.patient_id}
			  AND order_uid IN (
				SELECT uid FROM consultation_orders
				WHERE consultation_id = ${consultId} AND uid IS NOT NULL
			  )
		`;
		if (consult.uid) {
			await sql`
				UPDATE labs SET consultation_uid = NULL
				WHERE patient_id = ${consult.patient_id} AND consultation_uid = ${consult.uid}
			`;
			await sql`
				UPDATE care_orders SET consultation_uid = NULL
				WHERE patient_id = ${consult.patient_id} AND consultation_uid = ${consult.uid}
			`;
		}
		if (!consult.edit_copy) await sql`DELETE FROM encounters WHERE consultation_id = ${consultId}`;
		await sql`DELETE FROM consultations WHERE id = ${consultId} AND doctor_id = ${doctorId}`;
		return { consult, photos, tasks, proofs, followed, sourced };
	});
	if (!removed) return { error: 'Only the doctor who signed this consultation can delete it.' };
	for (const photo of removed.photos) await deletePrescriptionPhoto(photo.stored_name);
	for (const task of removed.tasks) await deleteTaskPdf(task.id);
	for (const proof of removed.proofs) await deleteVaccineProof(proof.id);
	const consult = await presentChart(removed.consult.patient_id, removed.consult);
	const followed = await presentChart(removed.consult.patient_id, removed.followed);
	const sourced = await presentChart(removed.consult.patient_id, removed.sourced);
	const who = `${consult.first_name} ${consult.last_name} (${consult.pid})`;
	await notify(
		consult.user_id,
		'Consultation removed',
		`${consult.doctor_name} removed a consultation from your record, including the prescriptions, orders, and files filed with it.`,
		consult.patient_id
	);
	for (const referral of followed) {
		await notify(
			referral.user_id,
			'Consultation removed',
			`${consult.doctor_name} removed the consultation for ${who}. The referral is open again.`,
			consult.patient_id
		);
	}
	for (const referral of sourced) {
		const title = referral.status === 'incoming' ? 'Referral withdrawn' : 'Consultation removed';
		const body =
			referral.status === 'incoming'
				? `${referral.from_name} withdrew the referral for ${who}.`
				: `${referral.from_name} removed the consultation that referred ${who}.`;
		await notify(referral.user_id, title, body, consult.patient_id);
	}
	return { pid: removed.consult.pid };
}

export async function draftConsult(patientId: number, doctorId: number) {
	await ensureChartLinks(patientId);
	let [consult] = await client`
		SELECT * FROM consultations
		WHERE patient_id = ${patientId} AND doctor_id = ${doctorId} AND status = 'in_session'
		ORDER BY id DESC LIMIT 1
	`;
	if (consult) {
		const [refreshed] = await client`
			UPDATE consultations
			SET started_at = NOW(), doctor_id = ${doctorId}
			WHERE id = ${consult.id}
			  AND started_at = TIMESTAMPTZ '2024-11-17 14:15:00+00'
			RETURNING *
		`;
		if (refreshed) consult = refreshed;
	}
	if (!consult) {
		const [created] = await client<{ id: number }[]>`
			INSERT INTO consultations (patient_id, doctor_id, code, status, modality, narrative, pharmacy, started_at, edit_copy)
			VALUES (${patientId}, ${doctorId}, 'pending', 'in_session', 'in_person', ${await sealText(patientId, 'narrative', '')}, NULL, NOW(), false)
			RETURNING id
		`;
		const pid = await patientPid(patientId);
		if (!pid) throw new Error('Patient not found.');
		const code = chartCode('CON', doctorId, pid, created.id);
		[consult] = await client`
			UPDATE consultations SET code = ${code}, uid = ${code} WHERE id = ${created.id}
			RETURNING *
		`;
	}
	const entries = await client`
		SELECT * FROM consultation_entries WHERE consultation_id = ${consult.id} ORDER BY id
	`;
	const orders = await client`
		SELECT * FROM consultation_orders WHERE consultation_id = ${consult.id} ORDER BY id
	`;
	const tasks = await client`
		SELECT * FROM patient_tasks WHERE consultation_id = ${consult.id} ORDER BY id
	`;
	return presentChart(patientId, attach(consult, { entries, orders, tasks }));
}

export async function addConsultEntry(consultId: number, kind: string, label: string, detail: string) {
	const [consult] = await client<{ patient_id: number }[]>`SELECT patient_id FROM consultations WHERE id = ${consultId}`;
	if (!consult) return;
	await client`
		INSERT INTO consultation_entries (consultation_id, kind, label, detail)
		VALUES (
			${consultId}, ${kind},
			${await sealText(consult.patient_id, 'label', label)},
			${await sealText(consult.patient_id, 'detail', detail)}
		)
	`;
}

export async function removeConsultEntry(id: number) {
	await client`DELETE FROM consultation_entries WHERE id = ${id}`;
}

export async function saveNarrative(consultId: number, narrative: string, modality: string) {
	const [consult] = await client<{ patient_id: number }[]>`SELECT patient_id FROM consultations WHERE id = ${consultId}`;
	if (!consult) return;
	await client`
		UPDATE consultations
		SET narrative = ${await sealText(consult.patient_id, 'narrative', narrative)}, modality = ${modality}
		WHERE id = ${consultId}
	`;
}

export async function setConsultCompletion(consultId: number, completesOn: string | null) {
	await client`
		UPDATE consultations SET completes_on = ${completesOn}
		WHERE id = ${consultId} AND status = 'in_session'
	`;
}

export async function setFiledCompletion(consultId: number, completesOn: string | null) {
	await client`UPDATE consultations SET completes_on = ${completesOn} WHERE id = ${consultId}`;
	const code = await chartCodeForConsult('RX', consultId);
	if (!code) return;
	await client`
		UPDATE prescriptions SET completes_on = ${completesOn}
		WHERE code = ${code}
	`;
}

export async function doctorById(id: number | null) {
	if (!id) return null;
	try {
		const [doctor] = await client`
			SELECT name, credentials, specialty, phone, practice, location, location_pin_url FROM doctors WHERE id = ${id}
		`;
		return doctor ?? null;
	} catch (err) {
		if (!isMissingLocationPinColumn(err)) throw err;
		const [doctor] = await client`
			SELECT name, credentials, specialty, phone, practice, location, NULL::text AS location_pin_url FROM doctors WHERE id = ${id}
		`;
		return doctor ?? null;
	}
}

const CLINICIAN_DIRECTORY_TTL_MS = 60_000;
let clinicianDirectoryCache: { at: number; rows: { id: number; name: string; credentials: string }[] } | null = null;

export async function clinicianDirectory() {
	if (clinicianDirectoryCache && Date.now() - clinicianDirectoryCache.at < CLINICIAN_DIRECTORY_TTL_MS) {
		return clinicianDirectoryCache.rows;
	}
	const rows = await client<{ id: number; name: string; credentials: string }[]>`
		SELECT id, name, credentials FROM doctors ORDER BY name
	`;
	clinicianDirectoryCache = { at: Date.now(), rows };
	return rows;
}

export async function clinicianById(id: number) {
	let doctor: Record<string, unknown> | undefined;
	try {
		[doctor] = await client`
			SELECT id, name, credentials, specialty, gender, practice, location, location_pin_url, phone
			FROM doctors WHERE id = ${id}
		`;
	} catch (err) {
		if (!isMissingLocationPinColumn(err)) throw err;
		[doctor] = await client`
			SELECT id, name, credentials, specialty, gender, practice, location, NULL::text AS location_pin_url, phone
			FROM doctors WHERE id = ${id}
		`;
	}
	if (!doctor) return null;
	const hours = await doctorSchedule(id);
	return { ...doctor, hours, bookable: hours.length > 0 };
}

function chartCode(prefix: string, doctorId: number, pid: string, rowId: number) {
	const chart = pid.replace(/^PID-/, '');
	return `${prefix}-${doctorId}-${chart}-${rowId}`;
}

async function patientPid(patientId: number) {
	const [patient] = await client<{ pid: string }[]>`SELECT pid FROM patients WHERE id = ${patientId}`;
	return patient?.pid ?? null;
}

export async function chartCodeForConsult(prefix: string, consultId: number) {
	const [row] = await client<{ doctor_id: number; pid: string }[]>`
		SELECT c.doctor_id, p.pid
		FROM consultations c
		JOIN patients p ON p.id = c.patient_id
		WHERE c.id = ${consultId}
	`;
	if (!row) return null;
	return chartCode(prefix, row.doctor_id, row.pid, consultId);
}

function linkWords(value: string) {
	return value
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, ' ')
		.split(' ')
		.filter((word) => word.length > 3);
}

function linkScore(left: string, right: string) {
	const words = new Set(linkWords(left));
	if (!words.size) return 0;
	return linkWords(right).filter((word) => words.has(word)).length;
}

function doctorNamed(orderedBy: string, doctorName: string) {
	const last = doctorName
		.toLowerCase()
		.replace(/^dr\.?\s+/, '')
		.split(' ')
		.filter(Boolean)
		.at(-1);
	return Boolean(last && last.length > 2 && orderedBy.toLowerCase().includes(last));
}

export async function ensureChartLinks(patientId: number, taskId?: number, fileName?: string) {
	await client`
		UPDATE patient_tasks t
		SET order_uid = o.uid
		FROM consultation_orders o
		WHERE t.order_id = o.id AND t.patient_id = ${patientId} AND t.order_uid IS NULL
	`;
	const tasks = await presentChart(
		patientId,
		await client<
			{ id: number; consultation_id: number; title: string; order_id: number | null; file_name: string | null }[]
		>`
			SELECT id, consultation_id, title, order_id, file_name
			FROM patient_tasks
			WHERE patient_id = ${patientId} AND order_id IS NULL AND consultation_id IS NOT NULL
		`
	);
	const orders = await presentChart(
		patientId,
		await client<{ id: number; uid: string; title: string; consultation_id: number }[]>`
			SELECT o.id, o.uid, o.title, o.consultation_id
			FROM consultation_orders o
			JOIN consultations c ON c.id = o.consultation_id
			WHERE c.patient_id = ${patientId} AND o.kind = 'test'
		`
	);
	const taken = new Set(
		(
			await client<{ order_id: number }[]>`
				SELECT order_id FROM patient_tasks
				WHERE patient_id = ${patientId} AND order_id IS NOT NULL
			`
		).map((row) => row.order_id)
	);
	for (const task of tasks) {
		const focus = task.id === taskId;
		const haystack = `${task.title} ${focus ? (fileName ?? task.file_name ?? '') : ''}`;
		const open = orders.filter((order) => !taken.has(order.id));
		const sameConsult = open.filter((order) => order.consultation_id === task.consultation_id);
		const pool = sameConsult.length ? sameConsult : open;
		let best = pool[0];
		let bestScore = -1;
		for (const order of pool) {
			const score = linkScore(haystack, order.title);
			if (score > bestScore) {
				best = order;
				bestScore = score;
			}
		}
		if (!best) continue;
		if (bestScore < 1 && !(sameConsult.length === 1)) continue;
		await client`
			UPDATE patient_tasks
			SET order_id = ${best.id}, order_uid = ${best.uid}
			WHERE id = ${task.id} AND order_id IS NULL
		`;
		taken.add(best.id);
	}
	for (const order of orders) {
		if (taken.has(order.id)) continue;
		const [link] = await client<{ doctor_id: number; pid: string }[]>`
			SELECT c.doctor_id, p.pid
			FROM consultations c
			JOIN patients p ON p.id = c.patient_id
			WHERE c.id = ${order.consultation_id}
		`;
		const [task] = await client<{ id: number }[]>`
			INSERT INTO patient_tasks (patient_id, consultation_id, order_id, order_uid, title, status)
			VALUES (${patientId}, ${order.consultation_id}, ${order.id}, ${order.uid}, ${await sealText(patientId, 'title', order.title)}, 'open')
			RETURNING id
		`;
		if (link) {
			await client`
				UPDATE patient_tasks
				SET uid = ${chartCode('TSK', link.doctor_id, link.pid, task.id)}
				WHERE id = ${task.id}
			`;
		}
		taken.add(order.id);
	}
	const consults = await client<{ id: number; uid: string; name: string }[]>`
		SELECT c.id, c.uid, d.name
		FROM consultations c
		JOIN doctors d ON d.id = c.doctor_id
		WHERE c.patient_id = ${patientId} AND c.uid IS NOT NULL
		ORDER BY c.id DESC
	`;
	const linkedOrders = await presentChart(
		patientId,
		await client<{ uid: string; title: string; consultation_uid: string }[]>`
			SELECT o.uid, o.title, c.uid AS consultation_uid
			FROM consultation_orders o
			JOIN consultations c ON c.id = o.consultation_id
			WHERE c.patient_id = ${patientId} AND o.kind = 'test' AND o.uid IS NOT NULL
		`
	);
	const pending = await presentChart(
		patientId,
		await client<{ id: number; title: string; ordered_by: string }[]>`
			SELECT id, title, ordered_by FROM care_orders
			WHERE patient_id = ${patientId} AND consultation_uid IS NULL
		`
	);
	for (const order of pending) {
		const titled = linkedOrders.find((item) => linkScore(order.title, item.title) > 0);
		const consult = titled
			? consults.find((item) => item.uid === titled.consultation_uid)
			: consults.find((item) => doctorNamed(order.ordered_by, item.name));
		if (!consult) continue;
		await client`
			UPDATE care_orders
			SET consultation_uid = ${consult.uid}, order_uid = ${titled?.uid ?? null}
			WHERE id = ${order.id}
		`;
	}
	const reports = await presentChart(
		patientId,
		await client<{ id: number; name: string; ordering_md: string | null }[]>`
			SELECT id, name, ordering_md FROM labs
			WHERE patient_id = ${patientId} AND consultation_uid IS NULL
		`
	);
	for (const report of reports) {
		const titled = linkedOrders.find((item) => linkScore(report.name, item.title) > 0);
		const consult = titled
			? consults.find((item) => item.uid === titled.consultation_uid)
			: consults.find((item) => doctorNamed(report.ordering_md ?? '', item.name));
		if (!consult) continue;
		await client`
			UPDATE labs
			SET consultation_uid = ${consult.uid}, order_uid = ${titled?.uid ?? null}
			WHERE id = ${report.id}
		`;
	}
}

export async function tasksForPatient(patientId: number, options?: { forDoctor?: boolean }) {
	await ensureChartLinks(patientId);
	const forDoctor = Boolean(options?.forDoctor);
	let opened: Record<string, unknown>[];
	try {
		const rows = await client`
			SELECT t.*, c.code AS consultation_code, c.uid AS consultation_uid,
				COALESCE(c.started_at, mp.created_at) AS started_at,
				d.name AS doctor_name, COALESCE(c.doctor_id, mp.doctor_id) AS doctor_id,
				COALESCE(
					o.kind,
					CASE
						WHEN v.id IS NOT NULL THEN 'vaccine'
						WHEN mp.id IS NOT NULL THEN 'monitoring'
					END
				) AS order_kind,
				v.id AS vaccination_id, (v.proof_name IS NOT NULL) AS has_proof,
				mp.id AS monitoring_plan_id,
				mp.status AS monitoring_status,
				mp.source AS monitoring_source,
				mp.eyes_only AS monitoring_eyes_only
			FROM patient_tasks t
			LEFT JOIN consultations c ON c.id = t.consultation_id
			LEFT JOIN monitoring_plans mp ON mp.task_id = t.id
			LEFT JOIN doctors d ON d.id = COALESCE(c.doctor_id, mp.doctor_id)
			LEFT JOIN consultation_orders o ON o.id = t.order_id
			LEFT JOIN vaccinations v ON v.task_id = t.id
			WHERE t.patient_id = ${patientId}
			  AND (${!forDoctor} OR mp.id IS NULL OR NOT COALESCE(mp.eyes_only, false))
			ORDER BY COALESCE(c.started_at, mp.created_at, NOW()) DESC, t.consultation_id NULLS FIRST, t.id
		`;
		opened = await presentChart(patientId, rows);
	} catch (error) {
		if (!isMissingMonitoringRelation(error)) throw error;
		const rows = await client`
			SELECT t.*, c.code AS consultation_code, c.uid AS consultation_uid, c.started_at,
				d.name AS doctor_name, d.id AS doctor_id,
				COALESCE(o.kind, CASE WHEN v.id IS NOT NULL THEN 'vaccine' END) AS order_kind,
				v.id AS vaccination_id, (v.proof_name IS NOT NULL) AS has_proof,
				NULL::int AS monitoring_plan_id,
				NULL::text AS monitoring_status,
				NULL::text AS monitoring_source,
				false AS monitoring_eyes_only
			FROM patient_tasks t
			LEFT JOIN consultations c ON c.id = t.consultation_id
			LEFT JOIN doctors d ON d.id = c.doctor_id
			LEFT JOIN consultation_orders o ON o.id = t.order_id
			LEFT JOIN vaccinations v ON v.task_id = t.id
			WHERE t.patient_id = ${patientId}
			ORDER BY COALESCE(c.started_at, NOW()) DESC, t.consultation_id NULLS FIRST, t.id
		`;
		opened = await presentChart(patientId, rows);
	}
	const viewer = currentChartViewer();
	if (!viewer) return opened;
	const index = await doctorSharingIndex();
	return opened.filter((row) => {
		if (row.consultation_id == null && row.monitoring_source === 'self') return true;
		const author = findAuthorDoctor(index, {
			doctorId: row.doctor_id != null ? Number(row.doctor_id) : null,
			doctorName: typeof row.doctor_name === 'string' ? row.doctor_name : null
		});
		const mod = sharingModuleForOrderKind(typeof row.order_kind === 'string' ? row.order_kind : null);
		return canSeeDoctorModule(viewer, author, mod);
	});
}

export async function taskOwned(id: number, patientId: number) {
	const [task] = await client`SELECT * FROM patient_tasks WHERE id = ${id} AND patient_id = ${patientId}`;
	return task ? presentChart(patientId, task) : null;
}

export async function saveTaskResult(id: number, patientId: number, fileName: string, storedName: string) {
	const [task] = await client`
		UPDATE patient_tasks
		SET status = 'received', file_name = ${await sealText(patientId, 'file_name', fileName)}, stored_name = ${storedName}, uploaded_at = ${nowLocal().stamp}
		WHERE id = ${id} AND patient_id = ${patientId}
		RETURNING id
	`;
	if (!task) return null;
	await ensureChartLinks(patientId, id, fileName);
	return task;
}

export async function taskFile(id: number) {
	const [task] = await client<
		{
			id: number;
			patient_id: number;
			file_name: string | null;
			stored_name: string | null;
			doctor_id: number | null;
			order_kind: string | null;
		}[]
	>`
		SELECT t.id, t.patient_id, t.file_name, t.stored_name, c.doctor_id, o.kind AS order_kind
		FROM patient_tasks t
		LEFT JOIN consultations c ON c.id = t.consultation_id
		LEFT JOIN consultation_orders o ON o.id = t.order_id
		WHERE t.id = ${id}
	`;
	return task ? presentChart(task.patient_id, task) : null;
}

type MedicineDoctor = { name: string; times: number };

function medicineDoctors(value: unknown): Record<string, MedicineDoctor> {
	let source = value;
	if (typeof source === 'string') {
		try {
			source = JSON.parse(source);
		} catch {
			return {};
		}
	}
	if (!source || typeof source !== 'object' || Array.isArray(source)) return {};
	const doctors: Record<string, MedicineDoctor> = {};
	for (const [id, entry] of Object.entries(source)) {
		if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
		const row = entry as { name?: unknown; times?: unknown };
		const times = Number(row.times);
		doctors[id] = {
			name: typeof row.name === 'string' ? row.name : '',
			times: Number.isFinite(times) && times > 0 ? Math.floor(times) : 0
		};
	}
	return doctors;
}

export async function medicinesCatalog() {
	const rows = await client<{ id: number; name: string; description: string; doctors: unknown }[]>`
		SELECT id, name, description, doctors FROM medicines ORDER BY name
	`;
	return rows.map((row) => ({
		id: row.id,
		name: row.name,
		description: row.description,
		doctors: medicineDoctors(row.doctors)
	}));
}

async function applyMedicineUse(
	sql: ClinicSql,
	doctorId: number,
	doctorName: string,
	name: string,
	description: string,
	delta: 1 | -1
) {
	const label = name.trim();
	if (!label || !doctorId) return;
	const [existing] = await sql<{ id: number; description: string; doctors: unknown }[]>`
		SELECT id, description, doctors FROM medicines WHERE lower(name) = lower(${label})
	`;
	const doctors = medicineDoctors(existing?.doctors);
	const key = String(doctorId);
	const next = (doctors[key]?.times ?? 0) + delta;
	if (next > 0) doctors[key] = { name: doctorName || doctors[key]?.name || '', times: next };
	else delete doctors[key];
	const kept = existing?.description?.trim() ? existing.description : description.trim();
	const usage = JSON.stringify(doctors);
	const tx = sql as typeof sql & { unsafe: (query: string, args: unknown[]) => Promise<unknown> };
	if (existing) {
		await tx.unsafe('UPDATE medicines SET description = $1, doctors = $2::jsonb WHERE id = $3', [
			kept,
			usage,
			existing.id
		]);
		return;
	}
	if (delta < 0) return;
	await tx.unsafe('INSERT INTO medicines (name, description, doctors) VALUES ($1, $2, $3::jsonb)', [
		label,
		kept,
		usage
	]);
}

async function writeMedicineUse(doctorId: number, doctorName: string, name: string, description: string, delta: 1 | -1) {
	await client.begin((sql) => applyMedicineUse(sql, doctorId, doctorName, name, description, delta));
}

export function recordMedicineUse(doctorId: number, doctorName: string, name: string, description: string) {
	return writeMedicineUse(doctorId, doctorName, name, description, 1);
}

export function releaseMedicineUse(doctorId: number, name: string) {
	return writeMedicineUse(doctorId, '', name, '', -1);
}

export async function addConsultOrder(
	consultId: number,
	kind: string,
	title: string,
	detail: string,
	note: string,
	completesOn: string | null = null,
	tags = ''
) {
	const [consult] = await client<
		{
			patient_id: number;
			doctor_id: number;
			uid: string | null;
			pid: string;
			user_id: number | null;
			doctor_name: string;
		}[]
	>`
		SELECT c.patient_id, c.doctor_id, c.uid, p.pid, p.user_id, d.name AS doctor_name
		FROM consultations c
		JOIN patients p ON p.id = c.patient_id
		JOIN doctors d ON d.id = c.doctor_id
		WHERE c.id = ${consultId}
	`;
	if (!consult) return;
	const [order] = await client<{ id: number }[]>`
		INSERT INTO consultation_orders (consultation_id, kind, title, detail, note, completes_on, tags)
		VALUES (
			${consultId}, ${kind},
			${await sealText(consult.patient_id, 'title', title)},
			${detail ? await sealText(consult.patient_id, 'detail', detail) : null},
			${note ? await sealText(consult.patient_id, 'note', note) : null},
			${completesOn},
			${tags ? await sealText(consult.patient_id, 'tags', tags) : null}
		)
		RETURNING id
	`;
	const orderUid = chartCode('ORD', consult.doctor_id, consult.pid, order.id);
	await client`UPDATE consultation_orders SET uid = ${orderUid} WHERE id = ${order.id}`;
	const label = title.trim();
	if (kind === 'test' && label) {
		const [task] = await client<{ id: number }[]>`
			INSERT INTO patient_tasks (patient_id, consultation_id, order_id, order_uid, title, detail, note, status)
			VALUES (
				${consult.patient_id}, ${consultId}, ${order.id}, ${orderUid},
				${await sealText(consult.patient_id, 'title', label)},
				${detail ? await sealText(consult.patient_id, 'detail', detail) : null},
				${note ? await sealText(consult.patient_id, 'note', note) : null},
				'open'
			)
			RETURNING id
		`;
		await client`
			UPDATE patient_tasks
			SET uid = ${chartCode('TSK', consult.doctor_id, consult.pid, task.id)}
			WHERE id = ${task.id}
		`;
		if (consult.uid) {
			const pending = await presentChart(
				consult.patient_id,
				await client<{ id: number; title: string }[]>`
					SELECT id, title FROM care_orders
					WHERE patient_id = ${consult.patient_id} AND consultation_uid IS NULL
				`
			);
			const match = pending.find((row) => row.title === label);
			if (match) {
				await client`
					UPDATE care_orders
					SET consultation_uid = ${consult.uid}, order_uid = ${orderUid}
					WHERE id = ${match.id}
				`;
			}
		}
		await notify(
			consult.user_id,
			'New task assigned',
			`${consult.doctor_name} added "${label}" to your to-do list.`,
			consult.patient_id,
			{ category: 'tasks_assigned', url: '/patient/tasks', tag: `task-${task.id}` }
		);
	}
}

export type VaccinationCard = {
	id: number;
	doctor_id?: number | null;
	name: string;
	given_on: Date | string | null;
	source: string;
	status: string;
	note: string | null;
	lot: string | null;
	site: string | null;
	proof_name: string | null;
	doctor_name: string | null;
	credentials: string | null;
	order_id: number | null;
	eyes_only?: boolean | null;
};

type VaccineProof = { name: string; type: string; bytes: Buffer } | null;

function vaccineLabel(value: string) {
	const name = value.trim();
	if (!name || name.length > 120) return null;
	return name;
}

function limitedText(value: string, max: number) {
	const text = value.trim();
	if (text.length > max) return false as const;
	return text;
}

function givenOnDate(value: string) {
	const text = value.trim();
	if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
	if (Number(text.slice(0, 4)) < 1900 || text > liveDay()) return null;
	return text;
}

async function openConsult(consultId: number) {
	const [consult] = await client<
		{
			id: number;
			patient_id: number;
			doctor_id: number;
			uid: string | null;
			status: string;
			pid: string;
			user_id: number | null;
			doctor_name: string;
		}[]
	>`
		SELECT c.id, c.patient_id, c.doctor_id, c.uid, c.status, p.pid, p.user_id, d.name AS doctor_name
		FROM consultations c
		JOIN patients p ON p.id = c.patient_id
		JOIN doctors d ON d.id = c.doctor_id
		WHERE c.id = ${consultId} AND c.status = 'in_session'
	`;
	return consult ?? null;
}

export async function giveVaccination(
	consultId: number,
	input: { name: string; givenOn: string; lot: string; site: string; note: string },
	proof: VaccineProof
) {
	const name = vaccineLabel(input.name);
	if (!name) return { error: 'Name the vaccination in 120 characters or fewer.' };
	const givenOn = givenOnDate(input.givenOn);
	if (!givenOn) return { error: 'Enter the date it was given. It cannot be in the future.' };
	const lot = limitedText(input.lot, 40);
	if (lot === false) return { error: 'Keep the lot number to 40 characters.' };
	const site = limitedText(input.site, 80);
	if (site === false) return { error: 'Keep the site to 80 characters.' };
	const note = limitedText(input.note, 500);
	if (note === false) return { error: 'Keep the note to 500 characters.' };
	const consult = await openConsult(consultId);
	if (!consult) return { error: 'This consultation is no longer open.' };
	const detail = ['Given in clinic', givenOn, site, lot ? `Lot ${lot}` : ''].filter(Boolean).join(' · ');
	const sealedProof = proof ? await sealPatientFile(consult.patient_id, proof.bytes) : null;
	const orderTitle = await sealText(consult.patient_id, 'title', name);
	const orderDetail = await sealText(consult.patient_id, 'detail', detail);
	const sealedNote = await sealText(consult.patient_id, 'note', note || null);
	await client.begin(async (sql) => {
		const [order] = await sql<{ id: number }[]>`
			INSERT INTO consultation_orders (consultation_id, kind, title, detail, note)
			VALUES (${consultId}, 'vaccine', ${orderTitle}, ${orderDetail}, ${sealedNote})
			RETURNING id
		`;
		const orderUid = chartCode('ORD', consult.doctor_id, consult.pid, order.id);
		await sql`UPDATE consultation_orders SET uid = ${orderUid} WHERE id = ${order.id}`;
		const [vaccination] = await sql<{ id: number }[]>`
			INSERT INTO vaccinations (
				patient_id, consultation_id, order_id, doctor_id, name, given_on, source, status,
				note, lot, site, proof_name, proof_type, created_at
			) VALUES (
				${consult.patient_id}, ${consultId}, ${order.id}, ${consult.doctor_id},
				${await sealText(consult.patient_id, 'name', name)}, ${givenOn},
				'given', 'done', ${sealedNote},
				${await sealText(consult.patient_id, 'lot', lot || null)},
				${await sealText(consult.patient_id, 'site', site || null)},
				${proof ? await sealText(consult.patient_id, 'proof_name', proof.name) : null},
				${proof?.type ?? null}, ${nowLocal().stamp}
			)
			RETURNING id
		`;
		if (sealedProof) await saveVaccineProof(vaccination.id, sealedProof, sql);
	});
	await notify(consult.user_id, 'Vaccination recorded', `${consult.doctor_name} recorded ${name} on your vaccination card.`, consult.patient_id);
	return { saved: true as const };
}

export async function orderVaccination(consultId: number, nameInput: string, noteInput: string) {
	const name = vaccineLabel(nameInput);
	if (!name) return { error: 'Name the vaccination in 120 characters or fewer.' };
	const note = limitedText(noteInput, 500);
	if (note === false) return { error: 'Keep the note to 500 characters.' };
	const consult = await openConsult(consultId);
	if (!consult) return { error: 'This consultation is no longer open.' };
	await client.begin(async (sql) => {
		const [order] = await sql<{ id: number }[]>`
			INSERT INTO consultation_orders (consultation_id, kind, title, note)
			VALUES (
				${consultId}, 'vaccine',
				${await sealText(consult.patient_id, 'title', name)},
				${await sealText(consult.patient_id, 'note', note || null)}
			)
			RETURNING id
		`;
		const orderUid = chartCode('ORD', consult.doctor_id, consult.pid, order.id);
		await sql`UPDATE consultation_orders SET uid = ${orderUid} WHERE id = ${order.id}`;
		const [task] = await sql<{ id: number }[]>`
			INSERT INTO patient_tasks (patient_id, consultation_id, order_id, order_uid, title, note, status)
			VALUES (
				${consult.patient_id}, ${consultId}, ${order.id}, ${orderUid},
				${await sealText(consult.patient_id, 'title', name)},
				${await sealText(consult.patient_id, 'note', note || null)},
				'open'
			)
			RETURNING id
		`;
		await sql`
			UPDATE patient_tasks
			SET uid = ${chartCode('TSK', consult.doctor_id, consult.pid, task.id)}
			WHERE id = ${task.id}
		`;
		await sql`
			INSERT INTO vaccinations (
				patient_id, consultation_id, order_id, task_id, doctor_id, name, source, status, note, created_at
			) VALUES (
				${consult.patient_id}, ${consultId}, ${order.id}, ${task.id}, ${consult.doctor_id},
				${await sealText(consult.patient_id, 'name', name)}, 'ordered', 'ordered',
				${await sealText(consult.patient_id, 'note', note || null)}, ${nowLocal().stamp}
			)
		`;
	});
	await notify(
		consult.user_id,
		'Vaccination ordered',
		`${consult.doctor_name} ordered ${name}. It is on your to-do list.`,
		consult.patient_id,
		{ category: 'tasks_assigned', url: '/patient/tasks', tag: `task-vaccine-${consultId}` }
	);
	return { saved: true as const };
}

export async function recordOrderedVaccination(taskId: number, patientId: number, givenOnInput: string, proof: VaccineProof) {
	const givenOn = givenOnDate(givenOnInput);
	if (!givenOn) return { error: 'Enter the date it was given. It cannot be in the future.' };
	const [task] = await client<
		{ id: number; consultation_id: number; order_id: number | null; status: string; order_kind: string | null; doctor_id: number }[]
	>`
		SELECT t.id, t.consultation_id, t.order_id, t.status, o.kind AS order_kind, c.doctor_id
		FROM patient_tasks t
		JOIN consultations c ON c.id = t.consultation_id
		LEFT JOIN consultation_orders o ON o.id = t.order_id
		WHERE t.id = ${taskId} AND t.patient_id = ${patientId}
	`;
	if (!task || task.order_kind !== 'vaccine') return { error: 'That task is not a vaccination.' };
	if (task.status === 'received') return { error: 'This vaccination is already on your card.' };
	const [taskTitle] = await client<{ title: string }[]>`SELECT title FROM patient_tasks WHERE id = ${taskId}`;
	const openedTitle = taskTitle ? await presentChart(patientId, taskTitle) : null;
	const vaccineName = await sealText(patientId, 'name', openedTitle?.title ?? '');
	const sealedProof = proof ? await sealPatientFile(patientId, proof.bytes) : null;
	const proofName = proof ? await sealText(patientId, 'proof_name', proof.name) : null;
	const saved = await client.begin(async (sql) => {
		const [existing] = await sql<{ id: number; status: string }[]>`
			SELECT id, status FROM vaccinations WHERE task_id = ${taskId} FOR UPDATE
		`;
		if (existing?.status === 'done') return false;
		if (existing) {
			await sql`
				UPDATE vaccinations
				SET status = 'done', given_on = ${givenOn},
					proof_name = COALESCE(${proofName}, proof_name),
					proof_type = COALESCE(${proof?.type ?? null}, proof_type)
				WHERE id = ${existing.id} AND patient_id = ${patientId}
			`;
			if (sealedProof) await saveVaccineProof(existing.id, sealedProof, sql);
		} else {
			const [vaccination] = await sql<{ id: number }[]>`
				INSERT INTO vaccinations (
					patient_id, consultation_id, order_id, task_id, doctor_id, name, given_on, source, status,
					proof_name, proof_type, created_at
				)
				SELECT ${patientId}, ${task.consultation_id}, ${task.order_id}, ${task.id}, ${task.doctor_id},
					${vaccineName}, ${givenOn}, 'ordered', 'done',
					${proofName}, ${proof?.type ?? null}, ${nowLocal().stamp}
				FROM patient_tasks t
				WHERE t.id = ${task.id}
				RETURNING id
			`;
			if (sealedProof && vaccination) await saveVaccineProof(vaccination.id, sealedProof, sql);
		}
		await sql`
			UPDATE patient_tasks
			SET status = 'received'
			WHERE id = ${task.id} AND patient_id = ${patientId}
		`;
		return true;
	});
	if (!saved) return { error: 'This vaccination is already on your card.' };
	return { saved: true as const };
}

export async function selfReportVaccination(
	patientId: number,
	input: { name: string; givenOn: string; lot: string; site: string; note: string },
	proof: VaccineProof
) {
	const name = vaccineLabel(input.name);
	if (!name) return { error: 'Name the vaccination in 120 characters or fewer.' };
	const givenOn = givenOnDate(input.givenOn);
	if (!givenOn) return { error: 'Enter the date it was given. It cannot be in the future.' };
	const lot = limitedText(input.lot, 40);
	if (lot === false) return { error: 'Keep the lot number to 40 characters.' };
	const site = limitedText(input.site, 80);
	if (site === false) return { error: 'Keep the site to 80 characters.' };
	const note = limitedText(input.note, 500);
	if (note === false) return { error: 'Keep the note to 500 characters.' };
	const sealedProof = proof ? await sealPatientFile(patientId, proof.bytes) : null;
	const sealedName = await sealText(patientId, 'name', name);
	const sealedNote = await sealText(patientId, 'note', note || null);
	const sealedLot = await sealText(patientId, 'lot', lot || null);
	const sealedSite = await sealText(patientId, 'site', site || null);
	const proofName = proof ? await sealText(patientId, 'proof_name', proof.name) : null;
	await client.begin(async (sql) => {
		const [vaccination] = await sql<{ id: number }[]>`
			INSERT INTO vaccinations (
				patient_id, name, given_on, source, status, note, lot, site, proof_name, proof_type, created_at
			) VALUES (
				${patientId}, ${sealedName}, ${givenOn}, 'self', 'done', ${sealedNote}, ${sealedLot}, ${sealedSite},
				${proofName}, ${proof?.type ?? null}, ${nowLocal().stamp}
			)
			RETURNING id
		`;
		if (sealedProof) await saveVaccineProof(vaccination.id, sealedProof, sql);
	});
	return { saved: true as const };
}

export async function vaccinationsForPatient(patientId: number) {
	const rows = await client<VaccinationCard[]>`
		SELECT v.id, v.doctor_id, v.name, v.given_on, v.source, v.status, v.note, v.lot, v.site, v.proof_name, v.order_id, v.eyes_only,
			d.name AS doctor_name, d.credentials
		FROM vaccinations v
		LEFT JOIN doctors d ON d.id = v.doctor_id
		WHERE v.patient_id = ${patientId} AND v.status = 'done'
		ORDER BY v.given_on DESC NULLS LAST, v.id DESC
	`;
	const opened = await presentChart(patientId, rows);
	const viewer = currentChartViewer();
	if (!viewer) return opened;
	const index = await doctorSharingIndex();
	return opened.filter((row) => {
		if (row.source === 'self') return true;
		const author = findAuthorDoctor(index, { doctorId: row.doctor_id, doctorName: row.doctor_name });
		return canSeeDoctorModule(viewer, author, 'vaccinations');
	});
}

export async function vaccinationsForConsult(consultId: number) {
	const [consult] = await client<{ patient_id: number }[]>`SELECT patient_id FROM consultations WHERE id = ${consultId}`;
	const rows = await client<VaccinationCard[]>`
		SELECT v.id, v.patient_id, v.name, v.given_on, v.source, v.status, v.note, v.lot, v.site, v.proof_name, v.order_id,
			d.name AS doctor_name, d.credentials
		FROM vaccinations v
		LEFT JOIN doctors d ON d.id = v.doctor_id
		WHERE v.consultation_id = ${consultId}
		ORDER BY v.id
	`;
	return consult ? presentChart(consult.patient_id, rows) : rows;
}

export async function vaccinationProof(id: number) {
	const [row] = await client<
		{ id: number; patient_id: number; doctor_id: number | null; proof_name: string; proof_type: string | null; eyes_only: boolean | null }[]
	>`
		SELECT id, patient_id, doctor_id, proof_name, proof_type, eyes_only
		FROM vaccinations
		WHERE id = ${id} AND proof_name IS NOT NULL
	`;
	if (!row?.proof_type) return null;
	const bytes = await readVaccineProof(row.id);
	if (!bytes) return null;
	const opened = await presentChart(row.patient_id, { proof_name: row.proof_name });
	return {
		id: row.id,
		patient_id: row.patient_id,
		doctor_id: row.doctor_id,
		proof_name: opened.proof_name,
		proof_type: row.proof_type,
		eyes_only: row.eyes_only,
		bytes
	};
}

export async function referralDoctors() {
	return client<
		{
			id: number;
			name: string;
			credentials: string;
			specialty: string;
			practice: string;
			location: string;
			has_login: boolean;
		}[]
	>`
		SELECT id, name, credentials, specialty, practice, location, (user_id IS NOT NULL) AS has_login
		FROM doctors
		ORDER BY name
	`;
}

export type IncomingReferral = {
	id: number;
	patient_id: number;
	note: string | null;
	status: 'incoming' | 'in_session' | 'completed';
	created_at: Date | string;
	pid: string;
	first_name: string;
	last_name: string;
	dob: Date | string | null;
	sex: string;
	from_name: string;
	from_id: number;
};

export async function incomingReferrals(doctorId: number) {
	const rows = await client<IncomingReferral[]>`
		SELECT r.id, r.patient_id, r.note, r.status, r.created_at,
			p.pid, p.first_name, p.last_name, p.dob, p.sex,
			fd.name AS from_name, fd.id AS from_id
		FROM referrals r
		JOIN patients p ON p.id = r.patient_id
		JOIN doctors fd ON fd.id = r.from_doctor_id
		WHERE r.to_doctor_id = ${doctorId}
		ORDER BY CASE r.status WHEN 'incoming' THEN 0 WHEN 'in_session' THEN 1 ELSE 2 END,
			r.created_at DESC, r.id DESC
	`;
	return presentEach(rows);
}

export async function referralForFollowUp(consultId: number) {
	const [row] = await client<{ id: number; patient_id: number; note: string | null; status: string; from_name: string }[]>`
		SELECT r.id, r.patient_id, r.note, r.status, d.name AS from_name
		FROM referrals r
		JOIN doctors d ON d.id = r.from_doctor_id
		WHERE r.follow_consult_id = ${consultId}
		LIMIT 1
	`;
	return row ? presentChart(row.patient_id, row) : null;
}

async function notify(
	userId: number | null,
	title: string,
	body: string,
	patientId?: number,
	push?: { category: PushCategory; url?: string | null; tag?: string }
) {
	if (!userId || isSoloMode()) return;
	const storedTitle = patientId ? await sealText(patientId, 'title', title) : title;
	const storedBody = patientId ? await sealText(patientId, 'body', body) : body;
	await client`
		INSERT INTO notifications (user_id, patient_id, title, body, created_at)
		VALUES (${userId}, ${patientId ?? null}, ${storedTitle}, ${storedBody}, ${nowLocal().stamp})
	`;
	if (push) {
		await sendPushNotification(userId, {
			title,
			body,
			url: push.url,
			tag: push.tag,
			category: push.category
		});
	}
}

export async function addReferral(consultId: number, fromDoctorId: number, toDoctorId: number, note: string) {
	if (!toDoctorId || fromDoctorId === toDoctorId) return { error: 'Choose another clinician from the registry.' };
	const [consult] = await client<{ id: number; doctor_id: number; patient_id: number; status: string }[]>`
		SELECT * FROM consultations WHERE id = ${consultId} AND status = 'in_session'
	`;
	if (!consult || consult.doctor_id !== fromDoctorId) return { error: 'This consultation is no longer open.' };
	const [target] = await client<
		{ id: number; user_id: number | null; name: string; credentials: string | null; specialty: string; practice: string | null }[]
	>`SELECT * FROM doctors WHERE id = ${toDoctorId}`;
	if (!target) return { error: 'Choose a specialist from the registry.' };
	const [existing] = await client`
		SELECT id FROM referrals
		WHERE source_consult_id = ${consultId} AND to_doctor_id = ${toDoctorId} AND status <> 'completed'
	`;
	if (existing) return { error: 'This clinician is already on the referral list.' };
	const [storedPatient] = await client<{ first_name: string; last_name: string; pid: string; user_id: number | null }[]>`
		SELECT first_name, last_name, pid, user_id FROM patients WHERE id = ${consult.patient_id}
	`;
	const patient = storedPatient ? await presentChart(consult.patient_id, storedPatient) : null;
	const [from] = await client<{ name: string }[]>`SELECT name FROM doctors WHERE id = ${fromDoctorId}`;
	if (!patient || !from) return { error: 'That patient could not be found.' };
	const title = target.credentials ? `${target.name}, ${target.credentials}` : target.name;
	const detail = [target.specialty, target.practice].filter(Boolean).join(' · ');
	const [order] = await client`
		INSERT INTO consultation_orders (consultation_id, kind, title, detail, note)
		VALUES (
			${consultId}, 'referral',
			${await sealText(consult.patient_id, 'title', title)},
			${await sealText(consult.patient_id, 'detail', detail)},
			${await sealText(consult.patient_id, 'note', note)}
		)
		RETURNING id
	`;
	await client`
		INSERT INTO referrals (
			patient_id, from_doctor_id, to_doctor_id, source_consult_id, order_id, note, status, created_at
		) VALUES (
			${consult.patient_id}, ${fromDoctorId}, ${toDoctorId}, ${consultId}, ${order.id},
			${await sealText(consult.patient_id, 'note', note)}, 'incoming', ${nowLocal().stamp}
		)
	`;
	await grantAccess(consult.patient_id, toDoctorId, 'referral');
	const who = `${patient.first_name} ${patient.last_name} (${patient.pid})`;
	const body = note ? `${from.name} referred ${who}. ${note}` : `${from.name} referred ${who} for ${target.specialty}.`;
	await notify(target.user_id, 'Incoming referral', body, consult.patient_id);
	await notify(
		patient.user_id,
		'Specialist added',
		`${target.name} can now view your record because ${from.name} referred you.`,
		consult.patient_id
	);
	return { saved: true as const };
}

export async function startConsultForReferral(referralId: number, doctorId: number) {
	const [referral] = await client<{ id: number; patient_id: number; status: string; follow_consult_id: number | null }[]>`
		SELECT * FROM referrals WHERE id = ${referralId} AND to_doctor_id = ${doctorId}
	`;
	if (!referral) return { error: 'That referral is not on your list.' };
	if (referral.status === 'completed') return { error: 'This referral is already complete.' };
	await grantAccess(referral.patient_id, doctorId, 'referral');
	const [patient] = await client`SELECT pid FROM patients WHERE id = ${referral.patient_id}`;
	if (referral.follow_consult_id) {
		const [existing] = await client`
			SELECT id, status FROM consultations
			WHERE id = ${referral.follow_consult_id} AND doctor_id = ${doctorId}
		`;
		if (existing?.status === 'in_session') return { pid: patient.pid as string };
	}
	const consult = await draftConsult(referral.patient_id, doctorId);
	await client`
		UPDATE referrals SET status = 'in_session', follow_consult_id = ${consult.id}
		WHERE id = ${referralId}
	`;
	return { pid: patient.pid as string };
}

export async function consultForEncounterEdit(patientId: number, encounterId: number, doctorId: number) {
	const [visit] = await client<{
		id: number;
		consultation_id: number | null;
		doctor_name: string;
		findings: string | null;
		occurred_on: Date | string;
	}[]>`
		SELECT id, consultation_id, doctor_name, findings, occurred_on
		FROM encounters
		WHERE id = ${encounterId} AND patient_id = ${patientId}
	`;
	if (!visit) return { error: 'Consultation not found.' as const };
	const opened = await presentChart(patientId, visit);
	const [doctor] = await client<{ name: string }[]>`SELECT name FROM doctors WHERE id = ${doctorId}`;
	if (!doctor || !sameClinician(visit.doctor_name, doctor.name)) {
		return { error: 'Only the doctor who signed this consultation can edit the prescription.' as const };
	}
	if (visit.consultation_id) {
		const [existing] = await client<{ id: number; doctor_id: number; status: string }[]>`
			SELECT id, doctor_id, status FROM consultations WHERE id = ${visit.consultation_id}
		`;
		if (existing?.status === 'signed' && existing.doctor_id === doctorId) return { consultId: existing.id };
		if (existing) return { error: 'Only the doctor who signed this consultation can edit the prescription.' as const };
	}
	const [created] = await client<{ id: number }[]>`
		INSERT INTO consultations (patient_id, doctor_id, code, status, modality, narrative, pharmacy, started_at, edit_copy)
		VALUES (
			${patientId}, ${doctorId}, 'pending', 'signed', 'in_person',
			${await sealText(patientId, 'narrative', opened.findings ?? '')}, NULL, ${opened.occurred_on}, true
		)
		RETURNING id
	`;
	const pid = await patientPid(patientId);
	if (!pid) throw new Error('Patient not found.');
	const code = chartCode('CON', doctorId, pid, created.id);
	await client`UPDATE consultations SET code = ${code}, uid = ${code} WHERE id = ${created.id}`;
	await client`UPDATE encounters SET consultation_id = ${created.id} WHERE id = ${visit.id}`;
	return { consultId: created.id };
}

export async function consultForChart(patientId: number, consultId: number) {
	const [consult] = await client<{ id: number }[]>`
		SELECT * FROM consultations WHERE id = ${consultId} AND patient_id = ${patientId}
	`;
	if (!consult) return null;
	const orders = await client`
		SELECT * FROM consultation_orders WHERE consultation_id = ${consult.id} ORDER BY id
	`;
	const photos = await prescriptionPhotos(consult.id);
	return presentChart(patientId, attach(consult, { orders, photos }));
}

export async function prescriptionPhotoAccess(id: number) {
	const [row] = await client<
		{
			id: number;
			consultation_id: number;
			stored_name: string;
			file_name: string;
			content_type: string;
			patient_id: number;
			doctor_id: number;
			eyes_only: boolean | null;
		}[]
	>`
		SELECT p.id, p.consultation_id, p.stored_name, p.file_name, p.content_type, c.patient_id, c.doctor_id, c.eyes_only
		FROM prescription_photos p
		JOIN consultations c ON c.id = p.consultation_id
		WHERE p.id = ${id}
	`;
	return row ? presentChart(row.patient_id, row) : null;
}

async function consultPrescriptionId(consultId: number, course: string, completesOn: string | null) {
	const [consult] = await client<{ patient_id: number; doctor_id: number; pid: string }[]>`
		SELECT c.patient_id, c.doctor_id, p.pid
		FROM consultations c
		JOIN patients p ON p.id = c.patient_id
		WHERE c.id = ${consultId}
	`;
	if (!consult) return null;
	const code = chartCode('RX', consult.doctor_id, consult.pid, consultId);
	const [existing] = await client<{ id: number }[]>`
		SELECT id FROM prescriptions WHERE patient_id = ${consult.patient_id} AND code = ${code}
	`;
	if (existing) {
		if (completesOn) {
			await client`
				UPDATE prescriptions SET completes_on = COALESCE(completes_on, ${completesOn})
				WHERE id = ${existing.id}
			`;
		}
		return existing.id;
	}
	const [doctor] = await client`SELECT * FROM doctors WHERE id = ${consult.doctor_id}`;
	const { stamp } = nowLocal();
	const [rx] = await client<{ id: number }[]>`
		INSERT INTO prescriptions (
			patient_id, code, prescriber, specialty, facility, pharmacy, ordered_at, status, course_label, completes_on
		)
		VALUES (
			${consult.patient_id}, ${code}, ${doctor.name}, ${doctor.specialty},
			${doctor.location}, NULL, ${stamp}, 'active', ${await sealText(consult.patient_id, 'course_label', course)}, ${completesOn}
		)
		RETURNING id
	`;
	return rx.id;
}

export async function fileSignedMedication(
	consultId: number,
	title: string,
	completesOn: string | null,
	tags: string,
	instruction = ''
) {
	const [consult] = await client<{ patient_id: number; completes_on: Date | string | null }[]>`
		SELECT patient_id, completes_on FROM consultations WHERE id = ${consultId}
	`;
	const completion = completesOn || isoDate(consult?.completes_on) || null;
	const rxId = await consultPrescriptionId(consultId, 'Added after the consultation was signed', completion);
	if (!rxId || !consult) return;
	const [rx] = await client<{ course_label: string | null }[]>`SELECT course_label FROM prescriptions WHERE id = ${rxId}`;
	const opened = rx ? await presentChart(consult.patient_id, rx) : null;
	if (opened?.course_label === 'Photograph of the written prescription') {
		await client`
			UPDATE prescriptions
			SET course_label = ${await sealText(consult.patient_id, 'course_label', 'Signed during consultation')}
			WHERE id = ${rxId}
		`;
	}
	const marks = tagsFrom(tags);
	const noteText = instruction.trim();
	const sig = [marks.frequency, marks.meal, noteText].filter(Boolean).join('. ');
	const scheduleDetail = [marks.meal, noteText].filter(Boolean).join(' · ');
	const [count] = await client<{ count: number }[]>`
		SELECT COUNT(*)::int AS count FROM prescription_items WHERE prescription_id = ${rxId}
	`;
	await client`
		INSERT INTO prescription_items (
			prescription_id, name, form, sig, refills, sort_order, completes_on,
			frequency, schedule_detail
		) VALUES (
			${rxId},
			${await sealText(consult.patient_id, 'name', title)},
			'Oral',
			${await sealText(consult.patient_id, 'sig', sig)},
			${await sealText(consult.patient_id, 'refills', '0')},
			${count.count},
			${completesOn},
			${await sealText(consult.patient_id, 'frequency', marks.frequency || null)},
			${await sealText(consult.patient_id, 'schedule_detail', scheduleDetail || null)}
		)
	`;
}

export async function updateConsultMedication(
	consultId: number,
	orderId: number,
	doctorId: number,
	doctorName: string,
	title: string,
	completesOn: string | null,
	tags: string,
	instruction = ''
) {
	const [stored] = await client<
		{ id: number; kind: string; title: string; patient_id: number; doctor_id: number; status: string }[]
	>`
		SELECT o.id, o.kind, o.title, c.patient_id, c.doctor_id, c.status
		FROM consultation_orders o
		JOIN consultations c ON c.id = o.consultation_id
		WHERE o.id = ${orderId} AND o.consultation_id = ${consultId}
	`;
	if (!stored || stored.doctor_id !== doctorId) return { error: 'That medication is no longer on this prescription.' as const };
	const order = await presentChart(stored.patient_id, stored);
	if (order.kind !== 'medication') return { error: 'That medication is no longer on this prescription.' as const };
	const previous = order.title;
	const noteText = instruction.trim();
	await client`
		UPDATE consultation_orders
		SET title = ${await sealText(stored.patient_id, 'title', title)},
			note = ${noteText ? await sealText(stored.patient_id, 'note', noteText) : null},
			completes_on = ${completesOn},
			tags = ${tags ? await sealText(stored.patient_id, 'tags', tags) : null}
		WHERE id = ${orderId}
	`;
	if (previous !== title) {
		await releaseMedicineUse(doctorId, previous);
		await recordMedicineUse(doctorId, doctorName, title, '');
	}
	if (stored.status === 'signed') await reviseFiledMedication(consultId, previous, title, completesOn, tags, noteText);
	return { saved: true as const };
}

async function reviseFiledMedication(
	consultId: number,
	previousTitle: string,
	title: string,
	completesOn: string | null,
	tags: string,
	instruction = ''
) {
	const [consult] = await client<{ patient_id: number }[]>`
		SELECT patient_id FROM consultations WHERE id = ${consultId}
	`;
	if (!consult) return;
	const code = await chartCodeForConsult('RX', consultId);
	if (!code) return;
	const [rx] = await client<{ id: number }[]>`
		SELECT id FROM prescriptions WHERE patient_id = ${consult.patient_id} AND code = ${code}
	`;
	if (!rx) {
		await fileSignedMedication(consultId, title, completesOn, tags, instruction);
		return;
	}
	const items = await presentChart(
		consult.patient_id,
		await client<{ id: number; name: string }[]>`
			SELECT id, name FROM prescription_items WHERE prescription_id = ${rx.id} ORDER BY id DESC
		`
	);
	const item = items.find((row) => row.name === previousTitle);
	if (!item) {
		await fileSignedMedication(consultId, title, completesOn, tags, instruction);
		return;
	}
	const marks = tagsFrom(tags);
	const noteText = instruction.trim();
	const sig = [marks.frequency, marks.meal, noteText].filter(Boolean).join('. ');
	const scheduleDetail = [marks.meal, noteText].filter(Boolean).join(' · ');
	await client`
		UPDATE prescription_items
		SET name = ${await sealText(consult.patient_id, 'name', title)},
			sig = ${await sealText(consult.patient_id, 'sig', sig)},
			frequency = ${await sealText(consult.patient_id, 'frequency', marks.frequency || null)},
			schedule_detail = ${await sealText(consult.patient_id, 'schedule_detail', scheduleDetail || null)},
			completes_on = ${completesOn}
		WHERE id = ${item.id}
	`;
}

async function pruneFiledPrescription(consultId: number) {
	const [consult] = await client<{ patient_id: number }[]>`
		SELECT patient_id FROM consultations WHERE id = ${consultId}
	`;
	if (!consult) return;
	const code = await chartCodeForConsult('RX', consultId);
	if (!code) return;
	const [rx] = await client<{ id: number }[]>`
		SELECT id FROM prescriptions WHERE patient_id = ${consult.patient_id} AND code = ${code}
	`;
	if (!rx) return;
	const [left] = await client<{ count: number }[]>`
		SELECT COUNT(*)::int AS count FROM prescription_items WHERE prescription_id = ${rx.id}
	`;
	const [photos] = await client<{ count: number }[]>`
		SELECT COUNT(*)::int AS count FROM prescription_photos WHERE consultation_id = ${consultId}
	`;
	if (left.count === 0 && photos.count === 0) {
		await client`DELETE FROM prescriptions WHERE id = ${rx.id}`;
		return;
	}
	if (left.count === 0 && photos.count > 0) {
		await client`
			UPDATE prescriptions
			SET course_label = ${await sealText(consult.patient_id, 'course_label', 'Photograph of the written prescription')}
			WHERE id = ${rx.id}
		`;
	}
}

export async function dropFiledMedication(consultId: number, title: string) {
	const [consult] = await client<{ patient_id: number }[]>`
		SELECT patient_id FROM consultations WHERE id = ${consultId}
	`;
	if (!consult) return;
	const code = await chartCodeForConsult('RX', consultId);
	if (!code) return;
	const [rx] = await client<{ id: number }[]>`
		SELECT id FROM prescriptions WHERE patient_id = ${consult.patient_id} AND code = ${code}
	`;
	if (!rx) return;
	const items = await presentChart(
		consult.patient_id,
		await client<{ id: number; name: string }[]>`
			SELECT id, name FROM prescription_items WHERE prescription_id = ${rx.id} ORDER BY id DESC
		`
	);
	const item = items.find((row) => row.name === title);
	if (item) await client`DELETE FROM prescription_items WHERE id = ${item.id}`;
	await pruneFiledPrescription(consultId);
}

export async function addPrescriptionPhoto(
	consultId: number,
	fileName: string,
	bytes: Buffer,
	ext: string,
	contentType: string
) {
	const [count] = await client<{ count: number }[]>`
		SELECT COUNT(*)::int AS count FROM prescription_photos WHERE consultation_id = ${consultId}
	`;
	if (count.count >= 6) return { error: 'This consultation already has 6 prescription photos.' as const };
	const [owner] = await client<{ patient_id: number }[]>`SELECT patient_id FROM consultations WHERE id = ${consultId}`;
	if (!owner) return { error: 'This consultation is no longer open.' as const };
	const stored = `rx-${consultId}-${Date.now()}.${ext}`;
	await savePrescriptionPhoto(stored, await sealPatientFile(owner.patient_id, bytes));
	await client`
		INSERT INTO prescription_photos (consultation_id, file_name, stored_name, content_type, created_at)
		VALUES (
			${consultId}, ${await sealText(owner.patient_id, 'file_name', fileName)}, ${stored}, ${contentType}, ${nowLocal().stamp}
		)
	`;
	const [consult] = await client<{ status: string; completes_on: Date | string | null }[]>`
		SELECT status, completes_on FROM consultations WHERE id = ${consultId}
	`;
	if (consult?.status === 'signed') {
		await consultPrescriptionId(
			consultId,
			'Photograph of the written prescription',
			isoDate(consult.completes_on) || null
		);
	}
	return { saved: true as const };
}

export async function removePrescriptionPhoto(id: number, consultId: number) {
	const [row] = await client<{ stored_name: string }[]>`
		DELETE FROM prescription_photos
		WHERE id = ${id} AND consultation_id = ${consultId}
		RETURNING stored_name
	`;
	if (!row) return;
	await deletePrescriptionPhoto(row.stored_name);
	const [consult] = await client<{ status: string }[]>`
		SELECT status FROM consultations WHERE id = ${consultId}
	`;
	if (consult?.status === 'signed') await pruneFiledPrescription(consultId);
}

export async function removeConsultOrder(id: number, consultId?: number) {
	const [storedOrder] = await client<{ id: number; kind: string; title: string; consultation_id: number; patient_id: number }[]>`
		SELECT o.id, o.kind, o.title, o.consultation_id, c.patient_id
		FROM consultation_orders o
		JOIN consultations c ON c.id = o.consultation_id
		WHERE o.id = ${id}
	`;
	if (!storedOrder || (consultId != null && storedOrder.consultation_id !== consultId)) return;
	const order = await presentChart(storedOrder.patient_id, storedOrder);
	if (order?.kind === 'referral') {
		const [referral] = await client<
			{
				id: number;
				patient_id: number;
				status: string;
				note: string | null;
				user_id: number | null;
				first_name: string;
				last_name: string;
				pid: string;
				from_name: string;
			}[]
		>`
			SELECT r.id, r.patient_id, r.status, r.note, d.user_id, p.first_name, p.last_name, p.pid, f.name AS from_name
			FROM referrals r
			JOIN doctors d ON d.id = r.to_doctor_id
			JOIN doctors f ON f.id = r.from_doctor_id
			JOIN patients p ON p.id = r.patient_id
			WHERE r.order_id = ${id}
		`;
		if (referral?.status === 'incoming') {
			await client`DELETE FROM referrals WHERE id = ${referral.id}`;
			const openReferral = await presentChart(referral.patient_id, referral);
			const who = `${openReferral.first_name} ${openReferral.last_name} (${openReferral.pid})`;
			await notify(referral.user_id, 'Referral withdrawn', `${referral.from_name} withdrew the referral for ${who}.`, referral.patient_id);
		}
	}
	const vaccinations = await client<{ id: number; proof_name: string | null }[]>`
		DELETE FROM vaccinations WHERE order_id = ${id} AND (status = 'ordered' OR source = 'given')
		RETURNING id, proof_name
	`;
	for (const vaccination of vaccinations) if (vaccination.proof_name) await deleteVaccineProof(vaccination.id);
	try {
		await client`DELETE FROM monitoring_plans WHERE order_id = ${id}`;
	} catch (error) {
		if (!isMissingMonitoringRelation(error)) throw error;
	}
	await client`DELETE FROM patient_tasks WHERE order_id = ${id} AND stored_name IS NULL AND status = 'open'`;
	if (order.kind === 'medication') {
		const [consult] = await client<{ doctor_id: number; status: string }[]>`
			SELECT doctor_id, status FROM consultations WHERE id = ${order.consultation_id}
		`;
		if (consult) {
			await releaseMedicineUse(consult.doctor_id, order.title);
			if (consult.status === 'signed') await dropFiledMedication(order.consultation_id, order.title);
		}
	}
	await client`DELETE FROM consultation_orders WHERE id = ${id}`;
}

function nowLocal() {
	const { date, stamp } = clockNow();
	return { date, stamp };
}

export async function finalizeConsult(
	consultId: number,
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
	>`SELECT * FROM consultations WHERE id = ${consultId}`;
	if (!consult || consult.status !== 'in_session') return;
	await ensureChartLinks(consult.patient_id);
	const [linked] = await client<{ uid: string | null }[]>`SELECT uid FROM consultations WHERE id = ${consultId}`;
	consult.uid = linked?.uid ?? consult.uid;
	const openedConsult = await presentChart(consult.patient_id, consult);
	const orders = await presentChart(
		consult.patient_id,
		await client<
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
		>`SELECT * FROM consultation_orders WHERE consultation_id = ${consultId}`
	);
	const meds = orders.filter((order) => order.kind === 'medication');
	const completion = completesOn || isoDate(consult.completes_on) || null;
	if (completion) {
		await client`UPDATE consultations SET completes_on = ${completion} WHERE id = ${consultId}`;
	}
	const [doctor] = await client<{ name: string; specialty: string; practice: string | null; location: string | null }[]>`
		SELECT * FROM doctors WHERE id = ${consult.doctor_id}
	`;
	const [storedChart] = await client<{ pid: string; insurance_name: string | null; user_id: number | null }[]>`
		SELECT pid, insurance_name, user_id FROM patients WHERE id = ${consult.patient_id}
	`;
	if (!storedChart) throw new Error('Patient not found.');
	const chart = await presentChart(consult.patient_id, storedChart);
	const rxCode = chartCode('RX', Number(consult.doctor_id), chart.pid, Number(consult.id));
	const billCode = chartCode('INV', Number(consult.doctor_id), chart.pid, Number(consult.id));
	const { date, stamp } = nowLocal();
	const [encounter] = await client<{ id: number }[]>`
		INSERT INTO encounters (patient_id, doctor_name, doctor_role, practice, occurred_on, kind, focus, findings, plan, location, status, consultation_id)
		VALUES (
			${consult.patient_id}, ${doctor.name}, ${doctor.specialty}, ${doctor.practice},
			${date}, ${`${doctor.specialty} Consult`},
			${await sealText(consult.patient_id, 'focus', focus)},
			${await sealText(consult.patient_id, 'findings', openedConsult.narrative ?? '')},
			${await sealText(consult.patient_id, 'plan', 'Orders authorized and transmitted.')},
			${doctor.location}, 'finalized', ${consult.id}
		)
		RETURNING id
	`;
	if (meds.length) {
		const [rx] = await client`
			INSERT INTO prescriptions (
				patient_id, code, prescriber, specialty, facility, pharmacy, ordered_at, status, course_label, completes_on
			)
			VALUES (
				${consult.patient_id}, ${rxCode}, ${doctor.name}, ${doctor.specialty},
				${doctor.location}, NULL, ${stamp}, 'active',
				${await sealText(consult.patient_id, 'course_label', 'Signed during consultation')}, ${completion}
			)
			RETURNING id
		`;
		for (const [index, med] of meds.entries()) {
			const marks = tagsFrom(med.tags);
			const noteText = String(med.note ?? '').trim();
			const sig = [marks.frequency, marks.meal, noteText].filter(Boolean).join('. ');
			const scheduleDetail = [marks.meal, noteText].filter(Boolean).join(' · ');
			await client`
				INSERT INTO prescription_items (
					prescription_id, name, form, sig, refills, sort_order, completes_on,
					frequency, schedule_detail
				) VALUES (
					${rx.id},
					${await sealText(consult.patient_id, 'name', med.title)},
					'Oral',
					${await sealText(consult.patient_id, 'sig', sig)},
					${await sealText(consult.patient_id, 'refills', '0')},
					${index},
					${isoDate(med.completes_on) || null},
					${await sealText(consult.patient_id, 'frequency', marks.frequency || null)},
					${await sealText(consult.patient_id, 'schedule_detail', scheduleDetail || null)}
				)
			`;
		}
	} else {
		const [photo] = await client<{ id: number }[]>`
			SELECT id FROM prescription_photos WHERE consultation_id = ${consultId} LIMIT 1
		`;
		if (photo) {
			await consultPrescriptionId(consultId, 'Photograph of the written prescription', completion);
		}
	}
	for (const order of orders.filter((item) => item.kind === 'test')) {
		await client`
			INSERT INTO care_orders (patient_id, consultation_uid, order_uid, kind, title, ordered_by, status, schedule_label, instructions)
			VALUES (
				${consult.patient_id}, ${consult.uid}, ${order.uid}, 'diagnostic',
				${await sealText(consult.patient_id, 'title', order.title)}, ${doctor.name}, ${priorityOf(order.detail) ?? 'Low'},
				${'Ordered ' + formatDate(date)},
				NULL
			)
		`;
	}
	const fee = Math.round(charges.reduce((sum, line) => sum + line.amount, 0) * 100) / 100;
	const [invoice] = await client`
		INSERT INTO invoices (patient_id, code, title, issued_on, due_on, status, insurance_note, patient_due)
		VALUES (
			${consult.patient_id}, ${billCode}, 'Clinic consultation', ${date}, ${addDays(date, 30)},
			'pending', ${chart?.insurance_name ? `Billed to ${chart.insurance_name}` : 'Due from the patient'}, ${fee}
		)
		RETURNING id
	`;
	for (const line of charges) {
		await client`
			INSERT INTO invoice_lines (invoice_id, description, amount)
			VALUES (${invoice.id}, ${line.description}, ${line.amount})
		`;
	}
	const certificate = await issueConsultCertificate(consultId);
	await client`UPDATE consultations SET status = 'signed', ended_at = COALESCE(ended_at, NOW()) WHERE id = ${consultId}`;
	await client`UPDATE referrals SET status = 'completed' WHERE follow_consult_id = ${consultId}`;
	const [photoCount] = await client<{ count: number }[]>`
		SELECT COUNT(*)::int AS count FROM prescription_photos WHERE consultation_id = ${consultId}
	`;
	const summaryExtras = [
		meds.length ? `${meds.length} ${meds.length === 1 ? 'prescription' : 'prescriptions'}` : photoCount.count ? 'a prescription photo' : '',
		certificate ? 'a medical certificate' : ''
	].filter(Boolean);
	const consultBody = summaryExtras.length
		? `${doctor.name} finalized your consultation "${focus}" with ${summaryExtras.join(' and ')}.`
		: `${doctor.name} finalized your consultation "${focus}".`;
	await notify(
		chart.user_id,
		'Consultation finalized',
		consultBody,
		consult.patient_id,
		{
			category: 'consultation_finalized',
			url: encounter?.id ? `/patient/visits/${encounter.id}` : '/patient/history',
			tag: `consult-${consultId}`
		}
	);
	await notify(
		chart.user_id,
		'New invoice issued',
		`${doctor.name} issued invoice ${billCode} (${money(fee)}) for "${focus}".`,
		consult.patient_id,
		{
			category: 'invoice_issued',
			url: '/patient/billing',
			tag: `invoice-${invoice.id}`
		}
	);
	if (certificate) {
		await notify(
			chart.user_id,
			'Medical certificate issued',
			`${doctor.name} issued a medical certificate. Certified rest is ${formatDate(certificate.rest_from)} through ${formatDate(certificate.rest_until)}.`,
			consult.patient_id
		);
	}
	return { medications: meds.length, photos: photoCount.count, certificate: Boolean(certificate) };
}

export async function logVital(
	patientId: number,
	systolic: number,
	diastolic: number,
	heartRate: number,
	source: string,
	recordedAt?: string | null
) {
	const cleaned = (recordedAt ?? '').trim().replace('T', ' ');
	const stamp = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(cleaned)
		? cleaned.length === 16
			? `${cleaned}:00`
			: cleaned.slice(0, 19)
		: nowLocal().stamp;
	await client`
		INSERT INTO vitals (patient_id, recorded_at, systolic, diastolic, heart_rate, source, note)
		VALUES (
			${patientId}, ${stamp},
			${await sealText(patientId, 'systolic', String(systolic))},
			${await sealText(patientId, 'diastolic', String(diastolic))},
			${await sealText(patientId, 'heart_rate', String(heartRate))},
			${source},
			${await sealText(patientId, 'note', 'Logged from the patient portal')}
		)
	`;
}

export async function confirmAppointment(id: number, patientId: number) {
	const [row] = await client<
		{ starts_at: Date | string; doctor_user_id: number | null; first_name: string; last_name: string }[]
	>`
		UPDATE appointments a
		SET status = 'confirmed'
		FROM doctors d, patients p
		WHERE a.id = ${id}
		  AND a.patient_id = ${patientId}
		  AND d.id = a.doctor_id
		  AND p.id = a.patient_id
		RETURNING a.starts_at, d.user_id AS doctor_user_id, p.first_name, p.last_name
	`;
	if (row?.doctor_user_id) {
		const open = await presentChart(patientId, row);
		const when = `${formatLongDate(row.starts_at)} at ${formatTime(row.starts_at)}`;
		await notify(
			row.doctor_user_id,
			'Appointment confirmed',
			`${open.first_name} ${open.last_name} confirmed their visit on ${when}.`,
			patientId,
			{ category: 'appointment_approved', url: '/doctor', tag: `appt-${id}` }
		);
	}
}

export async function payInvoice(id: number, patientId: number, method: string) {
	await client`
		UPDATE invoices
		SET status = 'paid', paid_via = ${method}, paid_on = ${nowLocal().date}
		WHERE id = ${id} AND patient_id = ${patientId} AND status <> 'paid'
	`;
}

export async function requestRefill(patientId: number, prescriptionId: number) {
	await client`
		INSERT INTO refill_requests (patient_id, prescription_id, status)
		VALUES (${patientId}, ${prescriptionId}, 'sent')
	`;
}

export async function addOtc(patientId: number, name: string, detail: string) {
	let [rx] = await client`
		SELECT id FROM prescriptions
		WHERE patient_id = ${patientId} AND code = 'OTC-SELF'
	`;
	if (!rx) {
		[rx] = await client`
		INSERT INTO prescriptions (patient_id, code, prescriber, specialty, facility, pharmacy, ordered_at, status, course_label)
		VALUES (
			${patientId}, 'OTC-SELF', 'Self-reported', 'Patient', 'Home', NULL,
			${nowLocal().stamp}, 'active', ${await sealText(patientId, 'course_label', 'Patient-reported supplement')}
		)
			RETURNING id
		`;
	}
	await client`
		INSERT INTO prescription_items (prescription_id, name, strength, form, sig, schedule_detail, sort_order)
		VALUES (
			${rx.id},
			${await sealText(patientId, 'name', name)},
			${await sealText(patientId, 'strength', detail)},
			'OTC',
			${await sealText(patientId, 'sig', detail)},
			${await sealText(patientId, 'schedule_detail', detail)},
			20
		)
	`;
}

export async function takeDose(id: number, patientId: number) {
	await client`
		UPDATE dose_logs SET status = 'taken' WHERE id = ${id} AND patient_id = ${patientId}
	`;
}

export async function acknowledgeLab(id: number, patientId: number) {
	await client`
		UPDATE labs SET acknowledged = true WHERE id = ${id} AND patient_id = ${patientId}
	`;
}

export async function orderLab(patientId: number, doctorId: number, name: string, facility: string, orderingMd: string) {
	const [lab] = await client<{ id: number }[]>`
		INSERT INTO labs (patient_id, name, category, status, facility, ordering_md, acknowledged)
		VALUES (
			${patientId}, ${await sealText(patientId, 'name', name)},
			${await sealText(patientId, 'category', 'Ordered')}, 'pending', ${facility}, ${orderingMd}, false
		)
		RETURNING id
	`;
	const pid = await patientPid(patientId);
	if (!pid) throw new Error('Patient not found.');
	await client`UPDATE labs SET uid = ${chartCode('LAB', doctorId, pid, lab.id)} WHERE id = ${lab.id}`;
	await ensureChartLinks(patientId);
}

type AccessSource = 'primary' | 'appointment' | 'referral' | 'qr' | 'code' | 'request' | 'registered';

const codeAlphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function normalizeAccessCode(raw: string) {
	const compact = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
	if (compact.length !== 8) return null;
	return `${compact.slice(0, 4)}-${compact.slice(4)}`;
}

export function recordPayload(token: string) {
	return `careos:${token}`;
}

export function tokenFromPayload(raw: string) {
	const match = raw.trim().match(/^careos:([a-f0-9]{48})$/i);
	return match?.[1]?.toLowerCase() ?? null;
}

export async function ensureRecordToken(patientId: number) {
	const [row] = await client<{ record_token: string | null }[]>`
		SELECT record_token FROM patients WHERE id = ${patientId}
	`;
	if (row?.record_token) return row.record_token;
	const value = randomBytes(24).toString('hex');
	await client`
		UPDATE patients SET record_token = ${value}
		WHERE id = ${patientId} AND record_token IS NULL
	`;
	const [again] = await client<{ record_token: string }[]>`
		SELECT record_token FROM patients WHERE id = ${patientId}
	`;
	return again.record_token;
}

export async function accessStatus(patientId: number, doctorId: number) {
	const [row] = await client<{ status: string }[]>`
		SELECT status FROM patient_access
		WHERE patient_id = ${patientId} AND doctor_id = ${doctorId}
	`;
	return row?.status ?? 'none';
}

export async function grantAccess(patientId: number, doctorId: number, source: AccessSource) {
	await client`
		INSERT INTO patient_access (patient_id, doctor_id, status, source, created_at)
		VALUES (${patientId}, ${doctorId}, 'granted', ${source}, ${nowLocal().stamp})
		ON CONFLICT (patient_id, doctor_id)
		DO UPDATE SET status = 'granted', source = EXCLUDED.source
	`;
}

export async function requestChartAccess(patientId: number, doctorId: number) {
	const current = await accessStatus(patientId, doctorId);
	if (current === 'granted' || current === 'pending' || current === 'revoked') return current;
	const [patient] = await client<{ user_id: number | null }[]>`
		SELECT user_id FROM patients WHERE id = ${patientId}
	`;
	if (!patient?.user_id) return 'no_portal' as const;
	await client`
		INSERT INTO patient_access (patient_id, doctor_id, status, source, created_at)
		VALUES (${patientId}, ${doctorId}, 'pending', 'request', ${nowLocal().stamp})
		ON CONFLICT (patient_id, doctor_id)
		DO UPDATE SET status = 'pending', source = 'request', created_at = EXCLUDED.created_at
		WHERE patient_access.status <> 'granted'
	`;
	const [doctor] = await client<{ name: string }[]>`SELECT name FROM doctors WHERE id = ${doctorId}`;
	await notify(
		patient.user_id,
		'Record access request',
		`${doctor?.name ?? 'A clinician'} is asking to open your medical record. Allow or deny this from your home page or My physicians.`,
		patientId,
		{
			category: 'chart_access_requested',
			url: '/patient/physicians#requests',
			tag: `access-req-${doctorId}`
		}
	);
	return 'requested' as const;
}

export async function decideChartAccess(patientId: number, accessId: number, allow: boolean, actor?: string) {
	const [row] = await client<{ doctor_id: number }[]>`
		UPDATE patient_access
		SET status = ${allow ? 'granted' : 'denied'}
		WHERE id = ${accessId} AND patient_id = ${patientId} AND status = 'pending'
		RETURNING doctor_id
	`;
	if (!row) return false;
	const [doctor] = await client<{ user_id: number | null }[]>`
		SELECT user_id FROM doctors WHERE id = ${row.doctor_id}
	`;
	const [patient] = await client<{ first_name: string; last_name: string; pid: string }[]>`
		SELECT first_name, last_name, pid FROM patients WHERE id = ${patientId}
	`;
	const open = await presentChart(patientId, patient);
	const who = `${open.first_name} ${open.last_name} (${open.pid})`;
	const decided = allow ? 'allowed' : 'declined';
	await notify(
		doctor?.user_id ?? null,
		allow ? 'Record access allowed' : 'Record access declined',
		actor ? `${actor} ${decided} access to ${who}'s medical record.` : allow ? `${who} allowed you to open their medical record.` : `${who} declined access to their medical record.`,
		patientId,
		allow
			? {
					category: 'chart_access_approved',
					url: `/doctor/patients/${open.pid}`,
					tag: `access-approved-${patientId}`
				}
			: undefined
	);
	if (actor) {
		const [owner] = await client<{ user_id: number | null }[]>`SELECT user_id FROM patients WHERE id = ${patientId}`;
		await notify(owner?.user_id ?? null, allow ? 'Record access allowed' : 'Record access declined', `${actor} ${decided} a request to open your medical record.`, patientId);
	}
	return true;
}

export async function physiciansFor(patientId: number) {
	return client<{ id: number; name: string; credentials: string; specialty: string; practice: string; status: string }[]>`
		SELECT d.id, d.name, d.credentials, d.specialty, d.practice, a.status
		FROM patient_access a
		JOIN doctors d ON d.id = a.doctor_id
		WHERE a.patient_id = ${patientId} AND a.status IN ('granted', 'revoked')
		ORDER BY d.name
	`;
}

export async function setRecordAccess(patientId: number, doctorId: number, allow: boolean) {
	const [row] = await client<{ doctor_id: number }[]>`
		UPDATE patient_access
		SET status = ${allow ? 'granted' : 'revoked'}
		WHERE patient_id = ${patientId} AND doctor_id = ${doctorId} AND status IN ('granted', 'revoked')
		RETURNING doctor_id
	`;
	if (!row) return { error: 'That clinician is not on your list.' };
	const [doctor] = await client<{ user_id: number | null; name: string }[]>`
		SELECT user_id, name FROM doctors WHERE id = ${doctorId}
	`;
	const [patient] = await client<{ first_name: string; last_name: string; pid: string }[]>`
		SELECT first_name, last_name, pid FROM patients WHERE id = ${patientId}
	`;
	const open = await presentChart(patientId, patient);
	const who = `${open.first_name} ${open.last_name} (${open.pid})`;
	await notify(
		doctor?.user_id ?? null,
		allow ? 'Record access turned on' : 'Record access turned off',
		allow
			? `${who} turned your access to their medical record back on.`
			: `${who} turned off your access to their medical record. Scan their QR code or enter their access code to open it again.`,
		patientId,
		allow
			? {
					category: 'chart_access_approved',
					url: `/doctor/patients/${open.pid}`,
					tag: `access-approved-${patientId}`
				}
			: undefined
	);
	return { ok: true as const, name: doctor?.name ?? 'This clinician' };
}

export async function pendingChartRequests(patientId: number) {
	return client<{ id: number; created_at: Date | string; name: string; credentials: string; specialty: string }[]>`
		SELECT a.id, a.created_at, d.name, d.credentials, d.specialty
		FROM patient_access a
		JOIN doctors d ON d.id = a.doctor_id
		WHERE a.patient_id = ${patientId} AND a.status = 'pending'
		ORDER BY a.created_at DESC
	`;
}

export async function activeAccessCode(patientId: number) {
	const [row] = await client<{ code: string; expires_at: Date | string }[]>`
		SELECT code, expires_at FROM access_codes
		WHERE patient_id = ${patientId}
		  AND used_at IS NULL
		  AND expires_at > ${nowLocal().stamp}
		ORDER BY id DESC
		LIMIT 1
	`;
	return row ?? null;
}

export async function createAccessCode(patientId: number) {
	const stamp = nowLocal().stamp;
	const expires = clockNow(new Date(Date.now() + 24 * 60 * 60 * 1000)).stamp;
	await client`
		UPDATE access_codes SET used_at = ${stamp}
		WHERE patient_id = ${patientId} AND used_at IS NULL
	`;
	for (let attempt = 0; attempt < 5; attempt += 1) {
		const bytes = randomBytes(8);
		let body = '';
		for (const byte of bytes) body += codeAlphabet[byte % codeAlphabet.length];
		const code = `${body.slice(0, 4)}-${body.slice(4)}`;
		try {
			await client`
				INSERT INTO access_codes (patient_id, code, created_at, expires_at)
				VALUES (${patientId}, ${code}, ${stamp}, ${expires})
			`;
			return { code, expires_at: expires };
		} catch (error) {
			if (error && typeof error === 'object' && 'code' in error && error.code === '23505') continue;
			throw error;
		}
	}
	throw new Error('Could not create an access code');
}

async function announceCode(patientId: number, doctorId: number) {
	const [doctor] = await client<{ name: string }[]>`SELECT name FROM doctors WHERE id = ${doctorId}`;
	const [patient] = await client<{ user_id: number | null; pid: string }[]>`
		SELECT user_id, pid FROM patients WHERE id = ${patientId}
	`;
	await notify(
		patient.user_id,
		'Record access granted',
		`${doctor?.name ?? 'A clinician'} used your access code and can now view your full medical history.`,
		patientId
	);
	return patient.pid;
}

export async function redeemAccessCode(doctorId: number, raw: string) {
	const code = normalizeAccessCode(raw);
	if (!code) return { error: 'Enter the 8-character access code.' };
	const stamp = nowLocal().stamp;
	const [row] = await client<{ patient_id: number }[]>`
		UPDATE access_codes
		SET used_at = ${stamp}, used_by = ${doctorId}
		WHERE code = ${code} AND used_at IS NULL AND expires_at > ${stamp}
		RETURNING patient_id
	`;
	if (!row) return { error: 'That access code is not active. Ask the patient for a new one.' };
	await grantAccess(row.patient_id, doctorId, 'code');
	const pid = await announceCode(row.patient_id, doctorId);
	return { pid };
}

export async function redeemRecordToken(doctorId: number, payload: string) {
	const token = tokenFromPayload(payload);
	if (!token) return { error: 'That QR code is not a careOS record.' };
	const [patient] = await client<{ id: number; pid: string; user_id: number | null }[]>`
		SELECT id, pid, user_id FROM patients WHERE record_token = ${token}
	`;
	if (!patient) return { error: 'That QR code is not a careOS record.' };
	const current = await accessStatus(patient.id, doctorId);
	await grantAccess(patient.id, doctorId, 'qr');
	if (current !== 'granted') {
		const [doctor] = await client<{ name: string }[]>`SELECT name FROM doctors WHERE id = ${doctorId}`;
		await notify(
			patient.user_id,
			'Record access granted',
			`${doctor?.name ?? 'A clinician'} scanned your record code and can now view your full medical history.`,
			patient.id
		);
	}
	return { pid: patient.pid };
}

export function shredPatient(patientId: number) {
	return shredPatientRecord(patientId);
}

function isMissingMonitoringRelation(error: unknown) {
	if (!error || typeof error !== 'object') return false;
	const rec = error as { code?: unknown; message?: unknown };
	const code = typeof rec.code === 'string' ? rec.code : '';
	const message = typeof rec.message === 'string' ? rec.message : '';
	return code === '42P01' || /relation "monitoring_(plans|entries)" does not exist/i.test(message);
}

const MISSING_MONITORING_TABLES_MSG =
	'Monitoring tables (monitoring_plans / monitoring_entries) do not exist in this database yet. Run the monitoring SQL script on this database first.';

function hydrateMonitoringPlan(row: Record<string, unknown>): MonitoringPlanRecord | null {
	const formula = parseMonitoringFormula(row.formula);
	if (!formula) return null;
	const startsRaw = row.starts_on_iso ?? row.starts_on;
	const endsRaw = row.ends_on_iso !== undefined ? row.ends_on_iso : row.ends_on;
	return {
		id: Number(row.id),
		patient_id: Number(row.patient_id),
		consultation_id: row.consultation_id == null ? null : Number(row.consultation_id),
		order_id: row.order_id == null ? null : Number(row.order_id),
		task_id: row.task_id == null ? null : Number(row.task_id),
		doctor_id: row.doctor_id == null ? null : Number(row.doctor_id),
		doctor_name: typeof row.doctor_name === 'string' ? row.doctor_name : null,
		consultation_uid: typeof row.consultation_uid === 'string' ? row.consultation_uid : null,
		consultation_code: typeof row.consultation_code === 'string' ? row.consultation_code : null,
		task_uid: typeof row.task_uid === 'string' ? row.task_uid : null,
		order_uid: typeof row.order_uid === 'string' ? row.order_uid : null,
		source: typeof row.source === 'string' ? row.source : 'ordered',
		status: typeof row.status === 'string' ? row.status : 'active',
		title: typeof row.title === 'string' ? row.title : '',
		instructions: typeof row.instructions === 'string' ? row.instructions : null,
		formula,
		starts_on: typeof startsRaw === 'string' ? startsRaw.slice(0, 10) : isoDate(startsRaw as Date | string),
		ends_on:
			endsRaw == null
				? null
				: typeof endsRaw === 'string'
					? endsRaw.slice(0, 10)
					: isoDate(endsRaw as Date | string) || null,
		created_at: row.created_at as Date | string,
		completed_at: (row.completed_at as Date | string | null) ?? null,
		eyes_only: Boolean(row.eyes_only)
	};
}

function hydrateMonitoringEntry(row: Record<string, unknown>): MonitoringEntryRecord {
	const dateRaw = row.recorded_date_iso ?? row.recorded_date;
	const atRaw = row.recorded_at_iso ?? row.recorded_at;
	const recordedDate =
		typeof dateRaw === 'string'
			? dateRaw.slice(0, 10)
			: isoDate(dateRaw as Date | string);
	const recordedAt =
		typeof atRaw === 'string'
			? atRaw
			: (atRaw as Date | string);
	return {
		id: Number(row.id),
		plan_id: Number(row.plan_id),
		patient_id: Number(row.patient_id),
		recorded_at: recordedAt,
		recorded_date: recordedDate,
		slot_id: typeof row.slot_id === 'string' ? row.slot_id : null,
		slot_label: typeof row.slot_label === 'string' ? row.slot_label : null,
		readings: parseMonitoringReadings(row.readings),
		note: typeof row.note === 'string' ? row.note : null,
		created_at: row.created_at as Date | string
	};
}

export async function monitoringPlansForPatient(
	patientId: number,
	options?: { forDoctor?: boolean }
): Promise<MonitoringPlanRecord[]> {
	const forDoctor = Boolean(options?.forDoctor);
	try {
		const rows = await client<Record<string, unknown>[]>`
			SELECT mp.*,
				to_char(mp.starts_on, 'YYYY-MM-DD') AS starts_on_iso,
				to_char(mp.ends_on, 'YYYY-MM-DD') AS ends_on_iso,
				d.name AS doctor_name,
				c.uid AS consultation_uid, c.code AS consultation_code,
				t.uid AS task_uid, o.uid AS order_uid
			FROM monitoring_plans mp
			LEFT JOIN doctors d ON d.id = mp.doctor_id
			LEFT JOIN consultations c ON c.id = mp.consultation_id
			LEFT JOIN patient_tasks t ON t.id = mp.task_id
			LEFT JOIN consultation_orders o ON o.id = mp.order_id
			WHERE mp.patient_id = ${patientId}
			  AND (${!forDoctor} OR NOT COALESCE(mp.eyes_only, false))
			ORDER BY CASE mp.status WHEN 'active' THEN 0 WHEN 'paused' THEN 1 ELSE 2 END, mp.created_at DESC, mp.id DESC
		`;
		const opened = await presentChart(patientId, rows);
		const plans = opened.map(hydrateMonitoringPlan).filter((item): item is MonitoringPlanRecord => item !== null);
		const viewer = currentChartViewer();
		if (!viewer) return plans;
		const index = await doctorSharingIndex();
		return plans.filter((plan) => {
			if (plan.source === 'self') return true;
			const author = findAuthorDoctor(index, { doctorId: plan.doctor_id, doctorName: plan.doctor_name });
			return canSeeDoctorModule(viewer, author, 'treatments');
		});
	} catch (error) {
		if (isMissingMonitoringRelation(error)) return [];
		throw error;
	}
}

export async function monitoringPlanById(
	patientId: number,
	planId: number
): Promise<MonitoringPlanRecord | null> {
	if (!Number.isInteger(planId) || planId <= 0) return null;
	try {
		const [row] = await client<Record<string, unknown>[]>`
			SELECT mp.*,
				to_char(mp.starts_on, 'YYYY-MM-DD') AS starts_on_iso,
				to_char(mp.ends_on, 'YYYY-MM-DD') AS ends_on_iso,
				d.name AS doctor_name,
				c.uid AS consultation_uid, c.code AS consultation_code,
				t.uid AS task_uid, o.uid AS order_uid
			FROM monitoring_plans mp
			LEFT JOIN doctors d ON d.id = mp.doctor_id
			LEFT JOIN consultations c ON c.id = mp.consultation_id
			LEFT JOIN patient_tasks t ON t.id = mp.task_id
			LEFT JOIN consultation_orders o ON o.id = mp.order_id
			WHERE mp.patient_id = ${patientId}
			  AND mp.id = ${planId}
			LIMIT 1
		`;
		if (!row) return null;
		const opened = await presentChart(patientId, row);
		if ((opened as { shredded?: boolean }).shredded) return null;
		const plan = hydrateMonitoringPlan(opened);
		if (!plan) return null;
		if (plan.source !== 'self') {
			const ok = await canViewerSeeDoctorRecord(
				{ doctorId: plan.doctor_id, doctorName: plan.doctor_name },
				'treatments'
			);
			if (!ok) return null;
		}
		return plan;
	} catch (error) {
		if (isMissingMonitoringRelation(error)) return null;
		throw error;
	}
}

export async function monitoringPlansForConsult(consultId: number, patientId: number): Promise<MonitoringPlanRecord[]> {
	try {
		const rows = await client<Record<string, unknown>[]>`
			SELECT mp.*,
				to_char(mp.starts_on, 'YYYY-MM-DD') AS starts_on_iso,
				to_char(mp.ends_on, 'YYYY-MM-DD') AS ends_on_iso,
				d.name AS doctor_name,
				c.uid AS consultation_uid, c.code AS consultation_code,
				t.uid AS task_uid, o.uid AS order_uid
			FROM monitoring_plans mp
			LEFT JOIN doctors d ON d.id = mp.doctor_id
			LEFT JOIN consultations c ON c.id = mp.consultation_id
			LEFT JOIN patient_tasks t ON t.id = mp.task_id
			LEFT JOIN consultation_orders o ON o.id = mp.order_id
			WHERE mp.consultation_id = ${consultId} AND mp.patient_id = ${patientId}
			ORDER BY mp.id
		`;
		const opened = await presentChart(patientId, rows);
		return opened.map(hydrateMonitoringPlan).filter((item): item is MonitoringPlanRecord => item !== null);
	} catch (error) {
		if (isMissingMonitoringRelation(error)) return [];
		throw error;
	}
}

export async function monitoringEntriesForPatient(
	patientId: number,
	planId?: number
): Promise<MonitoringEntryRecord[]> {
	try {
		const rows =
			planId != null
				? await client<Record<string, unknown>[]>`
					SELECT *,
						to_char(recorded_date, 'YYYY-MM-DD') AS recorded_date_iso,
						to_char(recorded_at, 'YYYY-MM-DD HH24:MI:SS') AS recorded_at_iso
					FROM monitoring_entries
					WHERE patient_id = ${patientId} AND plan_id = ${planId}
					ORDER BY recorded_at ASC, id ASC
				`
				: await client<Record<string, unknown>[]>`
					SELECT *,
						to_char(recorded_date, 'YYYY-MM-DD') AS recorded_date_iso,
						to_char(recorded_at, 'YYYY-MM-DD HH24:MI:SS') AS recorded_at_iso
					FROM monitoring_entries
					WHERE patient_id = ${patientId}
					ORDER BY recorded_at ASC, id ASC
				`;
		const opened = await presentChart(patientId, rows);
		return opened.map(hydrateMonitoringEntry);
	} catch (error) {
		if (isMissingMonitoringRelation(error)) return [];
		throw error;
	}
}

export async function orderMonitoringPlan(
	consultId: number,
	input: {
		title: string;
		instructions: string | null;
		startsOn: string;
		endsOn: string | null;
		formula: MonitoringFormula;
	}
) {
	const consult = await openConsult(consultId);
	if (!consult) return { error: 'This consultation is no longer open.' };
	const summary = describeMonitoringPlan(input.formula, input.startsOn, input.endsOn);
	const sealedFormula = JSON.stringify(
		await sealText(consult.patient_id, 'formula', JSON.stringify(input.formula))
	);
	const stamp = nowLocal().stamp;

	try {
		await client.begin(async (sql) => {
			const [order] = await sql<{ id: number }[]>`
				INSERT INTO consultation_orders (consultation_id, kind, title, detail, note, completes_on)
				VALUES (
					${consultId}, 'monitoring',
					${await sealText(consult.patient_id, 'title', input.title)},
					${await sealText(consult.patient_id, 'detail', summary)},
					${input.instructions ? await sealText(consult.patient_id, 'note', input.instructions) : null},
					${input.endsOn}
				)
				RETURNING id
			`;
			const orderUid = chartCode('ORD', consult.doctor_id, consult.pid, order.id);
			await sql`UPDATE consultation_orders SET uid = ${orderUid} WHERE id = ${order.id}`;

			const [task] = await sql<{ id: number }[]>`
				INSERT INTO patient_tasks (patient_id, consultation_id, order_id, order_uid, title, detail, note, status)
				VALUES (
					${consult.patient_id}, ${consultId}, ${order.id}, ${orderUid},
					${await sealText(consult.patient_id, 'title', input.title)},
					${await sealText(consult.patient_id, 'detail', summary)},
					${input.instructions ? await sealText(consult.patient_id, 'note', input.instructions) : null},
					'open'
				)
				RETURNING id
			`;
			await sql`
				UPDATE patient_tasks
				SET uid = ${chartCode('TSK', consult.doctor_id, consult.pid, task.id)}
				WHERE id = ${task.id}
			`;

			await sql`
				INSERT INTO monitoring_plans (
					patient_id, consultation_id, order_id, task_id, doctor_id,
					source, status, title, instructions, formula, starts_on, ends_on, created_at
				) VALUES (
					${consult.patient_id}, ${consultId}, ${order.id}, ${task.id}, ${consult.doctor_id},
					'ordered', 'active',
					${await sealText(consult.patient_id, 'title', input.title)},
					${input.instructions ? await sealText(consult.patient_id, 'instructions', input.instructions) : null},
					${sealedFormula}::jsonb,
					${input.startsOn}, ${input.endsOn}, ${stamp}
				)
			`;
		});
	} catch (error) {
		if (isMissingMonitoringRelation(error)) return { error: MISSING_MONITORING_TABLES_MSG };
		throw error;
	}

	await notify(
		consult.user_id,
		'Monitoring plan ordered',
		`${consult.doctor_name} ordered "${input.title}" (${summary}). It is on your to-do list.`,
		consult.patient_id,
		{ category: 'tasks_assigned', url: '/patient/tasks', tag: `task-monitoring-${consultId}` }
	);
	return { saved: true as const };
}

export async function createSelfMonitoringPlan(
	patientId: number,
	input: {
		title: string;
		instructions: string | null;
		startsOn: string;
		endsOn: string | null;
		formula: MonitoringFormula;
	}
) {
	const summary = describeMonitoringPlan(input.formula, input.startsOn, input.endsOn);
	const sealedFormula = JSON.stringify(
		await sealText(patientId, 'formula', JSON.stringify(input.formula))
	);
	const stamp = nowLocal().stamp;

	try {
		const created = await client.begin(async (sql) => {
			const [task] = await sql<{ id: number }[]>`
				INSERT INTO patient_tasks (patient_id, consultation_id, title, detail, note, status)
				VALUES (
					${patientId}, NULL,
					${await sealText(patientId, 'title', input.title)},
					${await sealText(patientId, 'detail', summary)},
					${input.instructions ? await sealText(patientId, 'note', input.instructions) : null},
					'open'
				)
				RETURNING id
			`;
			const [plan] = await sql<{ id: number }[]>`
				INSERT INTO monitoring_plans (
					patient_id, task_id, source, status, title, instructions,
					formula, starts_on, ends_on, created_at, eyes_only
				) VALUES (
					${patientId}, ${task.id}, 'self', 'active',
					${await sealText(patientId, 'title', input.title)},
					${input.instructions ? await sealText(patientId, 'instructions', input.instructions) : null},
					${sealedFormula}::jsonb,
					${input.startsOn}, ${input.endsOn}, ${stamp}, false
				)
				RETURNING id
			`;
			return { id: plan.id, taskId: task.id };
		});
		return created;
	} catch (error) {
		if (isMissingMonitoringRelation(error)) return { error: MISSING_MONITORING_TABLES_MSG };
		throw error;
	}
}

export async function logMonitoringEntry(
	patientId: number,
	planId: number,
	data: FormData,
	options?: { hidePrivate?: boolean }
) {
	try {
		const [rawPlan] = await client<Record<string, unknown>[]>`
			SELECT *,
				to_char(starts_on, 'YYYY-MM-DD') AS starts_on_iso,
				to_char(ends_on, 'YYYY-MM-DD') AS ends_on_iso
			FROM monitoring_plans
			WHERE id = ${planId} AND patient_id = ${patientId}
		`;
		if (!rawPlan || (options?.hidePrivate && eyesOn(rawPlan.eyes_only))) {
			return { error: 'Monitoring plan not found.' };
		}
		const plan = hydrateMonitoringPlan(await presentChart(patientId, rawPlan));
		if (!plan) return { error: 'This monitoring plan could not be read.' };

		const { date, stamp } = nowLocal();
		const parsed = readMonitoringEntryForm(data, plan.formula, date, stamp);
		if ('error' in parsed) return { error: parsed.error };
		const entry = parsed.value;
		const planStart = isoDate(plan.starts_on);
		const planEnd = isoDate(plan.ends_on);
		if (planStart && entry.recordedDate < planStart) {
			return { error: `Date must be on or after ${formatDate(planStart)} (the task start date).` };
		}
		if (planEnd && entry.recordedDate > planEnd) {
			return { error: `Date must be on or before ${formatDate(planEnd)} (the task end date).` };
		}
		const sealedReadings = JSON.stringify(
			await sealText(patientId, 'readings', JSON.stringify(entry.readings))
		);

		const [saved] = await client<{ id: number }[]>`
			INSERT INTO monitoring_entries (
				plan_id, patient_id, recorded_at, recorded_date, slot_id, slot_label, readings, note, created_at
			) VALUES (
				${plan.id}, ${patientId}, ${entry.recordedAt}, ${entry.recordedDate},
				${entry.slotId},
				${entry.slotLabel ? await sealText(patientId, 'slot_label', entry.slotLabel) : null},
				${sealedReadings}::jsonb,
				${entry.note ? await sealText(patientId, 'note', entry.note) : null},
				${stamp}
			)
			RETURNING id
		`;

		// Keep the patient's vitals feed fresh whenever a BP (+ optional HR) monitoring reading is logged.
		const bpHr = extractBpHrFromEntry(plan.formula, entry.readings);
		if (bpHr) {
			const vitalNote = [entry.slotLabel, entry.note].filter(Boolean).join(' · ') || 'Logged from monitoring plan';
			await client`
				INSERT INTO vitals (patient_id, recorded_at, systolic, diastolic, heart_rate, source, note)
				VALUES (
					${patientId}, ${entry.recordedAt},
					${await sealText(patientId, 'systolic', String(bpHr.systolic))},
					${await sealText(patientId, 'diastolic', String(bpHr.diastolic))},
					${bpHr.heartRate != null ? await sealText(patientId, 'heart_rate', String(bpHr.heartRate)) : null},
					${plan.title.slice(0, 80)},
					${await sealText(patientId, 'note', vitalNote)}
				)
			`;
		}

		return { saved: true as const, id: saved.id, planId: plan.id };
	} catch (error) {
		if (isMissingMonitoringRelation(error)) return { error: MISSING_MONITORING_TABLES_MSG };
		throw error;
	}
}

export async function deleteMonitoringEntry(patientId: number, entryId: number) {
	try {
		const [removed] = await client<{ id: number }[]>`
			DELETE FROM monitoring_entries WHERE id = ${entryId} AND patient_id = ${patientId} RETURNING id
		`;
		return Boolean(removed);
	} catch (error) {
		if (isMissingMonitoringRelation(error)) return false;
		throw error;
	}
}

export async function setMonitoringPlanStatus(
	patientId: number,
	planId: number,
	nextStatus: 'active' | 'paused' | 'completed'
) {
	try {
		const stamp = nowLocal().stamp;
		const [plan] = await client<{ id: number; task_id: number | null }[]>`
			UPDATE monitoring_plans
			SET status = ${nextStatus}, completed_at = ${nextStatus === 'completed' ? stamp : null}
			WHERE id = ${planId} AND patient_id = ${patientId}
			RETURNING id, task_id
		`;
		if (!plan) return false;
		if (plan.task_id) {
			await client`
				UPDATE patient_tasks
				SET status = ${nextStatus === 'completed' ? 'received' : 'open'}
				WHERE id = ${plan.task_id} AND patient_id = ${patientId}
			`;
		}
		return true;
	} catch (error) {
		if (isMissingMonitoringRelation(error)) return false;
		throw error;
	}
}

export async function updateMonitoringPlan(
	patientId: number,
	planId: number,
	input: {
		title: string;
		instructions: string | null;
		startsOn: string;
		endsOn: string | null;
		formula: MonitoringFormula;
	}
) {
	const summary = describeMonitoringPlan(input.formula, input.startsOn, input.endsOn);
	const sealedFormula = JSON.stringify(
		await sealText(patientId, 'formula', JSON.stringify(input.formula))
	);
	try {
		const updated = await client.begin(async (sql) => {
			const [plan] = await sql<{ id: number; task_id: number | null; order_id: number | null }[]>`
				UPDATE monitoring_plans
				SET
					title = ${await sealText(patientId, 'title', input.title)},
					instructions = ${input.instructions ? await sealText(patientId, 'instructions', input.instructions) : null},
					formula = ${sealedFormula}::jsonb,
					starts_on = ${input.startsOn},
					ends_on = ${input.endsOn}
				WHERE id = ${planId} AND patient_id = ${patientId}
				RETURNING id, task_id, order_id
			`;
			if (!plan) return null;
			if (plan.task_id) {
				await sql`
					UPDATE patient_tasks
					SET
						title = ${await sealText(patientId, 'title', input.title)},
						detail = ${await sealText(patientId, 'detail', summary)},
						note = ${input.instructions ? await sealText(patientId, 'note', input.instructions) : null}
					WHERE id = ${plan.task_id} AND patient_id = ${patientId}
				`;
			}
			if (plan.order_id) {
				await sql`
					UPDATE consultation_orders
					SET
						title = ${await sealText(patientId, 'title', input.title)},
						detail = ${await sealText(patientId, 'detail', summary)},
						note = ${input.instructions ? await sealText(patientId, 'note', input.instructions) : null},
						completes_on = ${input.endsOn}
					WHERE id = ${plan.order_id}
				`;
			}
			return plan;
		});
		if (!updated) return { error: 'Monitoring plan not found.' };
		return { saved: true as const, id: updated.id };
	} catch (error) {
		if (isMissingMonitoringRelation(error)) return { error: MISSING_MONITORING_TABLES_MSG };
		throw error;
	}
}

const MONITORING_SYNC_COOLDOWN_MS = 5 * 60 * 1000;
const recentMonitoringSync = new Map<number, number>();

export async function syncMissedMonitoringNotifications(patientId: number, userId: number | null) {
	if (!userId) return;
	const nowMs = Date.now();
	const lastRun = recentMonitoringSync.get(patientId) ?? 0;
	if (nowMs - lastRun < MONITORING_SYNC_COOLDOWN_MS) return;
	recentMonitoringSync.set(patientId, nowMs);
	try {
		const plans = await monitoringPlansForPatient(patientId);
		const activeDaily = plans.filter(
			(plan) => plan.status === 'active' && plan.formula.cadence === 'daily' && plan.formula.slots.length > 0
		);
		if (!activeDaily.length) return;

		const current = clockNow();
		const today = current.date;
		const yesterday = addDays(today, -1);
		const isEvening = current.hour >= 18;
		const checkDays = isEvening ? [yesterday, today] : [yesterday];
		const recentCutoff = clockNow(new Date(Date.now() - 4 * 86_400_000)).stamp;

		const planIds = activeDaily.map((plan) => plan.id);
		const rawEntries = await client<Record<string, unknown>[]>`
			SELECT *,
				to_char(recorded_date, 'YYYY-MM-DD') AS recorded_date_iso,
				to_char(recorded_at, 'YYYY-MM-DD HH24:MI:SS') AS recorded_at_iso
			FROM monitoring_entries
			WHERE patient_id = ${patientId}
			  AND plan_id = ANY(${planIds})
			  AND recorded_date >= ${yesterday}
		`;
		const entries = (await presentChart(patientId, rawEntries)).map(hydrateMonitoringEntry);

		const recentNotes = await presentChart(
			patientId,
			await client<{ title: string }[]>`
				SELECT title FROM notifications
				WHERE user_id = ${userId} AND created_at >= ${recentCutoff}
			`
		);
		const existingTitles = new Set(recentNotes.map((row) => String(row.title ?? '').trim()));

		for (const plan of activeDaily) {
			const planEntries = entries.filter((entry) => entry.plan_id === plan.id);
			const startIso = isoDate(plan.starts_on);
			const endIso = isoDate(plan.ends_on);

			for (const day of checkDays) {
				if (startIso && day < startIso) continue;
				if (endIso && day > endIso) continue;
				const loggedSlots = new Set(
					planEntries.filter((entry) => isoDate(entry.recorded_date) === day).map((entry) => entry.slot_id)
				);
				const missing = plan.formula.slots.filter((slot) => !loggedSlots.has(slot.id));
				if (!missing.length) continue;

				const isTodayEve = day === today;
				const label = formatDate(day);
				const title = isTodayEve
					? `Evening check-in reminder · ${plan.title} (${label})`
					: `Missed session · ${plan.title} (${label})`;
				if (existingTitles.has(title)) continue;

				const slotList = missing.map((slot) => slot.label).join(', ');
				const body = isTodayEve
					? `You have not recorded today's check-in (${slotList}) yet. Open To do to log your reading.`
					: `No reading was recorded on ${label} for: ${slotList}. You can still backfill it or review the gap in My graphs.`;
				await notify(userId, title, body, patientId);
				existingTitles.add(title);
			}
		}
	} catch (error) {
		if (isMissingMonitoringRelation(error)) return;
		console.error('Missed monitoring reminder check failed:', error);
	}
}

export async function completedConsultsByDoctor(patientId: number, doctorId: number) {
	const rows = await client<
		{
			id: number;
			code: string;
			uid: string | null;
			started_at: Date | string;
			narrative: string | null;
			focus: string | null;
		}[]
	>`
		SELECT c.id, c.code, c.uid, c.started_at, c.narrative,
			(SELECT e.focus FROM encounters e WHERE e.consultation_id = c.id ORDER BY e.id DESC LIMIT 1) AS focus
		FROM consultations c
		WHERE c.patient_id = ${patientId}
		  AND c.doctor_id = ${doctorId}
		  AND c.status = 'signed'
		ORDER BY c.started_at DESC, c.id DESC
	`;
	const opened = await presentChart(patientId, rows);
	return opened.map((row) => ({
		id: row.id,
		code: row.uid ?? row.code,
		started_at: row.started_at,
		title:
			row.focus?.trim() ||
			row.narrative?.trim().split('\n')[0]?.slice(0, 80) ||
			'Completed consultation'
	}));
}

export async function linkableSelfMedicines(patientId: number) {
	const [reports, linkedOrders] = await Promise.all([
		presentChart(
			patientId,
			await client<
				{
					id: number;
					kind: string | null;
					title: string;
					occurred_on: Date | string;
					ended_on: Date | string | null;
					meds_taken: string | null;
					detail: string | null;
					eyes_only: boolean | null;
				}[]
			>`
				SELECT id, kind, title, occurred_on, ended_on, meds_taken, detail, eyes_only
				FROM self_reports
				WHERE patient_id = ${patientId}
				  AND NOT COALESCE(eyes_only, false)
				ORDER BY occurred_on DESC, id DESC
			`
		),
		presentChart(
			patientId,
			await client<{ tags: string | null }[]>`
				SELECT o.tags
				FROM consultation_orders o
				JOIN consultations c ON c.id = o.consultation_id
				WHERE c.patient_id = ${patientId} AND o.kind = 'linked_medicine'
			`
		)
	]);

	const linkedReportIds = new Set<number>();
	for (const order of linkedOrders) {
		const match = /^report:(\d+)$/.exec(String(order.tags ?? '').trim());
		if (match) linkedReportIds.add(Number(match[1]));
	}

	return reports
		.filter((report) => {
			if (linkedReportIds.has(report.id)) return false;
			if (report.kind === 'medicine' || report.kind === 'treatment') return true;
			return parseMeds(report.meds_taken).length > 0;
		})
		.map((report) => ({
			id: report.id,
			kind: report.kind === 'treatment' ? 'treatment' : 'medicine',
			title: report.title,
			occurred_on: report.occurred_on,
			ended_on: report.ended_on,
			meds: medsLabel(report.meds_taken),
			detail: report.detail
		}));
}

export async function linkSelfMonitoringToConsult(
	patientId: number,
	doctorId: number,
	planId: number,
	consultId: number
) {
	const [consult] = await client<
		{ id: number; uid: string | null; code: string; doctor_name: string; pid: string; user_id: number | null }[]
	>`
		SELECT c.id, c.uid, c.code, d.name AS doctor_name, p.pid, p.user_id
		FROM consultations c
		JOIN doctors d ON d.id = c.doctor_id
		JOIN patients p ON p.id = c.patient_id
		WHERE c.id = ${consultId}
		  AND c.patient_id = ${patientId}
		  AND c.doctor_id = ${doctorId}
		  AND c.status = 'signed'
	`;
	if (!consult) return { error: 'Choose one of your completed consultations for this patient.' };

	try {
		const [rawPlan] = await client<Record<string, unknown>[]>`
			SELECT * FROM monitoring_plans
			WHERE id = ${planId}
			  AND patient_id = ${patientId}
			  AND NOT COALESCE(eyes_only, false)
		`;
		if (!rawPlan) return { error: 'Self-reported monitoring task not found.' };
		const plan = hydrateMonitoringPlan(await presentChart(patientId, rawPlan));
		if (!plan) return { error: 'Monitoring plan could not be read.' };
		if (plan.consultation_id != null) return { error: 'This monitoring task is already linked to a consultation.' };

		const summary = describeMonitoringPlan(plan.formula, plan.starts_on, plan.ends_on);
		await client.begin(async (sql) => {
			const [order] = await sql<{ id: number }[]>`
				INSERT INTO consultation_orders (consultation_id, kind, title, detail, note, completes_on)
				VALUES (
					${consult.id}, 'monitoring',
					${await sealText(patientId, 'title', plan.title)},
					${await sealText(patientId, 'detail', summary)},
					${plan.instructions ? await sealText(patientId, 'note', plan.instructions) : null},
					${isoDate(plan.ends_on) || null}
				)
				RETURNING id
			`;
			const orderUid = chartCode('ORD', doctorId, consult.pid, order.id);
			await sql`UPDATE consultation_orders SET uid = ${orderUid} WHERE id = ${order.id}`;

			await sql`
				UPDATE monitoring_plans
				SET consultation_id = ${consult.id}, order_id = ${order.id}, doctor_id = ${doctorId}
				WHERE id = ${plan.id} AND patient_id = ${patientId}
			`;

			if (plan.task_id) {
				await sql`
					UPDATE patient_tasks
					SET consultation_id = ${consult.id},
						order_id = ${order.id},
						order_uid = ${orderUid},
						uid = COALESCE(uid, ${chartCode('TSK', doctorId, consult.pid, plan.task_id)})
					WHERE id = ${plan.task_id} AND patient_id = ${patientId}
				`;
			}
		});

		await notify(
			consult.user_id,
			'Monitoring task linked to consultation',
			`${consult.doctor_name} linked "${plan.title}" to consultation ${consult.uid ?? consult.code}.`,
			patientId
		);
		return { linked: true as const };
	} catch (error) {
		if (isMissingMonitoringRelation(error)) return { error: MISSING_MONITORING_TABLES_MSG };
		throw error;
	}
}

export async function linkSelfMedicineToConsult(
	patientId: number,
	doctorId: number,
	reportId: number,
	consultId: number
) {
	const [consult] = await client<
		{ id: number; uid: string | null; code: string; doctor_name: string; pid: string; user_id: number | null }[]
	>`
		SELECT c.id, c.uid, c.code, d.name AS doctor_name, p.pid, p.user_id
		FROM consultations c
		JOIN doctors d ON d.id = c.doctor_id
		JOIN patients p ON p.id = c.patient_id
		WHERE c.id = ${consultId}
		  AND c.patient_id = ${patientId}
		  AND c.doctor_id = ${doctorId}
		  AND c.status = 'signed'
	`;
	if (!consult) return { error: 'Choose one of your completed consultations for this patient.' };

	const [storedReport] = await client<
		{
			id: number;
			kind: string | null;
			title: string;
			ended_on: Date | string | null;
			meds_taken: string | null;
			detail: string | null;
			eyes_only: boolean | null;
		}[]
	>`
		SELECT id, kind, title, ended_on, meds_taken, detail, eyes_only
		FROM self_reports
		WHERE id = ${reportId} AND patient_id = ${patientId} AND NOT COALESCE(eyes_only, false)
	`;
	if (!storedReport) return { error: 'Self-reported medicine or treatment not found.' };
	const report = await presentChart(patientId, storedReport);

	const existing = await presentChart(
		patientId,
		await client<{ tags: string | null }[]>`
			SELECT tags FROM consultation_orders
			WHERE consultation_id = ${consult.id} AND kind = 'linked_medicine'
		`
	);
	const tagValue = `report:${report.id}`;
	if (existing.some((row) => String(row.tags ?? '').trim() === tagValue)) {
		return { error: 'This self-reported item is already linked to that consultation.' };
	}

	const detailText =
		medsLabel(report.meds_taken) ||
		(report.kind === 'treatment' ? 'Self-reported treatment' : 'Self-reported medicine');

	const [order] = await client<{ id: number }[]>`
		INSERT INTO consultation_orders (consultation_id, kind, title, detail, note, tags, completes_on)
		VALUES (
			${consult.id}, 'linked_medicine',
			${await sealText(patientId, 'title', report.title)},
			${await sealText(patientId, 'detail', detailText)},
			${report.detail ? await sealText(patientId, 'note', report.detail) : null},
			${await sealText(patientId, 'tags', tagValue)},
			${isoDate(report.ended_on) || null}
		)
		RETURNING id
	`;
	const orderUid = chartCode('ORD', doctorId, consult.pid, order.id);
	await client`UPDATE consultation_orders SET uid = ${orderUid} WHERE id = ${order.id}`;

	await notify(
		consult.user_id,
		'Self-reported medicine linked',
		`${consult.doctor_name} linked "${report.title}" to consultation ${consult.uid ?? consult.code}.`,
		patientId
	);
	return { linked: true as const };
}

export async function deleteSelfReport(patientId: number, reportId: number) {
	const [owned] = await client<{ id: number }[]>`
		SELECT id FROM self_reports
		WHERE id = ${reportId} AND patient_id = ${patientId}
	`;
	if (!owned) return false;
	const files = await client<{ stored_name: string }[]>`
		SELECT stored_name FROM self_report_files WHERE report_id = ${reportId}
	`;
	await client`DELETE FROM self_report_files WHERE report_id = ${reportId}`;
	await client`DELETE FROM self_report_edits WHERE report_id = ${reportId}`;
	await client`DELETE FROM self_report_alerts WHERE report_id = ${reportId}`;
	await client`DELETE FROM vitals WHERE patient_id = ${patientId} AND source = ${`self-report:${reportId}`}`;
	await client`DELETE FROM self_reports WHERE id = ${reportId} AND patient_id = ${patientId}`;
	for (const file of files) {
		await deleteReportFile(file.stored_name).catch(() => undefined);
	}
	return true;
}

export async function deleteSelfVaccination(patientId: number, vaccinationId: number) {
	const [row] = await client<{ id: number; proof_name: string | null }[]>`
		DELETE FROM vaccinations
		WHERE id = ${vaccinationId} AND patient_id = ${patientId} AND source = 'self'
		RETURNING id, proof_name
	`;
	if (!row) return false;
	if (row.proof_name) {
		await deleteVaccineProof(row.id).catch(() => undefined);
	}
	return true;
}

export async function deleteSelfMonitoringPlan(patientId: number, planId: number) {
	const [owned] = await client<{ id: number }[]>`
		SELECT id FROM monitoring_plans
		WHERE id = ${planId} AND patient_id = ${patientId} AND source = 'self'
	`;
	if (!owned) return false;
	await client`DELETE FROM monitoring_entries WHERE plan_id = ${planId} AND patient_id = ${patientId}`;
	await client`DELETE FROM patient_tasks WHERE monitoring_plan_id = ${planId} AND patient_id = ${patientId}`;
	await client`DELETE FROM monitoring_plans WHERE id = ${planId} AND patient_id = ${patientId} AND source = 'self'`;
	return true;
}

export async function deleteSelfPrescription(patientId: number, prescriptionId: number) {
	const [order] = await client<{ id: number; code: string; prescriber: string }[]>`
		SELECT id, code, prescriber FROM prescriptions
		WHERE id = ${prescriptionId} AND patient_id = ${patientId}
	`;
	if (!order) return false;
	const opened = await presentChart(patientId, order);
	if (opened.code !== 'OTC-SELF' && opened.prescriber !== 'Self-reported') return false;
	await client`
		DELETE FROM prescription_item_notes
		WHERE item_id IN (SELECT id FROM prescription_items WHERE prescription_id = ${prescriptionId})
	`;
	await client`DELETE FROM prescription_items WHERE prescription_id = ${prescriptionId}`;
	await client`DELETE FROM prescriptions WHERE id = ${prescriptionId} AND patient_id = ${patientId}`;
	return true;
}

export async function deleteSelfPrescriptionItem(patientId: number, itemId: number) {
	const [item] = await client<{ id: number; prescription_id: number; code: string; prescriber: string }[]>`
		SELECT i.id, i.prescription_id, p.code, p.prescriber
		FROM prescription_items i
		JOIN prescriptions p ON p.id = i.prescription_id
		WHERE i.id = ${itemId} AND p.patient_id = ${patientId}
	`;
	if (!item) return false;
	const opened = await presentChart(patientId, item);
	if (opened.code !== 'OTC-SELF' && opened.prescriber !== 'Self-reported') return false;
	await client`DELETE FROM prescription_item_notes WHERE item_id = ${itemId}`;
	await client`DELETE FROM prescription_items WHERE id = ${itemId}`;
	const [left] = await client<{ id: number }[]>`
		SELECT id FROM prescription_items WHERE prescription_id = ${item.prescription_id} LIMIT 1
	`;
	if (!left) {
		await client`DELETE FROM prescriptions WHERE id = ${item.prescription_id} AND patient_id = ${patientId}`;
	}
	return true;
}

export async function deleteSelfVital(patientId: number, vitalId: number) {
	const [row] = await client<{ id: number; source: string | null }[]>`
		SELECT id, source FROM vitals
		WHERE id = ${vitalId} AND patient_id = ${patientId}
	`;
	if (!row) return false;
	const opened = await presentChart(patientId, row);
	const src = String(opened.source ?? '').trim().toLowerCase();
	if (src && src !== 'self-reported' && src !== 'patient portal') return false;
	await client`DELETE FROM vitals WHERE id = ${vitalId} AND patient_id = ${patientId}`;
	return true;
}
