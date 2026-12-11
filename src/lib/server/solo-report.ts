import { formatDate, isoDate, restDays } from '#lib/format';
import type {
	ConsultationReport,
	ReportItem,
	ReportLine,
	ReportPrescription
} from '#lib/server/consult-pdf';
import type { VisitRecord } from '#lib/server/clinic';
import { client } from './db';
import {
	soloPatientById,
	soloPrescriptionPhotoForDoctor,
	soloVisitByConsult,
	soloVisitByEncounter,
	type DrOnlyPatient
} from './solo';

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

function fileName(patient: DrOnlyPatient, code: string, id: number) {
	const raw = `${patient.last_name}-${patient.first_name}-${code || `visit-${id}`}-report`;
	const ascii = raw
		.normalize('NFKD')
		.replace(/[\u0300-\u036f]/g, '')
		.replace(/[^A-Za-z0-9._-]+/g, '-')
		.replace(/-+/g, '-')
		.replace(/^-|-$/g, '');
	return `${ascii || 'consultation-report'}.pdf`;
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
			pharmacy: '',
			course: text(row.course_label),
			authThrough: '',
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

async function soloBillFor(doctorId: number, patientId: number, consultId: number | null) {
	if (!consultId) return null;
	const [invoice] = await client<
		{
			id: number;
			code: string;
			due_on: Date | string | null;
			note: string | null;
			patient_due: string | number;
		}[]
	>`
		SELECT id, code, due_on, note, patient_due
		FROM dr_only_invoices
		WHERE doctor_id = ${doctorId} AND patient_id = ${patientId} AND consultation_id = ${consultId}
		ORDER BY id DESC
		LIMIT 1
	`;
	if (!invoice) return null;
	const rows = await client<{ description: string; amount: string | number }[]>`
		SELECT description, amount FROM dr_only_invoice_lines WHERE invoice_id = ${invoice.id} ORDER BY id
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
		note: text(invoice.note),
		total: due ?? lines.reduce((sum, line) => sum + line.amount, 0),
		lines
	};
}

async function buildSoloReport(
	patient: DrOnlyPatient,
	clinician: Clinician,
	record: VisitRecord,
	consultId: number | null,
	extra: { completesOn: Date | string | null; filename: string; timed: boolean }
): Promise<ConsultationReport> {
	const medications = record.prescriptions.length
		? []
		: record.orders.filter((order) => order.kind === 'medication').map(orderLine);

	const photos = await Promise.all(
		record.photos.map(async (photo) => {
			const stored = await soloPrescriptionPhotoForDoctor(photo.id, clinician.id);
			return {
				name: photo.file_name,
				type: photo.content_type,
				bytes: stored?.bytes ? new Uint8Array(stored.bytes) : null
			};
		})
	);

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
			allergies: patient.allergies,
			conditions: patient.conditions,
			surgeries: patient.surgeries,
			insurance: ''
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
			pharmacy: '',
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
		referralOrders: [],
		vaccines: record.orders.filter((order) => order.kind === 'vaccine').map(orderLine),
		otherOrders: record.orders
			.filter((order) => !['medication', 'test', 'referral', 'vaccine'].includes(order.kind))
			.map(orderLine),
		tasks: record.tasks.map(taskLine),
		referrals: [],
		photos,
		documents: [],
		certificate: certificateOf(record),
		bill: await soloBillFor(clinician.id, patient.id, consultId)
	};
}

export async function loadSoloConsultationReport(
	clinician: Clinician,
	kind: string,
	rawId: string
): Promise<ConsultationReport | null> {
	const id = Number(rawId);
	if (!Number.isInteger(id) || id <= 0) return null;

	if (kind === 'consult') {
		const [owned] = await client<{ id: number; patient_id: number; pid: string; completes_on: Date | string | null }[]>`
			SELECT c.id, c.patient_id, p.pid, c.completes_on
			FROM dr_only_consultations c
			JOIN dr_only_patients p ON p.id = c.patient_id
			WHERE c.id = ${id} AND c.doctor_id = ${clinician.id} AND c.status = 'signed' AND c.edit_copy = false
		`;
		if (!owned) return null;
		const [patient, record] = await Promise.all([
			soloPatientById(clinician.id, owned.patient_id),
			soloVisitByConsult(owned.patient_id, owned.id, clinician, owned.pid)
		]);
		if (!patient || !record) return null;
		return buildSoloReport(patient, clinician, record, owned.id, {
			completesOn: owned.completes_on,
			filename: fileName(patient, record.code, owned.id),
			timed: true
		});
	}

	if (kind === 'encounter') {
		const [owned] = await client<{ id: number; patient_id: number; pid: string; consultation_id: number | null }[]>`
			SELECT e.id, e.patient_id, p.pid, e.consultation_id
			FROM dr_only_encounters e
			JOIN dr_only_patients p ON p.id = e.patient_id
			WHERE e.id = ${id} AND e.doctor_id = ${clinician.id}
		`;
		if (!owned) return null;
		const [patient, record] = await Promise.all([
			soloPatientById(clinician.id, owned.patient_id),
			soloVisitByEncounter(owned.patient_id, owned.id, clinician, owned.pid)
		]);
		if (!patient || !record) return null;
		let completesOn: Date | string | null = null;
		if (owned.consultation_id) {
			const [consult] = await client<{ completes_on: Date | string | null }[]>`
				SELECT completes_on FROM dr_only_consultations WHERE id = ${owned.consultation_id} AND doctor_id = ${clinician.id}
			`;
			completesOn = consult?.completes_on ?? null;
		}
		return buildSoloReport(patient, clinician, record, owned.consultation_id, {
			completesOn,
			filename: fileName(patient, record.code, owned.id),
			timed: Boolean(owned.consultation_id)
		});
	}

	return null;
}
