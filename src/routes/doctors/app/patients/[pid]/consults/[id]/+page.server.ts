import { error, redirect } from '@sveltejs/kit';
import { deleteConsult } from '#lib/server/clinic';
import { requireSoloChart } from '#lib/server/guard';
import { soloVisitByConsult } from '#lib/server/solo';

export async function load({ params, parent }) {
	const { doctor, patient } = await parent();
	const record = await soloVisitByConsult(
		patient.id,
		Number(params.id),
		{ id: doctor.id, name: String(doctor.name ?? '') },
		patient.pid
	);
	if (!record) error(404, 'Consultation not found');
	return { patient, record, consultId: Number(params.id) };
}

export const actions = {
	delete: async ({ params, locals }) => {
		const { doctor, patient } = await requireSoloChart(locals, params.pid);
		const result = await deleteConsult(Number(params.id), doctor.id, patient.id);
		if ('error' in result) {
			redirect(303, `/doctors/app/patients/${patient.pid}/consults/${params.id}?notice=${encodeURIComponent(result.error)}`);
		}
		redirect(303, `/doctors/app/patients/${patient.pid}?tab=consults&notice=${encodeURIComponent('Consultation deleted')}`);
	}
};
