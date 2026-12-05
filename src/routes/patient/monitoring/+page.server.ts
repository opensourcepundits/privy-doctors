import { fail, redirect } from '@sveltejs/kit';
import { buildFullCalendarEvents } from '#lib/care-calendar';
import { liveDay } from '#lib/format';
import { buildMedGraphData } from '#lib/med-graphs';
import { readMonitoringPlanForm } from '#lib/monitoring';
import {
	actingPatient,
	allDoseLogsFor,
	certificatesForPatient,
	createSelfMonitoringPlan,
	deleteMonitoringEntry,
	deleteSelfMonitoringPlan,
	encountersFor,
	imagingFor,
	labsFor,
	logMonitoringEntry,
	monitoringEntriesForPatient,
	monitoringPlansForPatient,
	patientAppointments,
	patientForUser,
	prescriptionsFor,
	selfReportsFor,
	setMonitoringPlanStatus,
	updateMonitoringPlan,
	vaccinationsForPatient
} from '#lib/server/clinic';

export async function load({ locals, url }) {
	const today = liveDay();
	const emptyMeds = { series: [], points: [] };
	if (!locals.user) {
		return {
			today,
			plans: [],
			entries: [],
			initialPlanIds: [],
			medGraphs: emptyMeds,
			calendarEvents: [],
			initialView: 'tracking' as const
		};
	}
	const patient = await actingPatient(locals.user);
	if (!patient) {
		return {
			today,
			plans: [],
			entries: [],
			initialPlanIds: [],
			medGraphs: emptyMeds,
			calendarEvents: [],
			initialView: 'tracking' as const
		};
	}
	const [
		plans,
		entries,
		prescriptions,
		doseLogs,
		selfReports,
		appointments,
		encounters,
		labs,
		imaging,
		vaccinations,
		certificates
	] = await Promise.all([
		monitoringPlansForPatient(patient.id),
		monitoringEntriesForPatient(patient.id),
		prescriptionsFor(patient.id),
		allDoseLogsFor(patient.id),
		selfReportsFor(patient.id),
		patientAppointments(patient.id),
		encountersFor(patient.id),
		labsFor(patient.id),
		imagingFor(patient.id),
		vaccinationsForPatient(patient.id),
		certificatesForPatient(patient.id)
	]);
	const requested = Number(url.searchParams.get('plan'));
	const initialPlanIds =
		Number.isInteger(requested) && plans.some((p) => p.id === requested)
			? [requested]
			: plans.filter((p) => p.status === 'active').slice(0, 2).map((p) => p.id);

	const medInput = {
		prescriptions,
		doseLogs,
		monitoringPlans: plans,
		monitoringEntries: entries,
		selfReports,
		today
	};

	const medGraphs = buildMedGraphData(medInput);
	const calendarEvents = buildFullCalendarEvents({
		...medInput,
		appointments: [...appointments.today, ...appointments.upcoming],
		encounters,
		labs,
		imaging,
		vaccinations,
		certificates
	});

	const viewParam = url.searchParams.get('view');
	const initialView =
		viewParam === 'meds'
			? ('meds' as const)
			: viewParam === 'calendar'
				? ('calendar' as const)
				: ('tracking' as const);

	return {
		today,
		plans,
		entries,
		initialPlanIds: initialPlanIds.length ? initialPlanIds : plans.slice(0, 1).map((p) => p.id),
		medGraphs,
		calendarEvents,
		initialView
	};
}

export const actions = {
	createMonitoring: async ({ request, locals }) => {
		if (!locals.user || locals.user.role !== 'patient') return fail(401, { message: 'Sign in required.' });
		const patient = await patientForUser(locals.user.id);
		if (!patient) return fail(401, { message: 'Sign in required.' });
		const data = await request.formData();
		const parsed = readMonitoringPlanForm(data, liveDay());
		if ('error' in parsed) return fail(400, { message: parsed.error, monitoringBuilder: true });
		const created = await createSelfMonitoringPlan(patient.id, parsed.value);
		if ('error' in created) return fail(400, { message: created.error, monitoringBuilder: true });
		redirect(303, `/patient/monitoring?plan=${created.id}&notice=${encodeURIComponent('Monitoring plan created')}`);
	},
	logMonitoring: async ({ request, locals }) => {
		if (!locals.user || locals.user.role !== 'patient') return fail(401, { message: 'Sign in required.' });
		const patient = await patientForUser(locals.user.id);
		if (!patient) return fail(401, { message: 'Sign in required.' });
		const data = await request.formData();
		const planId = Number(data.get('plan_id'));
		if (!Number.isInteger(planId) || planId <= 0) return fail(400, { message: 'Choose a monitoring plan.' });
		const result = await logMonitoringEntry(patient.id, planId, data);
		if ('error' in result) return fail(400, { message: result.error });
		return { logged: result.id, planId: result.planId };
	},
	toggleMonitoringStatus: async ({ request, locals }) => {
		if (!locals.user || locals.user.role !== 'patient') return fail(401, { message: 'Sign in required.' });
		const patient = await patientForUser(locals.user.id);
		if (!patient) return fail(401, { message: 'Sign in required.' });
		const data = await request.formData();
		const planId = Number(data.get('plan_id'));
		const next = String(data.get('status') ?? '');
		if (!Number.isInteger(planId) || (next !== 'active' && next !== 'paused' && next !== 'completed')) {
			return fail(400, { message: 'Invalid status change.' });
		}
		await setMonitoringPlanStatus(patient.id, planId, next);
		return { updatedPlan: planId };
	},
	updateMonitoring: async ({ request, locals }) => {
		if (!locals.user || locals.user.role !== 'patient') return fail(401, { message: 'Sign in required.' });
		const patient = await patientForUser(locals.user.id);
		if (!patient) return fail(401, { message: 'Sign in required.' });
		const data = await request.formData();
		const planId = Number(data.get('plan_id'));
		if (!Number.isInteger(planId) || planId <= 0) return fail(400, { message: 'Monitoring plan not found.' });
		const parsed = readMonitoringPlanForm(data, liveDay());
		if ('error' in parsed) return fail(400, { message: parsed.error });
		const updated = await updateMonitoringPlan(patient.id, planId, parsed.value);
		if ('error' in updated) return fail(400, { message: updated.error });
		return { updatedPlan: planId };
	},
	deleteEntry: async ({ request, locals }) => {
		if (!locals.user || locals.user.role !== 'patient') return fail(401, { message: 'Sign in required.' });
		const patient = await patientForUser(locals.user.id);
		if (!patient) return fail(401, { message: 'Sign in required.' });
		const data = await request.formData();
		const entryId = Number(data.get('entry_id'));
		if (!Number.isInteger(entryId) || entryId <= 0) return fail(400, { message: 'Reading not found.' });
		await deleteMonitoringEntry(patient.id, entryId);
		return { deletedEntry: entryId };
	},
	deletePlan: async ({ request, locals }) => {
		if (!locals.user || locals.user.role !== 'patient') return fail(401, { message: 'Sign in required.' });
		const patient = await patientForUser(locals.user.id);
		if (!patient) return fail(401, { message: 'Sign in required.' });
		const data = await request.formData();
		const planId = Number(data.get('plan_id'));
		const removed = await deleteSelfMonitoringPlan(patient.id, planId);
		if (!removed) return fail(400, { message: 'Only self-started tracking plans can be removed from your chart.' });
		redirect(303, '/patient/monitoring?notice=Removed%20from%20chart');
	}
};
