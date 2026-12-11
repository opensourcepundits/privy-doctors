import { CLINIC_DAY, asDate } from '#lib/format';
import { presentChart, presentEach, sealText as sealField } from './chart-crypto';
import {
	accessStatus,
	certificatesForPatient,
	consultationsFor,
	encountersFor,
	grantAccess,
	imagingFor,
	labsFor,
	medicalCertificateView,
	monitoringEntriesForPatient,
	monitoringPlansForPatient,
	patientAppointments,
	patientByPid,
	prescriptionsFor,
	rescheduleSlots,
	sameClinician,
	tasksForPatient,
	vaccinationsForPatient,
	visitByConsult,
	visitByEncounter,
	type ConsultHistoryItem,
	type PatientRow
} from './clinic';
import { client } from './db';
export { SOLO_DOCTOR_COOKIE, isSoloMode, runInSoloMode, soloCookieOptions } from './solo-mode';

function sealText(patientId: number, column: string, value: string | null) {
	return sealField(patientId, column, value);
}

function fullNameSortKey(patient: { first_name: string; last_name: string }) {
	return `${patient.first_name} ${patient.last_name}`.trim();
}

export function sortPatientsAlphabetically<T extends { first_name: string; last_name: string; id: number }>(rows: T[]): T[] {
	return [...rows].sort(
		(a, b) =>
			fullNameSortKey(a).localeCompare(fullNameSortKey(b), undefined, { sensitivity: 'base' }) ||
			a.last_name.localeCompare(b.last_name, undefined, { sensitivity: 'base' }) ||
			a.first_name.localeCompare(b.first_name, undefined, { sensitivity: 'base' }) ||
			a.id - b.id
	);
}

function patientHaystack(patient: PatientRow) {
	return [
		patient.first_name,
		patient.last_name,
		patient.other_names,
		`${patient.first_name} ${patient.last_name}`,
		patient.pid,
		patient.nic,
		patient.passport,
		patient.phone
	]
		.filter(Boolean)
		.join('\n')
		.toLowerCase();
}

export async function soloPatientAllowed(patientId: number, doctorId: number): Promise<boolean> {
	const [hit] = await client<{ ok: number }[]>`
		SELECT 1 AS ok
		FROM patients p
		WHERE p.id = ${patientId}
		  AND (
			p.primary_doctor_id = ${doctorId}
			OR EXISTS (
				SELECT 1 FROM patient_access a
				WHERE a.patient_id = p.id AND a.doctor_id = ${doctorId} AND a.status = 'granted'
			)
			OR EXISTS (
				SELECT 1 FROM consultations c
				WHERE c.patient_id = p.id AND c.doctor_id = ${doctorId}
			)
			OR EXISTS (
				SELECT 1 FROM appointments ap
				WHERE ap.patient_id = p.id AND ap.doctor_id = ${doctorId}
			)
		  )
		LIMIT 1
	`;
	return Boolean(hit);
}

export async function soloPatientsForDoctor(doctorId: number, query = '') {
	const rows = await client<PatientRow[]>`
		SELECT p.*
		FROM patients p
		WHERE p.primary_doctor_id = ${doctorId}
		   OR EXISTS (
				SELECT 1 FROM patient_access a
				WHERE a.patient_id = p.id AND a.doctor_id = ${doctorId} AND a.status = 'granted'
		   )
		   OR EXISTS (
				SELECT 1 FROM consultations c
				WHERE c.patient_id = p.id AND c.doctor_id = ${doctorId}
		   )
		   OR EXISTS (
				SELECT 1 FROM appointments ap
				WHERE ap.patient_id = p.id AND ap.doctor_id = ${doctorId}
		   )
		ORDER BY p.id
	`;
	const opened = await presentEach(rows);
	const visible = opened.filter((row) => !row.shredded);
	const needle = query.trim().toLowerCase();
	const matched = needle ? visible.filter((row) => patientHaystack(row).includes(needle)) : visible;
	return sortPatientsAlphabetically(matched).map((patient) => ({
		...patient,
		user_id: null,
		record_token: null,
		invite_token: null
	}));
}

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

