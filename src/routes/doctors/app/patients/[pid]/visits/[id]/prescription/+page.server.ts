import { error, redirect } from '@sveltejs/kit';
import { requireSoloChart } from '#lib/server/guard';
import { soloConsultForEncounterEdit } from '#lib/server/solo';

export async function load({ params, locals }) {
	const { doctor, patient } = await requireSoloChart(locals, params.pid);
	const result = await soloConsultForEncounterEdit(patient.id, Number(params.id), doctor.id);
	if ('error' in result) error(result.error === 'Consultation not found.' ? 404 : 403, result.error);
	redirect(303, `/doctors/app/patients/${patient.pid}/consults/${result.consultId}/prescription`);
}
