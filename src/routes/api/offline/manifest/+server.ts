import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { circleLists } from '#lib/server/circle';
import {
	accessStatus,
	certificatesForPatient,
	doctorForUser,
	encountersFor,
	imagingFor,
	incomingReferrals,
	labsFor,
	openConsultsForDoctor,
	patientAppointments,
	patientForUser,
	physiciansFor,
	prescriptionsFor,
	selfReportsFor,
	tasksForPatient,
	todayAppointments,
	upcomingForDoctor,
	vaccinationsForPatient
} from '#lib/server/clinic';
import { SOLO_DOCTOR_COOKIE } from '#lib/server/solo-mode';
import {
	soloChartForPatient,
	soloPatientsForDoctor,
	soloTodayAppointments,
	soloUpcomingAppointments
} from '#lib/server/solo';
import type { OfflineManifest } from '#lib/offline';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

const PATIENT_CORE_ROUTES = [
	'/patient',
	'/patient/tasks',
	'/patient/history',
	'/patient/sharing',
	'/patient/profile',
	'/patient/prescriptions',
	'/patient/medications',
	'/patient/vitals',
	'/patient/monitoring',
	'/patient/vaccinations',
	'/patient/certificates',
	'/patient/billing',
	'/patient/physicians',
	'/patient/circle',
	'/patient/help'
];

const DOCTOR_CORE_ROUTES = ['/doctor', '/doctor/referrals', '/doctor/profile'];
const SOLO_DOCTOR_CORE_ROUTES = [
	'/doctors/app',
	'/doctors/app/patients',
	'/doctors/app/history',
	'/doctors/app/analytics',
	'/doctors/app/profile'
];

function addSafePath(set: Set<string>, path: unknown) {
	if (typeof path !== 'string') return;
	const trimmed = path.trim();
	if (!trimmed || !trimmed.startsWith('/') || trimmed.startsWith('//')) return;
	set.add(trimmed);
}

