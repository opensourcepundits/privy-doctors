import { fail, redirect } from '@sveltejs/kit';
import { buildFullCalendarEvents } from '#lib/care-calendar';
import { eyesOn } from '#lib/eyes';
import { liveDay } from '#lib/format';
import { buildMedGraphData } from '#lib/med-graphs';
import { readMonitoringPlanForm } from '#lib/monitoring';
import {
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
	portalPatientFor,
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
	const patient = await portalPatientFor(locals);
	if (!patient || (locals.circle && !locals.circle.view_chart)) {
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
	const hidePrivate = Boolean(locals.circle);
	const [
		plans,
		rawEntries,
		rawPrescriptions,
		doseLogs,
		rawSelfReports,
		appointments,
		rawEncounters,
		rawLabs,
		rawImaging,
		rawVaccinations,
		certificates
	] = await Promise.all([
		monitoringPlansForPatient(patient.id, hidePrivate ? { forDoctor: true } : undefined),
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
	const visiblePlanIds = new Set(plans.map((plan) => plan.id));
	const entries = hidePrivate ? rawEntries.filter((entry) => visiblePlanIds.has(entry.plan_id)) : rawEntries;
	const prescriptions = hidePrivate ? rawPrescriptions.filter((row) => !eyesOn(row.eyes_only)) : rawPrescriptions;
	const selfReports = hidePrivate ? rawSelfReports.filter((row) => !eyesOn(row.eyes_only)) : rawSelfReports;
	const encounters = hidePrivate ? rawEncounters.filter((row) => !eyesOn(row.eyes_only)) : rawEncounters;
	const labs = hidePrivate ? rawLabs.filter((row) => !eyesOn(row.eyes_only)) : rawLabs;
	const imaging = hidePrivate ? rawImaging.filter((row) => !eyesOn(row.eyes_only)) : rawImaging;
	const vaccinations = hidePrivate ? rawVaccinations.filter((row) => !eyesOn(row.eyes_only)) : rawVaccinations;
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
		if (locals.circle) return fail(403, { message: 'This chart is read-only from My circle.' });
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
		if (locals.circle) {
			if (!locals.circle.view_chart || !locals.circle.add_records) {
				return fail(403, { message: 'You do not have permission to log readings on this chart.' });
			}
			const data = await request.formData();
			const planId = Number(data.get('plan_id'));
			if (!Number.isInteger(planId) || planId <= 0) return fail(400, { message: 'Choose a monitoring plan.' });
			const result = await logMonitoringEntry(locals.circle.ownerId, planId, data, { hidePrivate: true });
			if ('error' in result) return fail(400, { message: result.error });
			return { logged: result.id, planId: result.planId };
		}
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
		if (locals.circle) return fail(403, { message: 'This chart is read-only from My circle.' });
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
		if (locals.circle) return fail(403, { message: 'This chart is read-only from My circle.' });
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
		if (locals.circle) return fail(403, { message: 'This chart is read-only from My circle.' });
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
		if (locals.circle) return fail(403, { message: 'This chart is read-only from My circle.' });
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
