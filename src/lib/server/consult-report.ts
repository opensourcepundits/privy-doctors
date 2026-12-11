import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { formatDate, isoDate, restDays } from '#lib/format';
import {
	chartCodeForConsult,
	patientByPid,
	prescriptionPhotoBytes,
	visitByConsult,
	visitByEncounter,
	type PatientRow,
	type VisitRecord
} from '#lib/server/clinic';
import { openPatientFile, presentChart } from './chart-crypto';
import { client } from './db';
import { isSoloMode } from './solo-mode';
import { readTaskPdf, sniffDocument } from './uploads';
import type { ConsultationReport, ReportDocument, ReportItem, ReportLine, ReportPhoto, ReportPrescription } from '#lib/server/consult-pdf';

type Clinician = {
	id: number;
	name: string;
	credentials: string;
	specialty: string;
	npi: string | null;
	practice: string;
	location: string;
	phone: string | null;
};

function text(value: unknown) {
	if (typeof value === 'string') return value.trim();
	if (typeof value === 'number' && Number.isFinite(value)) return String(value);
	return '';
}

function recordOf(value: unknown) {
	return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function when(value: unknown): Date | string | null {
	if (value instanceof Date || typeof value === 'string') return value;
	return null;
}

function amount(value: unknown) {
	if (typeof value === 'number' && Number.isFinite(value)) return value;
	if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value);
	return null;
}

function strings(value: unknown) {
	if (!Array.isArray(value)) return [];
	return value.map((item) => text(item)).filter(Boolean);
}

function fileName(patient: PatientRow, code: string, id: number) {
	const raw = `${patient.last_name}-${patient.first_name}-${code || `visit-${id}`}-report`;
	const ascii = raw
		.normalize('NFKD')
		.replace(/[\u0300-\u036f]/g, '')
		.replace(/[^A-Za-z0-9._-]+/g, '-')
		.replace(/-+/g, '-')
		.replace(/^-|-$/g, '');
	return `${ascii || 'consultation-report'}.pdf`;
}

function insuranceOf(patient: PatientRow) {
	return [patient.insurance_name, patient.insurance_group ? `Group ${patient.insurance_group}` : '', patient.insurance_member ? `Member ${patient.insurance_member}` : '']
		.filter(Boolean)
		.join(' · ');
}

function surgeriesOf(value: unknown) {
	if (!Array.isArray(value)) return [];
	return value.flatMap((item) => {
		const row = recordOf(item);
		const name = text(row.name);
		if (!name) return [];
		return [{ year: text(row.year), name }];
	});
}

function itemsOf(value: unknown): ReportItem[] {
	if (!Array.isArray(value)) return [];
	return value.map((item) => {
		const row = recordOf(item);
		return {
			name: text(row.name),
			strength: text(row.strength),
			form: text(row.form),
			route: text(row.route),
			frequency: text(row.frequency),
			sig: text(row.sig),
			quantity: amount(row.quantity),
			supply: text(row.supply_label),
			refills: text(row.refills),
			completesOn: when(row.completes_on),
			scheduleDetail: text(row.schedule_detail)
		};
	});
}

function prescriptionsOf(record: VisitRecord): ReportPrescription[] {
	return record.prescriptions.map((order) => {
		const row = recordOf(order);
		return {
			code: text(row.code),
			orderedAt: when(row.ordered_at),
			status: text(row.status),
			completesOn: when(row.completes_on),
			prescriber: text(row.prescriber),
			specialty: text(row.specialty),
			facility: text(row.facility),
			pharmacy: text(row.pharmacy),
			course: text(row.course_label),
			authThrough: text(row.auth_through),
			items: itemsOf(row.items)
		};
	});
}

function certificateOf(record: VisitRecord): ConsultationReport['certificate'] {
	const certificate = record.certificates.find((item) => item.status === 'issued') ?? null;
	if (!certificate) return null;
	const restFrom = isoDate(certificate.rest_from);
	const restUntil = isoDate(certificate.rest_until);
	return {
		code: certificate.code ?? '',
		reason: certificate.reason,
		restFrom: certificate.rest_from,
		restUntil: certificate.rest_until,
		issuedOn: certificate.issued_on,
		days: restDays(restFrom, restUntil)
	};
}

