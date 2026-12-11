import { error } from '@sveltejs/kit';
import { requireSoloChart } from '#lib/server/guard';
import { soloAcknowledgeLab, soloLabById } from '#lib/server/solo';

export async function load({ params, parent }) {
	const { doctor, patient } = await parent();
	const lab = await soloLabById(patient.id, Number(params.labId), doctor.id);
	if (!lab) error(404, 'Lab not found');
	return { patient, lab };
}

export const actions = {
	acknowledge: async ({ params, locals }) => {
		const { doctor, patient } = await requireSoloChart(locals, params.pid);
		const lab = await soloLabById(patient.id, Number(params.labId), doctor.id);
		if (!lab) error(404, 'Lab not found');
		await soloAcknowledgeLab(Number(params.labId), patient.id, doctor.id);
		return { acknowledged: true };
	}
};
