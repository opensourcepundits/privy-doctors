import { error } from '@sveltejs/kit';
import { visitByEncounter } from '#lib/server/clinic';

export async function load({ params, parent }) {
	const { patient, preview } = await parent();
	const record = await visitByEncounter(patient.id, Number(params.id), 0, patient.pid);
	if (!record) error(404, 'Consultation not found');
	return { patient, record, encounterId: Number(params.id), preview };
}