function orderLine(order: VisitRecord['orders'][number]): ReportLine {
	return {
		title: order.title,
		detail: order.detail ?? '',
		note: order.note ?? '',
		meta: order.completes_on ? `Completes ${formatDate(order.completes_on)}` : ''
	};
}

function taskLine(task: VisitRecord['tasks'][number]): ReportLine {
	return {
		title: task.title,
		detail: task.detail ?? '',
		note: task.note ?? '',
		meta: task.status ? task.status.replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase()) : ''
	};
}

function recordDiskPath(stored: string | null) {
	if (!stored) return null;
	let relative = stored.trim();
	if (relative.startsWith('/records/')) relative = relative.slice('/records/'.length);
	relative = relative.replace(/^PID-/i, 'pid-');
	if (!/^pid-\d+\/[A-Za-z0-9._-]+$/.test(relative)) return null;
	return join(process.cwd(), 'static', 'records', relative);
}

async function readRecordFile(stored: string | null) {
	const path = recordDiskPath(stored);
	if (!path) return null;
	try {
		return await readFile(path);
	} catch {
		return null;
	}
}

function keepFile(name: string, bytes: Buffer, images: ReportPhoto[], documents: ReportDocument[]) {
	if (bytes.subarray(0, 5).toString('utf8') === '%PDF-') {
		documents.push({ name, bytes: new Uint8Array(bytes) });
		return;
	}
	const kind = sniffDocument(bytes);
	if (kind?.ext === 'jpg' || kind?.ext === 'png') {
		images.push({ name, type: kind.type, bytes: new Uint8Array(bytes) });
	}
}

async function attachLinked(report: ConsultationReport, patientId: number, consultId: number | null, record: VisitRecord) {
	const images = await photosOf(record);
	const documents: ReportDocument[] = [];
	report.photos = images;
	report.documents = documents;
	if (!consultId) return;
	const [consult] = await client<{ uid: string | null; started_at: Date | string }[]>`
		SELECT uid, started_at FROM consultations WHERE id = ${consultId} AND patient_id = ${patientId}
	`;
	if (!consult) return;
	const tasks = await presentChart(
		patientId,
		await client<{ id: number; file_name: string | null }[]>`
			SELECT id, file_name FROM patient_tasks
			WHERE patient_id = ${patientId} AND consultation_id = ${consultId} AND stored_name IS NOT NULL
		`
	);
	for (const task of tasks) {
		try {
			const stored = await readTaskPdf(task.id);
			const opened = await openPatientFile(patientId, stored);
			if (opened) keepFile(task.file_name || 'Result', opened, images, documents);
		} catch {
			/* The upload is already gone. */
		}
	}
	if (consult.uid) {
		const labs = await presentChart(
			patientId,
			await client<{ name: string; report_path: string | null }[]>`
				SELECT name, report_path FROM labs
				WHERE patient_id = ${patientId} AND consultation_uid = ${consult.uid} AND report_path IS NOT NULL
			`
		);
		for (const lab of labs) {
			const bytes = await readRecordFile(lab.report_path);
			if (bytes) keepFile(lab.name || 'Lab report', bytes, images, documents);
		}
	}
	const orders = await presentChart(
		patientId,
		await client<{ title: string }[]>`
			SELECT title FROM consultation_orders WHERE consultation_id = ${consultId} AND kind = 'test'
		`
	);
	const titles = orders.map((order) => order.title.trim().toLowerCase()).filter(Boolean);
	const day = isoDate(consult.started_at);
	const studies = await presentChart(
		patientId,
		await client<{ title: string; performed_on: Date | string | null; image_path: string | null; report_path: string | null }[]>`
			SELECT title, performed_on, image_path, report_path FROM imaging_studies WHERE patient_id = ${patientId}
		`
	);
	for (const study of studies) {
		const title = study.title.trim().toLowerCase();
		const sameDay = Boolean(day) && isoDate(study.performed_on) === day;
		const named = titles.some((item) => item === title || title.includes(item) || item.includes(title));
		if (!sameDay && !named) continue;
		for (const path of [study.image_path, study.report_path]) {
			const bytes = await readRecordFile(path);
			if (bytes) keepFile(study.title || 'Scan', bytes, images, documents);
		}
	}
}