export type SoloPatientWithRecords = {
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
	charts: SoloPatientChartItem[];
	prescriptions: SoloPatientPrescription[];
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

	const [
		rawConsults,
		rawEncounters,
		rawPrescriptions,
		rawRxItems,
		rawPhotos,
		rawLabs,
		rawCertificates
	] = await Promise.all([
		client<
			{
				id: number;
				patient_id: number;
				code: string;
				status: string;
				narrative: string | null;
				started_at: Date | string;
				edit_copy: boolean;
			}[]
		>`
			SELECT id, patient_id, code, status, narrative, started_at, edit_copy
			FROM consultations
			WHERE patient_id = ANY(${patientIds})
			  AND doctor_id = ${doctor.id}
			  AND edit_copy = false
			ORDER BY started_at DESC, id DESC
		`,
		client<
			{
				id: number;
				patient_id: number;
				consultation_id: number | null;
				doctor_name: string;
				occurred_on: Date | string;
				focus: string | null;
				findings: string | null;
				status: string;
				started_at: Date | string | null;
			}[]
		>`
			SELECT e.id, e.patient_id, e.consultation_id, e.doctor_name, e.occurred_on,
				e.focus, e.findings, e.status, c.started_at
			FROM encounters e
			LEFT JOIN consultations c ON c.id = e.consultation_id
			WHERE e.patient_id = ANY(${patientIds})
			ORDER BY COALESCE(c.started_at, e.occurred_on::timestamptz) DESC, e.id DESC
		`,
		client<
			{
				id: number;
				patient_id: number;
				code: string;
				prescriber: string;
				ordered_at: Date | string;
				status: string;
				course_label: string | null;
				completes_on: Date | string | null;
			}[]
		>`
			SELECT id, patient_id, code, prescriber, ordered_at, status, course_label, completes_on
			FROM prescriptions
			WHERE patient_id = ANY(${patientIds})
			ORDER BY ordered_at DESC, id DESC
		`,
		client<
			{
				id: number;
				patient_id: number;
				prescription_id: number;
				name: string;
				strength: string | null;
				frequency: string | null;
				schedule_detail: string | null;
				sig: string | null;
				completes_on: Date | string | null;
			}[]
		>`
			SELECT i.id, p.patient_id, i.prescription_id, i.name, i.strength, i.frequency,
				i.schedule_detail, i.sig, i.completes_on
			FROM prescription_items i
			JOIN prescriptions p ON p.id = i.prescription_id
			WHERE p.patient_id = ANY(${patientIds})
			ORDER BY i.sort_order, i.id
		`,
		client<{ patient_id: number; code: string; count: number }[]>`
			SELECT c.patient_id, c.code, COUNT(pp.id)::int AS count
			FROM prescription_photos pp
			JOIN consultations c ON c.id = pp.consultation_id
			WHERE c.patient_id = ANY(${patientIds}) AND c.doctor_id = ${doctor.id}
			GROUP BY c.patient_id, c.code
		`,
		client<{ patient_id: number; ordering_md: string | null; consultation_uid: string | null }[]>`
			SELECT patient_id, ordering_md, consultation_uid
			FROM labs
			WHERE patient_id = ANY(${patientIds})
		`,
		client<{ patient_id: number; count: number }[]>`
			SELECT patient_id, COUNT(*)::int AS count
			FROM medical_certificates
			WHERE patient_id = ANY(${patientIds}) AND doctor_id = ${doctor.id} AND status = 'issued'
			GROUP BY patient_id
		`
	]);

	const [consults, encounters, prescriptions, rxItems] = await Promise.all([
		presentEach(rawConsults),
		presentEach(rawEncounters),
		presentEach(rawPrescriptions),
		presentEach(rawRxItems)
	]);

	const consultById = new Map(consults.map((c) => [c.id, c]));
	const doctorConsultUids = new Set(
		(
			await client<{ uid: string | null }[]>`
				SELECT uid FROM consultations
				WHERE patient_id = ANY(${patientIds}) AND doctor_id = ${doctor.id} AND uid IS NOT NULL
			`
		)
			.map((row) => row.uid)
			.filter((uid): uid is string => Boolean(uid))
	);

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

	const photoCountByKey = new Map<string, number>();
	for (const row of rawPhotos) {
		photoCountByKey.set(`${row.patient_id}:${row.code}`, row.count);
	}

	const certCountByPatient = new Map(rawCertificates.map((row) => [row.patient_id, row.count]));

	const labCountByPatient = new Map<number, number>();
	for (const lab of rawLabs) {
		const owned =
			(lab.ordering_md && sameClinician(lab.ordering_md, doctor.name)) ||
			(lab.consultation_uid && doctorConsultUids.has(lab.consultation_uid));
		if (!owned) continue;
		labCountByPatient.set(lab.patient_id, (labCountByPatient.get(lab.patient_id) ?? 0) + 1);
	}

	const pidById = new Map(patients.map((p) => [p.id, p.pid]));

	const chartsByPatient = new Map<number, SoloPatientChartItem[]>();
	const coveredConsultIds = new Set<number>();

	for (const visit of encounters) {
		const ownsViaConsult = visit.consultation_id != null && consultById.has(visit.consultation_id);
		const ownsViaName = sameClinician(visit.doctor_name, doctor.name);
		if (!ownsViaConsult && !ownsViaName) continue;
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
		if (!sameClinician(rx.prescriber, doctor.name)) continue;
		const pid = pidById.get(rx.patient_id);
		if (!pid) continue;
		const list = rxByPatient.get(rx.patient_id) ?? [];
		const consultCode = rx.code.replace(/^RX-/, 'CON-');
		list.push({
			id: rx.id,
			code: rx.code,
			ordered_at: rx.ordered_at,
			status: rx.status,
			course_label: rx.course_label,
			completes_on: rx.completes_on,
			items: itemsByRx.get(rx.id) ?? [],
			photoCount:
				(photoCountByKey.get(`${rx.patient_id}:${rx.code}`) ?? 0) +
				(photoCountByKey.get(`${rx.patient_id}:${consultCode}`) ?? 0),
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
			allergies: patient.allergies ?? [],
			conditions: patient.conditions ?? [],
			charts,
			prescriptions: patientRx,
			labCount: labCountByPatient.get(patient.id) ?? 0,
			certificateCount: certCountByPatient.get(patient.id) ?? 0
		};
	});
}