export const GET: RequestHandler = async ({ locals, cookies }) => {
	if (!locals.user || locals.circle) {
		return json({ authenticated: false }, { status: 401, headers: NO_STORE });
	}

	if (locals.user.role === 'patient') {
		const patient = await patientForUser(locals.user.id);
		if (!patient) {
			return json({ authenticated: false }, { status: 401, headers: NO_STORE });
		}

		const [
			appointments,
			encounters,
			labs,
			imaging,
			reports,
			certificates,
			physicians,
			prescriptions,
			vaccinations,
			tasks,
			circle
		] = await Promise.all([
			patientAppointments(patient.id),
			encountersFor(patient.id),
			labsFor(patient.id),
			imagingFor(patient.id),
			selfReportsFor(patient.id),
			certificatesForPatient(patient.id),
			physiciansFor(patient.id),
			prescriptionsFor(patient.id),
			vaccinationsForPatient(patient.id),
			tasksForPatient(patient.id),
			circleLists(patient.id)
		]);

		const routes = new Set<string>(PATIENT_CORE_ROUTES);
		const files = new Set<string>();

		for (const encounter of encounters) {
			if (encounter.id != null) routes.add(`/patient/visits/${encounter.id}`);
		}
		for (const lab of labs) {
			if (lab.id != null) routes.add(`/patient/labs/${lab.id}`);
			addSafePath(files, lab.report_path);
		}
		for (const study of imaging) {
			if (study.id != null) routes.add(`/patient/imaging/${study.id}`);
			addSafePath(files, study.image_path);
			addSafePath(files, study.report_path);
		}
		for (const report of reports) {
			if (report.id != null) routes.add(`/patient/reports/${report.id}`);
			if (Array.isArray(report.files)) {
				for (const file of report.files) {
					if (file && typeof file === 'object' && 'id' in file && file.id != null) {
						files.add(`/files/reports/${file.id}`);
					}
				}
			}
		}
		for (const cert of certificates) {
			if (cert.id != null) routes.add(`/patient/certificates/${cert.id}`);
		}
		const doctorIds = new Set<number>();
		for (const physician of physicians) {
			if (physician.id != null) doctorIds.add(Number(physician.id));
		}
		for (const visit of [...appointments.today, ...appointments.upcoming]) {
			if (visit.doctor_id != null) doctorIds.add(Number(visit.doctor_id));
		}
		for (const docId of doctorIds) {
			if (Number.isInteger(docId) && docId > 0) routes.add(`/patient/doctors/${docId}`);
		}
		for (const rx of prescriptions) {
			if (Array.isArray(rx.photos)) {
				for (const photo of rx.photos) {
					if (photo && typeof photo === 'object' && 'id' in photo && photo.id != null) {
						files.add(`/files/prescriptions/${photo.id}`);
					}
				}
			}
		}
		for (const vaxx of vaccinations) {
			if (vaxx.id != null && vaxx.proof_name) {
				files.add(`/files/vaccinations/${vaxx.id}`);
			}
		}
		for (const task of tasks) {
			if (task.id != null && task.stored_name) {
				files.add(`/files/tasks/${task.id}`);
			}
		}
		for (const shared of circle.sharedWithMe) {
			if (shared.view_chart && shared.pid) {
				routes.add(`/patient/circle/${shared.pid}`);
			}
		}

		const manifest: OfflineManifest = {
			authenticated: true,
			userId: locals.user.id,
			role: 'patient',
			home: '/patient',
			label: `${patient.first_name} ${patient.last_name}`.trim(),
			scopeLabel: 'Your medical record',
			routes: [...routes],
			files: [...files],
			summary: {
				role: 'patient',
				visits: appointments.today.length + appointments.upcoming.length + encounters.length,
				prescriptions: prescriptions.length,
				labs: labs.length,
				imaging: imaging.length,
				tasks: tasks.length
			},
			generatedAt: new Date().toISOString()
		};

		return json(manifest, { headers: NO_STORE });
	}

	const doctor = await doctorForUser(locals.user.id);
	if (!doctor) {
		return json({ authenticated: false }, { status: 401, headers: NO_STORE });
	}

	if (cookies.get(SOLO_DOCTOR_COOKIE) === '1') {
		const [today, upcoming, soloPatients] = await Promise.all([
			soloTodayAppointments(doctor.id),
			soloUpcomingAppointments(doctor.id),
			soloPatientsForDoctor(doctor.id)
		]);
		const routes = new Set<string>(SOLO_DOCTOR_CORE_ROUTES);
		const files = new Set<string>();
		for (const patient of soloPatients.slice(0, 12)) {
			routes.add(`/doctors/app/patients/${patient.pid}`);
		}
		await Promise.all(
			soloPatients.slice(0, 8).map(async (patient) => {
				const chart = await soloChartForPatient(patient.id, { id: doctor.id, name: doctor.name });
				for (const encounter of chart.encounters.slice(0, 4)) {
					if (encounter.id != null) routes.add(`/doctors/app/patients/${patient.pid}/visits/${encounter.id}`);
				}
				for (const rx of chart.prescriptions.slice(0, 4)) {
					if (rx.id != null) routes.add(`/doctors/app/patients/${patient.pid}/prescriptions/${rx.id}`);
				}
			})
		);
		const manifest: OfflineManifest = {
			authenticated: true,
			userId: locals.user.id,
			role: 'doctor',
			home: '/doctors/app',
			label: doctor.name,
			scopeLabel: 'Upcoming schedule & your patient records',
			routes: [...routes],
			files: [...files],
			summary: {
				role: 'doctor',
				todayCount: today.length,
				upcomingCount: upcoming.length,
				referralCount: 0,
				patientChartsCount: soloPatients.length
			},
			generatedAt: new Date().toISOString()
		};
		return json(manifest, { headers: NO_STORE });
	}

	const [today, upcoming, incoming, openConsults] = await Promise.all([
		todayAppointments(doctor.id),
		upcomingForDoctor(doctor.id),
		incomingReferrals(doctor.id),
		openConsultsForDoctor(doctor.id)
	]);

	const routes = new Set<string>(DOCTOR_CORE_ROUTES);
	const files = new Set<string>();

	const activeReferrals = incoming.filter(
		(r: { status?: string }) => r.status === 'incoming' || r.status === 'in_session'
	);
	const upcomingPatients = new Map<number, string>();
	for (const row of [...today, ...upcoming, ...activeReferrals, ...openConsults]) {
		const patientId = Number(row.patient_id);
		const pid = typeof row.pid === 'string' ? row.pid : '';
		if (Number.isInteger(patientId) && patientId > 0 && pid) {
			upcomingPatients.set(patientId, pid);
		}
	}

	const grantedPatients: { id: number; pid: string }[] = [];
	const accessChecks = await Promise.all(
		[...upcomingPatients.entries()].map(async ([id, pid]) => ({
			id,
			pid,
			status: await accessStatus(id, doctor.id)
		}))
	);

	for (const check of accessChecks) {
		if (check.status === 'granted') {
			grantedPatients.push({ id: check.id, pid: check.pid });
			routes.add(`/doctor/patients/${check.pid}`);
		}
	}

	// Pre-cache recent detail pages for each upcoming patient whose chart the doctor can open
	await Promise.all(
		grantedPatients.slice(0, 12).map(async ({ id, pid }) => {
			const [encounters, labs, imaging, prescriptions] = await Promise.all([
				encountersFor(id),
				labsFor(id),
				imagingFor(id),
				prescriptionsFor(id)
			]);
			for (const encounter of encounters.slice(0, 4)) {
				if (encounter.id != null) routes.add(`/doctor/patients/${pid}/visits/${encounter.id}`);
			}
			for (const lab of labs.slice(0, 4)) {
				if (lab.id != null) routes.add(`/doctor/patients/${pid}/labs/${lab.id}`);
				addSafePath(files, lab.report_path);
			}
			for (const study of imaging.slice(0, 4)) {
				if (study.id != null) routes.add(`/doctor/patients/${pid}/imaging/${study.id}`);
				addSafePath(files, study.image_path);
				addSafePath(files, study.report_path);
			}
			for (const rx of prescriptions.slice(0, 4)) {
				if (rx.id != null) routes.add(`/doctor/patients/${pid}/prescriptions/${rx.id}`);
			}
		})
	);

	const manifest: OfflineManifest = {
		authenticated: true,
		userId: locals.user.id,
		role: 'doctor',
		home: '/doctor',
		label: doctor.name,
		scopeLabel: 'Upcoming schedule & patient charts',
		routes: [...routes],
		files: [...files],
		summary: {
			role: 'doctor',
			todayCount: today.length,
			upcomingCount: upcoming.length,
			referralCount: activeReferrals.length,
			patientChartsCount: grantedPatients.length
		},
		generatedAt: new Date().toISOString()
	};

	return json(manifest, { headers: NO_STORE });
};
