import { fail } from '@sveltejs/kit';
import { liveDay } from '#lib/format';
import { readMonitoringPlanForm } from '#lib/monitoring';
import { monitoringEntriesForPatient, monitoringPlansForPatient, updateMonitoringPlan } from '#lib/server/clinic';
import { requireSoloChart } from '#lib/server/guard';

export async function load({ parent, url }) {
	const { doctor, patient } = await parent();
	const [allPlans, allEntries] = await Promise.all([
		monitoringPlansForPatient(patient.id, { forDoctor: true }),
		monitoringEntriesForPatient(patient.id)
	]);
	const plans = allPlans.filter((plan) => plan.source === 'ordered' && Number(plan.doctor_id) === doctor.id);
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
		const { doctor, patient } = await requireSoloChart(locals, params.pid);
		const data = await request.formData();
		const planId = Number(data.get('plan_id'));
		if (!Number.isInteger(planId) || planId <= 0) return fail(400, { message: 'Monitoring plan not found.' });
		const existing = await monitoringPlansForPatient(patient.id, { forDoctor: true });
		if (!existing.some((plan) => plan.id === planId && plan.source === 'ordered' && Number(plan.doctor_id) === doctor.id)) {
			return fail(404, { message: 'Monitoring plan not found.' });
		}
		const parsed = readMonitoringPlanForm(data, liveDay());
		if ('error' in parsed) return fail(400, { message: parsed.error });
		const updated = await updateMonitoringPlan(patient.id, planId, parsed.value);
		if ('error' in updated) return fail(400, { message: updated.error });
		return { updatedPlan: planId };
	}
};