export async function soloChartForPatient(patientId: number, doctor: { id: number; name: string }) {
	const [
		allEncounters,
		allPrescriptions,
		allImaging,
		allLabs,
		allTasks,
		allConsultations,
		allVaccinations,
		allMonitoringPlans,
		allMonitoringEntries,
		allCertificates,
		appointments,
		doctorConsultUidRows
	] = await Promise.all([
		encountersFor(patientId),
		prescriptionsFor(patientId),
		imagingFor(patientId),
		labsFor(patientId),
		tasksForPatient(patientId, { forDoctor: true }),
		consultationsFor(patientId),
		vaccinationsForPatient(patientId),
		monitoringPlansForPatient(patientId, { forDoctor: true }),
		monitoringEntriesForPatient(patientId),
		certificatesForPatient(patientId),
		patientAppointments(patientId),
		client<{ id: number; uid: string | null }[]>`
			SELECT id, uid FROM consultations WHERE patient_id = ${patientId} AND doctor_id = ${doctor.id}
		`
	]);

	const doctorConsultIds = new Set(doctorConsultUidRows.map((row) => row.id));
	const doctorConsultUids = new Set(
		doctorConsultUidRows.map((row) => row.uid).filter((uid): uid is string => Boolean(uid))
	);

	const consultations = allConsultations.filter((c) => Number(c.doctor_id) === doctor.id);
	const encounters = allEncounters.filter(
		(e) =>
			(e.consultation_id != null && doctorConsultIds.has(Number(e.consultation_id))) ||
			sameClinician(String(e.doctor_name ?? ''), doctor.name)
	);
	const prescriptions = allPrescriptions.filter((rx) => sameClinician(String(rx.prescriber ?? ''), doctor.name));
	const labs = allLabs.filter(
		(lab) =>
			sameClinician(String(lab.ordering_md ?? ''), doctor.name) ||
			(lab.consultation_uid != null && doctorConsultUids.has(String(lab.consultation_uid)))
	);
	// Only show clinical imaging studies not self-uploaded by patients, and if linked/ordered by this doctor
	const doctorTestTitles = new Set(
		(
			await presentChart(
				patientId,
				await client<{ title: string }[]>`
					SELECT o.title
					FROM consultation_orders o
					JOIN consultations c ON c.id = o.consultation_id
					WHERE c.patient_id = ${patientId} AND c.doctor_id = ${doctor.id} AND o.kind = 'test'
				`
			)
		)
			.map((row) => row.title.trim().toLowerCase())
			.filter(Boolean)
	);
	const imaging = allImaging.filter((study) => {
		if (study.added_by_patient_id != null) return false;
		if (sameClinician(String(study.radiologist ?? ''), doctor.name)) return true;
		const title = String(study.title ?? '').trim().toLowerCase();
		if (title && [...doctorTestTitles].some((t) => t === title || title.includes(t) || t.includes(title))) {
			return true;
		}
		return false;
	});
	const tasks = allTasks.filter((t) => t.consultation_id != null && doctorConsultIds.has(Number(t.consultation_id)));
	const vaccinations = allVaccinations.filter((v) => v.doctor_id != null && Number(v.doctor_id) === doctor.id);
	const monitoringPlans = allMonitoringPlans.filter(
		(plan) => plan.source === 'ordered' && Number(plan.doctor_id) === doctor.id
	);
	const visiblePlanIds = new Set(monitoringPlans.map((plan) => plan.id));
	const monitoringEntries = allMonitoringEntries.filter((entry) => visiblePlanIds.has(entry.plan_id));
	const certificates = allCertificates.filter((cert) => Number(cert.doctor_id) === doctor.id);
	const doctorAppointments = [...appointments.today, ...appointments.upcoming].filter(
		(appt) => Number(appt.doctor_id) === doctor.id
	);

	return {
		encounters,
		prescriptions,
		imaging,
		labs,
		tasks,
		reports: [] as never[],
		consultations,
		vaccinations,
		monitoringPlans,
		monitoringEntries,
		vitals: [] as never[],
		doseLogs: [] as never[],
		certificates,
		appointments: doctorAppointments
	};
}