async function photosOf(record: VisitRecord) {
	return Promise.all(
		record.photos.map(async (photo) => {
			let bytes: Buffer | null = null;
			try {
				bytes = await prescriptionPhotoBytes(photo.id);
			} catch {
				bytes = null;
			}
			return {
				name: photo.file_name,
				type: photo.content_type,
				bytes: bytes ? new Uint8Array(bytes) : null
			};
		})
	);
}

function reportFrom(
	patient: PatientRow,
	clinician: Clinician,
	record: VisitRecord,
	extra: { pharmacy: string; completesOn: Date | string | null; filename: string; timed: boolean }
): ConsultationReport {
	const medications = record.prescriptions.length ? [] : record.orders.filter((order) => order.kind === 'medication').map(orderLine);
	return {
		filename: extra.filename,
		timed: extra.timed,
		generatedAt: new Date(),
		patient: {
			name: `${patient.first_name} ${patient.last_name}`.trim(),
			pid: patient.pid,
			dob: patient.dob,
			sex: patient.sex,
			bloodType: patient.blood_type ?? '',
			phone: patient.phone ?? '',
			allergies: strings(patient.allergies),
			conditions: strings(patient.conditions),
			surgeries: surgeriesOf(patient.surgeries),
			insurance: insuranceOf(patient)
		},
		clinician: {
			name: clinician.name,
			credentials: clinician.credentials,
			specialty: clinician.specialty,
			npi: clinician.npi ?? '',
			practice: record.practice || clinician.practice,
			location: record.location || clinician.location,
			phone: clinician.phone ?? ''
		},
		visit: {
			when: record.when,
			status: record.status,
			code: record.code,
			modality: record.modality,
			kind: record.kind,
			focus: record.focus,
			findings: record.findings,
			plan: record.plan,
			narrative: record.narrative,
			pharmacy: extra.pharmacy,
			completesOn: extra.completesOn,
			doctor: record.doctor,
			role: record.role,
			practice: record.practice,
			location: record.location
		},
		entries: record.entries.map((entry) => ({
			kind: entry.kind,
			label: entry.label,
			detail: entry.detail ?? ''
		})),
		prescriptions: prescriptionsOf(record),
		medications,
		tests: record.orders.filter((order) => order.kind === 'test').map(orderLine),
		referralOrders: isSoloMode() ? [] : record.orders.filter((order) => order.kind === 'referral').map(orderLine),
		vaccines: record.orders.filter((order) => order.kind === 'vaccine').map(orderLine),
		otherOrders: record.orders.filter((order) => !['medication', 'test', 'referral', 'vaccine', 'linked_medicine'].includes(order.kind)).map(orderLine),
		tasks: record.tasks.map(taskLine),
		referrals: isSoloMode()
			? []
			: record.referrals.map((referral) => ({
					fromName: [referral.from_name, referral.from_credentials].filter(Boolean).join(', '),
					toName: referral.to_name,
					toSpecialty: referral.to_specialty,
					toCredentials: referral.to_credentials,
					status: referral.status,
					createdAt: referral.created_at,
					note: referral.note ?? ''
				})),
		photos: [],
		documents: [],
		certificate: certificateOf(record),
		bill: null
	};
}

