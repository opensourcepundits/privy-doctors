import { fail } from '@sveltejs/kit';
import { liveDay } from '#lib/format';
import { readMonitoringPlanForm } from '#lib/monitoring';
import {
	completedConsultsByDoctor,
	linkableSelfMedicines,
	linkSelfMedicineToConsult,
	linkSelfMonitoringToConsult,
	monitoringEntriesForPatient,
	monitoringPlansForPatient,
	updateMonitoringPlan
} from '#lib/server/clinic';
import { requireChart } from '#lib/server/guard';

export async function load({ parent, url }) {
	const { doctor, patient } = await parent();
	const [plans, allEntries, completedConsults, selfMedicines] = await Promise.all([
		monitoringPlansForPatient(patient.id, { forDoctor: true }),
		monitoringEntriesForPatient(patient.id),
		completedConsultsByDoctor(patient.id, doctor.id),
		linkableSelfMedicines(patient.id)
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
		completedConsults,
		selfMedicines,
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
	},
	linkToConsult: async ({ request, params, locals }) => {
		const { doctor, patient } = await requireChart(locals, params.pid);
		const data = await request.formData();
		const target = String(data.get('target') ?? '').trim();
		const consultId = Number(data.get('consultation_id'));
		if (!Number.isInteger(consultId) || consultId <= 0) {
			return fail(400, { linkError: 'Choose one of your completed consultations.' });
		}
		const match = /^(plan|report):(\d+)$/.exec(target);
		if (!match) {
			return fail(400, { linkError: 'Choose a self-reported task or medicine to link.' });
		}
		const kind = match[1];
		const itemId = Number(match[2]);
		const result =
			kind === 'plan'
				? await linkSelfMonitoringToConsult(patient.id, doctor.id, itemId, consultId)
				: await linkSelfMedicineToConsult(patient.id, doctor.id, itemId, consultId);
		if ('error' in result) return fail(400, { linkError: result.error });
		return { linked: true };
	}
};