function rewriteSoloHref(href: string, pid: string) {
	if (!href) return '';
	return href.replace(`/doctor/patients/${pid}`, `/doctors/app/patients/${pid}`);
}

export async function soloVisitByConsult(patientId: number, consultId: number, doctor: { id: number; name: string }, pid: string) {
	const [owned] = await client<{ id: number }[]>`
		SELECT id FROM consultations
		WHERE id = ${consultId} AND patient_id = ${patientId} AND doctor_id = ${doctor.id}
	`;
	if (!owned) return null;
	const record = await visitByConsult(patientId, consultId, doctor.id, pid);
	if (!record) return null;
	return {
		...record,
		continueHref: rewriteSoloHref(record.continueHref, pid),
		editHref: rewriteSoloHref(record.editHref, pid),
		referrals: [],
		orders: record.orders.filter((o) => o.kind !== 'referral' && o.kind !== 'linked_medicine')
	};
}

export async function soloVisitByEncounter(patientId: number, encounterId: number, doctor: { id: number; name: string }, pid: string) {
	const [row] = await client<{ id: number; doctor_name: string; consultation_id: number | null; consult_doctor_id: number | null }[]>`
		SELECT e.id, e.doctor_name, e.consultation_id, c.doctor_id AS consult_doctor_id
		FROM encounters e
		LEFT JOIN consultations c ON c.id = e.consultation_id
		WHERE e.id = ${encounterId} AND e.patient_id = ${patientId}
	`;
	if (!row) return null;
	const owns =
		(row.consult_doctor_id != null && Number(row.consult_doctor_id) === doctor.id) ||
		sameClinician(row.doctor_name, doctor.name);
	if (!owns) return null;
	const record = await visitByEncounter(patientId, encounterId, doctor.id, pid);
	if (!record) return null;
	return {
		...record,
		continueHref: rewriteSoloHref(record.continueHref, pid),
		editHref: rewriteSoloHref(record.editHref, pid),
		referrals: [],
		orders: record.orders.filter((o) => o.kind !== 'referral' && o.kind !== 'linked_medicine')
	};
}