async function billFor(patientId: number, consultId: number | null) {
	if (!consultId) return null;
	const code = await chartCodeForConsult('INV', consultId);
	if (!code) return null;
	const [invoice] = await client<
		{
			id: number;
			code: string;
			due_on: Date | string | null;
			insurance_note: string | null;
			patient_due: string | number;
		}[]
	>`
		SELECT id, code, due_on, insurance_note, patient_due
		FROM invoices
		WHERE patient_id = ${patientId} AND code = ${code}
		ORDER BY id DESC
		LIMIT 1
	`;
	if (!invoice) return null;
	const rows = await client<{ description: string; amount: string | number }[]>`
		SELECT description, amount FROM invoice_lines WHERE invoice_id = ${invoice.id} ORDER BY id
	`;
	const lines = rows.flatMap((row) => {
		const value = amount(row.amount);
		if (value == null) return [];
		return [{ description: text(row.description) || 'Charge', amount: value }];
	});
	const due = amount(invoice.patient_due);
	return {
		code: invoice.code,
		dueOn: invoice.due_on,
		note: text(invoice.insurance_note),
		total: due ?? lines.reduce((sum, line) => sum + line.amount, 0),
		lines
	};
}

export async function loadPatientVisitReport(
	patientId: number,
	encounterId: number,
	options?: { hidePrivate?: boolean; redactIdentity?: boolean }
): Promise<ConsultationReport | null> {
	if (!Number.isInteger(encounterId) || encounterId <= 0) return null;
	const [owned] = await client<{ id: number; pid: string; consultation_id: number | null }[]>`
		SELECT e.id, p.pid, e.consultation_id
		FROM encounters e
		JOIN patients p ON p.id = e.patient_id
		WHERE e.id = ${encounterId} AND e.patient_id = ${patientId}
	`;
	if (!owned) return null;
	const [patient, record] = await Promise.all([
		patientByPid(owned.pid),
		visitByEncounter(
			patientId,
			encounterId,
			0,
			owned.pid,
			options?.hidePrivate ? { hidePrivate: true } : undefined
		)
	]);
	if (!patient || !record) return null;
	let clinician: Clinician = {
		id: 0,
		name: record.doctor,
		credentials: '',
		specialty: record.role,
		npi: null,
		practice: record.practice,
		location: record.location,
		phone: null
	};
	let pharmacy = '';
	let completesOn: Date | string | null = null;
	if (owned.consultation_id) {
		const [stored] = await client<
			{
				doctor_id: number;
				name: string;
				credentials: string | null;
				specialty: string | null;
				npi: string | null;
				practice: string | null;
				location: string | null;
				phone: string | null;
				pharmacy: string | null;
				completes_on: Date | string | null;
			}[]
		>`
			SELECT d.id AS doctor_id, d.name, d.credentials, d.specialty, d.npi, d.practice, d.location, d.phone,
				c.pharmacy, c.completes_on
			FROM consultations c
			JOIN doctors d ON d.id = c.doctor_id
			WHERE c.id = ${owned.consultation_id} AND c.patient_id = ${patientId}
		`;
		if (stored) {
			const consult = await presentChart(patientId, stored);
			clinician = {
				id: consult.doctor_id,
				name: consult.name,
				credentials: consult.credentials ?? '',
				specialty: consult.specialty ?? '',
				npi: consult.npi,
				practice: consult.practice ?? '',
				location: consult.location ?? '',
				phone: consult.phone
			};
			pharmacy = consult.pharmacy ?? '';
			completesOn = consult.completes_on;
		}
	}
	const report = reportFrom(patient, clinician, record, {
		pharmacy,
		completesOn,
		filename: fileName(patient, record.code, owned.id),
		timed: Boolean(owned.consultation_id)
	});
	await attachLinked(report, patientId, owned.consultation_id, record);
	if (options?.redactIdentity) {
		report.patient.dob = null;
		report.patient.sex = '';
		report.patient.phone = '';
		report.patient.insurance = '';
		report.patient.surgeries = surgeriesOf(
			(patient.surgeries ?? []).filter((item: { eyes_only?: unknown }) => !item.eyes_only)
		);
		report.bill = null;
	} else {
		report.bill = await billFor(patientId, owned.consultation_id);
	}
	return report;
}

