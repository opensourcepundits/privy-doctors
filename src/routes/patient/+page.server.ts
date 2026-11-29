import { eyesOn } from '#lib/eyes';
import { certificateActive } from '#lib/format';
import { parseMeds } from '#lib/report-form';
import { actingPatient, careOrdersFor, certificatesForPatient, latestVital, patientAppointments, pendingChartRequests, prescriptionsFor, selfReportsFor, tasksForPatient, taskVisits } from '#lib/server/clinic';
import { answerChartRequest } from '#lib/server/answers';

export function load({ locals }: { locals: App.Locals }) {
	return { home: homeFor(locals) };
}

async function homeFor(locals: App.Locals) {
	const empty = { today: [], upcoming: [], active: [], reported: [], orders: [], vital: null, tasks: [], requests: [], visitTasks: [], certificates: [] };
	if (!locals.user) return empty;
	const patient = await actingPatient(locals.user);
	if (!patient) return empty;
	const [visits, prescriptions, reports, orders, vital, tasks, requests, visitTasks, certificates] = await Promise.all([
		patientAppointments(patient.id),
		prescriptionsFor(patient.id),
		selfReportsFor(patient.id),
		careOrdersFor(patient.id),
		latestVital(patient.id),
		tasksForPatient(patient.id),
		pendingChartRequests(patient.id),
		taskVisits(patient.id),
		certificatesForPatient(patient.id)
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
		certificates: certificates.filter((item) => certificateActive(item.rest_from, item.rest_until))
	};
}

function reportedDoses(reports: Awaited<ReturnType<typeof selfReportsFor>>) {
	const doses = [];
	for (const report of reports) {
		if (report.kind !== 'medicine' && report.kind !== 'treatment') continue;
		if (!eyesOn(report.ongoing)) continue;
		if (report.kind === 'medicine') {
			const meds = parseMeds(report.meds_taken);
			const rows = meds.length ? meds : [{ name: report.title, dose: '' }];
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

export const actions = {
	allow: async ({ request, locals }) => answerChartRequest(locals, request, true, '/patient'),
	deny: async ({ request, locals }) => answerChartRequest(locals, request, false, '/patient')
};