export async function soloPrescriptionById(patientId: number, rxId: number, doctor: { id: number; name: string }) {
	const all = await prescriptionsFor(patientId);
	const rx = all.find((item) => item.id === rxId) ?? null;
	if (!rx || !sameClinician(String(rx.prescriber ?? ''), doctor.name)) return null;
	return rx;
}

export async function soloLabById(patientId: number, labId: number, doctor: { id: number; name: string }) {
	const [allLabs, consultUids] = await Promise.all([
		labsFor(patientId),
		client<{ uid: string | null }[]>`
			SELECT uid FROM consultations WHERE patient_id = ${patientId} AND doctor_id = ${doctor.id} AND uid IS NOT NULL
		`
	]);
	const uidSet = new Set(consultUids.map((row) => row.uid).filter((u): u is string => Boolean(u)));
	const lab = allLabs.find((item) => item.id === labId) ?? null;
	if (!lab) return null;
	const owns =
		sameClinician(String(lab.ordering_md ?? ''), doctor.name) ||
		(lab.consultation_uid != null && uidSet.has(String(lab.consultation_uid)));
	return owns ? lab : null;
}

export async function soloCertificateById(patientId: number, certId: number, doctorId: number) {
	const cert = await medicalCertificateView(certId, patientId);
	if (!cert || Number(cert.doctor_id) !== doctorId) return null;
	return cert;
}

