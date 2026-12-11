import { error } from '@sveltejs/kit';
import { requestRefill } from '#lib/server/clinic';
import { requireSoloChart } from '#lib/server/guard';
import { soloPrescriptionById } from '#lib/server/solo';

export async function load({ params, parent }) {
	const { doctor, patient } = await parent();
	const prescription = await soloPrescriptionById(
		patient.id,
		Number(params.rxId),
		{ id: doctor.id, name: String(doctor.name ?? '') }
	);
	if (!prescription) error(404, 'Prescription not found');
	return { patient, prescription };
}

export const actions = {
	renew: async ({ params, locals }) => {
		const { doctor, patient } = await requireSoloChart(locals, params.pid);
		const prescription = await soloPrescriptionById(
			patient.id,
			Number(params.rxId),
			{ id: doctor.id, name: String(doctor.name ?? '') }
		);
		if (!prescription) error(404, 'Prescription not found');
		await requestRefill(patient.id, Number(params.rxId));
		return { sent: true };
	}
};
