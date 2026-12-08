import { fail, redirect } from '@sveltejs/kit';
import { liveDay } from '#lib/format';
import { readMonitoringPlanForm } from '#lib/monitoring';
import { createSelfMonitoringPlan, patientForUser } from '#lib/server/clinic';

export function load({ locals, url }: { locals: App.Locals; url: URL }) {
	if (locals.circle) redirect(303, '/patient/tasks');
	const fromMonitoring = url.searchParams.get('from') === 'monitoring';
	return {
		today: liveDay(),
		fromMonitoring,
		returnTo: fromMonitoring ? '/patient/monitoring' : '/patient/tasks'
	};
}

export const actions = {
	createMonitoring: async ({ request, locals, url }) => {
		if (locals.circle) {
			return fail(403, { message: 'This chart is read-only from My circle.' });
		}
		if (!locals.user || locals.user.role !== 'patient') {
			return fail(401, { message: 'Sign in as the patient to start a tracking task.' });
		}
		const patient = await patientForUser(locals.user.id);
		if (!patient) return fail(401, { message: 'Sign in required.' });

		const data = await request.formData();
		const parsed = readMonitoringPlanForm(data, liveDay());
		if ('error' in parsed) {
			return fail(400, { message: parsed.error, monitoringBuilder: true });
		}

		const created = await createSelfMonitoringPlan(patient.id, parsed.value);
		if ('error' in created) {
			return fail(400, { message: created.error, monitoringBuilder: true });
		}

		const fromMonitoring = url.searchParams.get('from') === 'monitoring' || data.get('from') === 'monitoring';
		if (fromMonitoring) {
			redirect(303, `/patient/monitoring?plan=${created.id}&notice=${encodeURIComponent('Tracking task started')}`);
		}
		redirect(303, `/patient/tasks?notice=${encodeURIComponent('Tracking task added to your to-do list')}`);
	}
};