export async function soloConsultHistory(doctorId: number): Promise<ConsultHistoryItem[]> {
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
		ORDER BY c.started_at DESC
	`;
	const encounters = await client<
		{
			id: number;
			patient_id: number;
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
		ORDER BY e.occurred_on DESC
	`;
	const [openedConsults, openedEncounters] = await Promise.all([presentEach(consults), presentEach(encounters)]);
	const isShredded = (row: object) => 'shredded' in row && Boolean((row as { shredded?: boolean }).shredded);
	const rows: ConsultHistoryItem[] = [
		...openedConsults
			.filter((row) => !isShredded(row))
			.map((consult) => ({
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
		...openedEncounters
			.filter((row) => !isShredded(row))
			.map((visit) => ({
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
	const otherNames = (input.otherNames ?? '').trim();
	const dob = (input.dob ?? '').trim();
	const sex = input.sex.trim();
	const phone = (input.phone ?? '').trim();
	const nic = (input.nic ?? '').trim();
	const passport = (input.passport ?? '').trim();
	const bloodType = (input.bloodType ?? '').trim();
	const allergies = (input.allergies ?? []).map((item) => item.trim()).filter(Boolean).slice(0, 12);
	const conditions = (input.conditions ?? []).map((item) => item.trim()).filter(Boolean).slice(0, 12);

	const createdId = await client.begin(async (sql) => {
		const [row] = await sql<{ id: number }[]>`
			INSERT INTO patients (
				primary_doctor_id, pid, record_token, first_name, last_name, other_names, dob, sex,
				blood_type, phone, nic, passport, concierge_note, invite_token
			)
			VALUES (
				${doctorId},
				(
					SELECT 'PID-' || (COALESCE(MAX(CAST(SUBSTRING(pid FROM 5) AS int)), 1000) + 1)
					FROM patients
					WHERE pid ~ '^PID-[0-9]+$'
				),
				NULL,
				${firstName},
				${lastName},
				${otherNames || null},
				${dob || null},
				${sex},
				${bloodType || null},
				${phone || null},
				${nic || null},
				${passport || null},
				'Private practice patient record.',
				NULL
			)
			RETURNING id
		`;
		await sql`
			UPDATE patients
			SET first_name = ${await sealText(row.id, 'first_name', firstName)},
				last_name = ${await sealText(row.id, 'last_name', lastName)},
				other_names = ${await sealText(row.id, 'other_names', otherNames || null)},
				dob = ${await sealText(row.id, 'dob', dob || null)},
				sex = ${await sealText(row.id, 'sex', sex)},
				blood_type = ${await sealText(row.id, 'blood_type', bloodType || null)},
				phone = ${await sealText(row.id, 'phone', phone || null)},
				nic = ${await sealText(row.id, 'nic', nic || null)},
				nic_bidx = NULL,
				passport = ${await sealText(row.id, 'passport', passport || null)},
				passport_bidx = NULL,
				concierge_note = ${await sealText(row.id, 'concierge_note', 'Private practice patient record.')},
				allergies = ${JSON.stringify(await sealText(row.id, 'allergies', JSON.stringify(allergies)))}::jsonb,
				conditions = ${JSON.stringify(await sealText(row.id, 'conditions', JSON.stringify(conditions)))}::jsonb,
				surgeries = ${JSON.stringify(await sealText(row.id, 'surgeries', '[]'))}::jsonb
			WHERE id = ${row.id}
		`;
		return row.id;
	});

	await grantAccess(createdId, doctorId, 'registered');
	const [row] = await client<PatientRow[]>`SELECT * FROM patients WHERE id = ${createdId}`;
	if (!row) return { error: 'Patient record could not be created.' as const };
	const patient = await presentChart(row.id, row);
	return { patient };
}

export async function updateSoloPatientDetails(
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
	const [stored] = await client<PatientRow[]>`SELECT * FROM patients WHERE id = ${patientId}`;
	if (!stored) return { error: 'Patient record not found.' as const };
	const opened = await presentChart(stored.id, stored);
	if (opened.shredded) return { error: 'This record was deleted.' as const };

	await client`
		UPDATE patients
		SET first_name = ${await sealText(patientId, 'first_name', input.firstName)},
			last_name = ${await sealText(patientId, 'last_name', input.lastName)},
			other_names = ${await sealText(patientId, 'other_names', input.otherNames || null)},
			dob = ${await sealText(patientId, 'dob', input.dob || null)},
			sex = ${await sealText(patientId, 'sex', input.sex)},
			blood_type = ${await sealText(patientId, 'blood_type', input.bloodType || null)},
			phone = ${await sealText(patientId, 'phone', input.phone || null)},
			nic = ${await sealText(patientId, 'nic', input.nic || null)},
			passport = ${await sealText(patientId, 'passport', input.passport || null)},
			allergies = ${JSON.stringify(await sealText(patientId, 'allergies', JSON.stringify(input.allergies)))}::jsonb,
			conditions = ${JSON.stringify(await sealText(patientId, 'conditions', JSON.stringify(input.conditions)))}::jsonb
		WHERE id = ${patientId}
	`;
	return { ok: true as const };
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
	const patient = await patientByPid(input.pid);
	if (!patient) return { error: 'Select one of your patients.' as const };
	const allowed = await soloPatientAllowed(patient.id, doctor.id);
	if (!allowed) return { error: 'That patient is not in your directory.' as const };

	if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || Number.isNaN(Date.parse(input.date))) {
		return { error: 'Choose a valid appointment date.' as const };
	}
	if (input.date < CLINIC_DAY) {
		return { error: 'Choose today or a future clinic date.' as const };
	}
	if (!/^\d{2}:\d{2}$/.test(input.time)) {
		return { error: 'Choose a valid appointment time.' as const };
	}
	const duration = Number.isInteger(input.durationMin) && input.durationMin >= 10 && input.durationMin <= 180
		? input.durationMin
		: 30;
	const startsAt = `${input.date} ${input.time}:00`;
	const title = input.title.trim().slice(0, 120) || (input.kind === 'home' ? 'At-home visit' : 'Clinic consultation');
	const reason = input.reason.trim().slice(0, 240) || 'Scheduled follow-up';
	const location = input.kind === 'home' ? "At the patient's home" : doctor.location;

	await client`
		INSERT INTO appointments (
			patient_id, doctor_id, starts_at, duration_min, title, reason, status, location, last_visit_label
		)
		VALUES (
			${patient.id}, ${doctor.id}, ${startsAt}, ${duration}, ${title}, ${reason}, 'confirmed',
			${location}, 'Scheduled in clinic'
		)
	`;
	return { ok: true as const };
}

export async function ensureSoloAccessGrant(patientId: number, doctorId: number) {
	if ((await accessStatus(patientId, doctorId)) !== 'granted') {
		await grantAccess(patientId, doctorId, 'registered');
	}
}

export async function soloHomeSchedule(doctorId: number) {
	const [slots, patients] = await Promise.all([
		rescheduleSlots(doctorId),
		soloPatientsForDoctor(doctorId)
	]);
	return { slots, patients };
}