export async function loadConsultationReport(clinician: Clinician, kind: string, rawId: string): Promise<ConsultationReport | null> {
	const id = Number(rawId);
	if (!Number.isInteger(id) || id <= 0) return null;
	if (kind === 'consult') return consultReport(clinician, id);
	if (kind === 'encounter') return encounterReport(clinician, id);
	return null;
}

async function consultReport(clinician: Clinician, id: number) {
	const [owned] = await client<
		{ id: number; patient_id: number; pid: string; pharmacy: string | null; completes_on: Date | string | null }[]
	>`
		SELECT c.id, c.patient_id, p.pid, c.pharmacy, c.completes_on
		FROM consultations c
		JOIN patients p ON p.id = c.patient_id
		WHERE c.id = ${id}
		  AND c.doctor_id = ${clinician.id}
		  AND c.status = 'signed'
		  AND c.edit_copy = false
		  AND (
			${isSoloMode()}
			OR EXISTS (
				SELECT 1 FROM patient_access a
				WHERE a.patient_id = c.patient_id AND a.doctor_id = ${clinician.id} AND a.status = 'granted'
			)
		  )
	`;
	if (!owned) return null;
	const [patient, record] = await Promise.all([
		client<PatientRow[]>`SELECT * FROM patients WHERE id = ${owned.patient_id}`.then((rows) => rows[0] ?? null),
		visitByConsult(owned.patient_id, owned.id, clinician.id, owned.pid)
	]);
	if (!patient || !record) return null;
	const report = reportFrom(patient, clinician, record, {
		pharmacy: owned.pharmacy ?? '',
		completesOn: owned.completes_on,
		filename: fileName(patient, record.code, owned.id),
		timed: true
	});
	await attachLinked(report, owned.patient_id, owned.id, record);
	report.bill = await billFor(owned.patient_id, owned.id);
	return report;
}

async function encounterReport(clinician: Clinician, id: number) {
	const [owned] = await client<{ id: number; patient_id: number; pid: string; consultation_id: number | null }[]>`
		SELECT e.id, e.patient_id, p.pid, e.consultation_id
		FROM encounters e
		JOIN patients p ON p.id = e.patient_id
		JOIN doctors d ON d.id = ${clinician.id}
		WHERE e.id = ${id}
		  AND e.doctor_name ILIKE d.name || '%'
		  AND (
			e.consultation_id IS NULL
			OR NOT EXISTS (
				SELECT 1 FROM consultations c
				WHERE c.id = e.consultation_id
				  AND c.doctor_id = ${clinician.id}
				  AND c.status = 'signed'
				  AND c.edit_copy = false
			)
		  )
		  AND (
			${isSoloMode()}
			OR EXISTS (
				SELECT 1 FROM patient_access a
				WHERE a.patient_id = e.patient_id AND a.doctor_id = ${clinician.id} AND a.status = 'granted'
			)
		  )
	`;
	if (!owned) return null;
	const patient = await patientByPid(owned.pid);
	const record = await visitByEncounter(owned.patient_id, owned.id, clinician.id, owned.pid);
	if (!patient || !record) return null;
	let pharmacy = '';
	let completesOn: Date | string | null = null;
	if (owned.consultation_id) {
		const [consult] = await client<{ pharmacy: string | null; completes_on: Date | string | null }[]>`
			SELECT pharmacy, completes_on FROM consultations WHERE id = ${owned.consultation_id}
		`;
		pharmacy = consult?.pharmacy ?? '';
		completesOn = consult?.completes_on ?? null;
	}
	const report = reportFrom(patient, clinician, record, {
		pharmacy,
		completesOn,
		filename: fileName(patient, record.code, owned.id),
		timed: false
	});
	await attachLinked(report, owned.patient_id, owned.consultation_id, record);
	report.bill = await billFor(owned.patient_id, owned.consultation_id);
	return report;
}
