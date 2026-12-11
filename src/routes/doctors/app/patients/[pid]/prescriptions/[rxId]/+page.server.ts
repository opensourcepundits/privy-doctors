import { error } from '@sveltejs/kit';
import { requireSoloChart } from '#lib/server/guard';
import { soloPrescriptionById, soloRenewPrescription } from '#lib/server/solo';

export async function load({ params, parent }) {
	const { doctor, patient } = await parent();
	const prescription = await soloPrescriptionById(patient.id, Number(params.rxId), doctor.id);
	if (!prescription) error(404, 'Prescription not found');
	return { patient, prescription };
}

export const actions = {
	renew: async ({ params, locals }) => {
		const { doctor, patient } = await requireSoloChart(locals, params.pid);
		const prescription = await soloPrescriptionById(patient.id, Number(params.rxId), doctor.id);
		if (!prescription) error(404, 'Prescription not found');
		await soloRenewPrescription(patient.id, Number(params.rxId), doctor.id);
		return { sent: true };
	}
};
