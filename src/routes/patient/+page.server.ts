import { fail, redirect } from '@sveltejs/kit';
import { calendarEventsFromMedGraph } from '#lib/care-calendar';
import { eyesOn } from '#lib/eyes';
import { certificateActive, isoDate, liveDay } from '#lib/format';
import { buildMedGraphData } from '#lib/med-graphs';
import { describeMonitoringPlan, formatDateRange, formatMedicineSchedule, isMedicinePlan, monitoringPlanActiveOn, type MonitoringPlanRecord } from '#lib/monitoring';
import { parseMeds } from '#lib/report-form';
import { answerChartRequest } from '#lib/server/answers';
import { trusteeDecide } from '#lib/server/circle';
import {
	allDoseLogsFor,
	careOrdersFor,
	certificatesForPatient,
	latestVital,
	monitoringEntriesForPatient,
	monitoringPlansForPatient,
	patientAppointments,
	pendingChartRequests,
	portalPatientFor,
	prescriptionsFor,
	selfReportsFor,
	tasksForPatient,
	taskVisits
} from '#lib/server/clinic';

export function load({ locals }: { locals: App.Locals }) {
	return { home: homeFor(locals), today: liveDay() };
}

async function homeFor(locals: App.Locals) {
	const empty = { today: [], upcoming: [], active: [], reported: [], trackedMedsToday: [], trackedMedsAll: [], medCalendarEvents: [], orders: [], vital: null, tasks: [], requests: [], visitTasks: [], certificates: [], monitoringPlans: [], monitoringEntries: [] };
	if (!locals.user) return empty;
	const patient = await portalPatientFor(locals);
	if (!patient) return empty;
	const circle = locals.circle;

	if (circle && !circle.view_chart) {
		const requests = circle.accept_access ? await pendingChartRequests(patient.id) : [];
		return { ...empty, requests };
	}

	const hidePrivate = Boolean(circle);
	const [visits, rawPrescriptions, rawReports, orders, vital, tasks, requests, visitTasks, certificates, monitoringPlans, rawMonitoringEntries, doseLogs] = await Promise.all([
		patientAppointments(patient.id),
		prescriptionsFor(patient.id),
		selfReportsFor(patient.id),
		careOrdersFor(patient.id),
		latestVital(patient.id),
		tasksForPatient(patient.id, hidePrivate ? { forDoctor: true } : undefined),
		circle ? (circle.accept_access ? pendingChartRequests(patient.id) : Promise.resolve([])) : pendingChartRequests(patient.id),
		taskVisits(patient.id),
		certificatesForPatient(patient.id),
		monitoringPlansForPatient(patient.id, hidePrivate ? { forDoctor: true } : undefined),
		monitoringEntriesForPatient(patient.id),
		allDoseLogsFor(patient.id)
	]);
	const prescriptions = hidePrivate ? rawPrescriptions.filter((row) => !eyesOn(row.eyes_only)) : rawPrescriptions;
	const reports = hidePrivate ? rawReports.filter((row) => !eyesOn(row.eyes_only)) : rawReports;
	const visiblePlanIds = new Set(monitoringPlans.map((plan) => plan.id));
	const monitoringEntries = hidePrivate
		? rawMonitoringEntries.filter((entry) => visiblePlanIds.has(entry.plan_id))
		: rawMonitoringEntries;
	const today = liveDay();
	const active = prescriptions.filter((item) => item.status === 'active');
	const tracked = trackedMedicineDoses(monitoringPlans, today);
	const medData = buildMedGraphData({
		prescriptions,
		doseLogs,
		monitoringPlans,
		monitoringEntries,
		selfReports: reports,
		today
	});
	return {
		today: visits.today,
		upcoming: visits.upcoming,
		active,
		reported: reportedDoses(reports),
		trackedMedsToday: tracked.today,
		trackedMedsAll: tracked.all,
		medCalendarEvents: calendarEventsFromMedGraph(medData.series, medData.points, today),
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

function trackedMedicineDoses(plans: MonitoringPlanRecord[], today: string) {
	const todayList = [];
	const allList = [];
	for (const plan of plans) {
		if (!isMedicinePlan(plan.formula) || plan.status !== 'active') continue;
		const end = isoDate(plan.ends_on);
		if (end && end < today) continue;
		const schedule = formatMedicineSchedule(plan.formula.medicine);
		const slotText = plan.formula.slots.map((slot) => slot.label).join(', ');
		const fallbackFreq =
			plan.formula.cadence === 'daily' && plan.formula.slots.length
				? plan.formula.slots.length === 1
					? 'Once a day'
					: plan.formula.slots.length === 2
						? 'Twice a day'
						: `${plan.formula.slots.length} times a day`
				: '';
		const item = {
			name: plan.title,
			strength: plan.formula.medicine?.dose?.trim() || 'Medicine',
			form: 'Tracked',
			frequency: plan.formula.medicine?.frequency?.trim() || fallbackFreq,
			sig: plan.instructions,
			schedule_slot: slotText || null,
			schedule_detail: schedule || plan.instructions || describeMonitoringPlan(plan.formula, plan.starts_on, plan.ends_on),
			date_range: formatDateRange(plan.starts_on, plan.ends_on),
			prescriber: plan.doctor_name || 'Self-tracked'
		};
		allList.push(item);
		if (monitoringPlanActiveOn(plan, today)) {
			todayList.push(item);
		}
	}
	return { today: todayList, all: allList };
}

function reportedDoses(reports: Awaited<ReturnType<typeof selfReportsFor>>) {
	const doses = [];
	for (const report of reports) {
		const medicines = parseMeds(report.meds_taken);
		const filedMedicine = report.kind === 'medicine' || (!report.kind && medicines.length > 0);
		if (report.kind !== 'treatment' && !filedMedicine) continue;
		if (!stillFollowed(report)) continue;
		const dateRange = formatDateRange(report.occurred_on, report.ended_on);
		if (filedMedicine) {
			const rows = medicines.length ? medicines : [{ name: report.title, dose: '' }];
			for (const med of rows) {
				const dose = med.dose.trim();
				doses.push({
					name: med.name,
					strength: dose || 'Medicine',
					form: 'Self-reported',
					frequency: dose,
					sig: null,
					schedule_detail: dose || 'Self-reported medicine',
					date_range: dateRange,
					prescriber: report.added_by || 'Self-reported',
					report_id: report.id
				});
			}
			continue;
		}
		doses.push({
			name: report.title,
			strength: 'Treatment',
			form: 'Self-reported',
			frequency: '',
			sig: null,
			schedule_detail: 'Self-reported treatment',
			date_range: dateRange,
			prescriber: report.added_by || 'Self-reported',
			anytime: true,
			report_id: report.id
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
	allow: async ({ request, locals }) => decideRequest(locals, request, true),
	deny: async ({ request, locals }) => decideRequest(locals, request, false)
};

async function decideRequest(locals: App.Locals, request: Request, allow: boolean) {
	if (locals.circle) {
		if (!locals.circle.accept_access) {
			return fail(403, { message: 'You cannot answer requests for this chart.' });
		}
		const data = await request.formData();
		const result = await trusteeDecide(locals.circle.actorId, locals.circle.pid, Number(data.get('id')), allow);
		if ('error' in result) return fail(400, { message: result.error });
		redirect(303, `/patient?notice=${encodeURIComponent(allow ? 'Request allowed' : 'Request declined')}`);
	}
	return answerChartRequest(locals, request, allow, '/patient');
}
