import { eyesOn } from '#lib/eyes';
import { certificateActive, isoDate, liveDay } from '#lib/format';
import { parseMeds } from '#lib/report-form';
import { actingPatient, careOrdersFor, certificatesForPatient, latestVital, monitoringEntriesForPatient, monitoringPlansForPatient, patientAppointments, pendingChartRequests, prescriptionsFor, selfReportsFor, tasksForPatient, taskVisits } from '#lib/server/clinic';
import { answerChartRequest } from '#lib/server/answers';

export function load({ locals }: { locals: App.Locals }) {
	return { home: homeFor(locals), today: liveDay() };
}

async function homeFor(locals: App.Locals) {
	const empty = { today: [], upcoming: [], active: [], reported: [], orders: [], vital: null, tasks: [], requests: [], visitTasks: [], certificates: [], monitoringPlans: [], monitoringEntries: [] };
	if (!locals.user) return empty;
	const patient = await actingPatient(locals.user);
	if (!patient) return empty;
	const [visits, prescriptions, reports, orders, vital, tasks, requests, visitTasks, certificates, monitoringPlans, monitoringEntries] = await Promise.all([
		patientAppointments(patient.id),
		prescriptionsFor(patient.id),
		selfReportsFor(patient.id),
		careOrdersFor(patient.id),
		latestVital(patient.id),
		tasksForPatient(patient.id),
		pendingChartRequests(patient.id),
		taskVisits(patient.id),
		certificatesForPatient(patient.id),
		monitoringPlansForPatient(patient.id),
		monitoringEntriesForPatient(patient.id)
	]);
	const active = prescriptions.filter((item) => item.status === 'active');
	return {
		today: visits.today,
		upcoming: visits.upcoming,
		active,
		reported: reportedDoses(reports),
		orders,
		vital,
		tasks,
		requests,
		visitTasks,
		certificates: certificates.filter((item) => certificateActive(item.rest_from, item.rest_until)),
		monitoringPlans,
		monitoringEntries
	};
}

function reportedDoses(reports: Awaited<ReturnType<typeof selfReportsFor>>) {
	const doses = [];
	for (const report of reports) {
		const medicines = parseMeds(report.meds_taken);
		const filedMedicine = report.kind === 'medicine' || (!report.kind && medicines.length > 0);
		if (report.kind !== 'treatment' && !filedMedicine) continue;
		if (!stillFollowed(report)) continue;
		if (filedMedicine) {
			const rows = medicines.length ? medicines : [{ name: report.title, dose: '' }];
			for (const med of rows) {
				const dose = med.dose.trim();
				doses.push({
					name: med.name,
					strength: dose || 'Medicine',
					form: 'Self-reported',
					frequency: dose,
					sig: report.detail,
					schedule_detail: dose || report.detail || 'Self-reported medicine',
					prescriber: report.added_by || 'Self-reported'
				});
			}
			continue;
		}
		doses.push({
			name: report.title,
			strength: 'Treatment',
			form: 'Self-reported',
			frequency: '',
			sig: report.detail,
			schedule_detail: report.detail || 'Self-reported treatment',
			prescriber: report.added_by || 'Self-reported',
			anytime: true
		});
	}
	return doses;
}

function stillFollowed(report: { occurred_on: Date | string; ended_on?: Date | string | null; ongoing: unknown }) {
	const today = liveDay();
	const start = isoDate(report.occurred_on);
	if (!start || start > today) return false;
	const end = isoDate(report.ended_on);
	if (end) return end >= today;
	return eyesOn(report.ongoing);
}

export const actions = {
	allow: async ({ request, locals }) => answerChartRequest(locals, request, true, '/patient'),
	deny: async ({ request, locals }) => answerChartRequest(locals, request, false, '/patient')
};
