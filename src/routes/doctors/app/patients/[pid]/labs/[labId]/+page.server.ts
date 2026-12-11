import { error } from '@sveltejs/kit';
import { acknowledgeLab } from '#lib/server/clinic';
import { requireSoloChart } from '#lib/server/guard';
import { soloLabById } from '#lib/server/solo';

export async function load({ params, parent }) {
	const { doctor, patient } = await parent();
	const lab = await soloLabById(patient.id, Number(params.labId), { id: doctor.id, name: String(doctor.name ?? '') });
	if (!lab) error(404, 'Lab not found');
	return { patient, lab };
}

export const actions = {
	acknowledge: async ({ params, locals }) => {
		const { doctor, patient } = await requireSoloChart(locals, params.pid);
		const lab = await soloLabById(patient.id, Number(params.labId), { id: doctor.id, name: String(doctor.name ?? '') });
		if (!lab) error(404, 'Lab not found');
		await acknowledgeLab(Number(params.labId), patient.id);
		return { acknowledged: true };
	}
};
