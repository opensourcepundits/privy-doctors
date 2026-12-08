import { fail, redirect } from '@sveltejs/kit';
import { liveDay } from '#lib/format';
import { readMonitoringPlanForm } from '#lib/monitoring';
import { sealPatientFile } from '#lib/server/chart-crypto';
import {
	actingPatient,
	cancelOwnAppointment,
	createSelfMonitoringPlan,
	deleteMonitoringEntry,
	deleteSelfMonitoringPlan,
	logMonitoringEntry,
	monitoringEntriesForPatient,
	monitoringPlansForPatient,
	patientForUser,
	portalPatientFor,
	recordOrderedVaccination,
	rescheduleOwnAppointment,
	saveTaskResult,
	setMonitoringPlanStatus,
	taskOwned,
	tasksForPatient,
	taskVisits,
	updateMonitoringPlan
} from '#lib/server/clinic';
import { optionalImage, saveTaskPdf } from '#lib/server/uploads';

export function load({ locals, url }: { locals: App.Locals; url: URL }) {
	if (url.searchParams.get('new') === 'monitoring') {
		redirect(303, locals.circle ? '/patient/tasks' : '/patient/tasks/new');
	}
	const hidePrivate = Boolean(locals.circle);
	const patientPromise = locals.user ? portalPatientFor(locals) : Promise.resolve(null);
	return {
		today: liveDay(),
		tasks: patientPromise.then((patient) =>
			patient ? tasksForPatient(patient.id, hidePrivate ? { forDoctor: true } : undefined) : []
		),
		visits: patientPromise.then((patient) => (patient ? taskVisits(patient.id) : [])),
		monitoring: patientPromise.then(async (patient) => {
			if (!patient) return { plans: [], entries: [] };
			const [plans, rawEntries] = await Promise.all([
				monitoringPlansForPatient(patient.id, hidePrivate ? { forDoctor: true } : undefined),
				monitoringEntriesForPatient(patient.id)
			]);
			const visiblePlanIds = new Set(plans.map((plan) => plan.id));
			const entries = hidePrivate ? rawEntries.filter((entry) => visiblePlanIds.has(entry.plan_id)) : rawEntries;
			return { plans, entries };
		})
	};
}

export const actions = {
	upload: async ({ request, locals }) => {
		if (locals.circle) return fail(403, { message: 'This chart is read-only from My circle.' });
		if (!locals.user) return fail(401, { message: 'Sign in required.' });
		const patient = await actingPatient(locals.user);
		if (!patient) return fail(401, { message: 'Sign in required.' });
		const data = await request.formData();
		const task = await taskOwned(Number(data.get('task')), patient.id);
		if (!task) return fail(404, { message: 'That task is not on your checklist.' });
		const file = data.get('result');
		if (!(file instanceof File) || file.size === 0) return fail(400, { message: 'Choose a PDF to upload.' });
		if (file.size > 8 * 1024 * 1024) return fail(400, { message: 'The PDF must be 8 MB or smaller.' });
		const bytes = Buffer.from(await file.arrayBuffer());
		if (bytes.subarray(0, 5).toString('utf8') !== '%PDF-') return fail(400, { message: 'Upload a PDF file.' });
		const stored = await saveTaskPdf(task.id, await sealPatientFile(patient.id, bytes));
		const name = file.name.replace(/[/\\]/g, '').slice(0, 120) || 'result.pdf';
		await saveTaskResult(task.id, patient.id, name, stored);
		return { uploaded: task.id };
	},
	vaccination: async ({ request, locals }) => {
		if (locals.circle) return fail(403, { message: 'This chart is read-only from My circle.' });
		if (!locals.user || locals.user.role !== 'patient') return fail(401, { message: 'Sign in as the patient to record a vaccination.' });
		const patient = await patientForUser(locals.user.id);
		if (!patient) return fail(401, { message: 'Sign in as the patient to record a vaccination.' });
		const data = await request.formData();
		const proof = await optionalImage(data.get('proof'));
		if (proof && 'error' in proof) return fail(400, { message: proof.error });
		const result = await recordOrderedVaccination(Number(data.get('task')), patient.id, String(data.get('given_on') ?? ''), proof);
		if ('error' in result) return fail(400, { message: result.error });
		redirect(303, '/patient/tasks?notice=Vaccination recorded on your card');
	},
	reschedule: async ({ request, locals }) => {
		if (locals.circle) return fail(403, { message: 'This chart is read-only from My circle.' });
		if (!locals.user) return fail(401, { message: 'Sign in required.' });
		const patient = await actingPatient(locals.user);
		if (!patient || locals.user.role !== 'patient') return fail(401, { message: 'Sign in required.' });
		const data = await request.formData();
		const result = await rescheduleOwnAppointment(patient.id, Number(data.get('id')), String(data.get('starts_at') ?? ''));
		if ('error' in result) return fail(400, { message: result.error });
		redirect(303, '/patient/tasks?notice=Appointment rescheduled');
	},
	cancel: async ({ request, locals }) => {
		if (locals.circle) return fail(403, { message: 'This chart is read-only from My circle.' });
		if (!locals.user) return fail(401, { message: 'Sign in required.' });
		const patient = await actingPatient(locals.user);
		if (!patient || locals.user.role !== 'patient') return fail(401, { message: 'Sign in required.' });
		const data = await request.formData();
		const result = await cancelOwnAppointment(patient.id, Number(data.get('id')), String(data.get('note') ?? ''));
		if ('error' in result) return fail(400, { message: result.error });
		redirect(303, '/patient/tasks?notice=Appointment cancelled');
	},
	createMonitoring: async ({ request, locals }) => {
		if (locals.circle) return fail(403, { message: 'This chart is read-only from My circle.' });
		if (!locals.user || locals.user.role !== 'patient') return fail(401, { message: 'Sign in as the patient to add a monitoring plan.' });
		const patient = await patientForUser(locals.user.id);
		if (!patient) return fail(401, { message: 'Sign in required.' });
		const data = await request.formData();
		const parsed = readMonitoringPlanForm(data, liveDay());
		if ('error' in parsed) return fail(400, { message: parsed.error, monitoringBuilder: true });
		const created = await createSelfMonitoringPlan(patient.id, parsed.value);
		if ('error' in created) return fail(400, { message: created.error, monitoringBuilder: true });
		redirect(303, `/patient/tasks?notice=${encodeURIComponent('Monitoring plan added to your to-do list')}`);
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
		if (!locals.user || locals.user.role !== 'patient') return fail(401, { message: 'Sign in as the patient to log a reading.' });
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
		redirect(303, '/patient/tasks?notice=Removed%20from%20chart');
	}
};
