import { fail } from '@sveltejs/kit';
import { liveDay } from '#lib/format';
import { readMonitoringPlanForm } from '#lib/monitoring';
import { monitoringEntriesForPatient, monitoringPlansForPatient, updateMonitoringPlan } from '#lib/server/clinic';
import { requireChart } from '#lib/server/guard';

export async function load({ parent, url }) {
	const { patient } = await parent();
	const [plans, allEntries] = await Promise.all([
		monitoringPlansForPatient(patient.id, { forDoctor: true }),
		monitoringEntriesForPatient(patient.id)
	]);
	const visibleIds = new Set(plans.map((plan) => plan.id));
	const entries = allEntries.filter((entry) => visibleIds.has(entry.plan_id));
	const requestedPlan = Number(url.searchParams.get('plan'));
	const initialPlanIds =
		Number.isInteger(requestedPlan) && visibleIds.has(requestedPlan)
			? [requestedPlan]
			: plans.filter((p) => p.status === 'active').slice(0, 2).map((p) => p.id);

	return {
		today: liveDay(),
		plans,
		entries,
		initialPlanIds: initialPlanIds.length ? initialPlanIds : plans.slice(0, 1).map((p) => p.id)
	};
}

export const actions = {
	updateMonitoring: async ({ request, params, locals }) => {
		const { patient } = await requireChart(locals, params.pid);
		const data = await request.formData();
		const planId = Number(data.get('plan_id'));
		if (!Number.isInteger(planId) || planId <= 0) return fail(400, { message: 'Monitoring plan not found.' });
		const parsed = readMonitoringPlanForm(data, liveDay());
		if ('error' in parsed) return fail(400, { message: parsed.error });
		const updated = await updateMonitoringPlan(patient.id, planId, parsed.value);
		if ('error' in updated) return fail(400, { message: updated.error });
		return { updatedPlan: planId };
	}
};
