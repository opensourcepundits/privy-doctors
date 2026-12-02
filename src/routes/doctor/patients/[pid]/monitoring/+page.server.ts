import { liveDay } from '#lib/format';
import { monitoringEntriesForPatient, monitoringPlansForPatient } from '#lib/server/clinic';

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
