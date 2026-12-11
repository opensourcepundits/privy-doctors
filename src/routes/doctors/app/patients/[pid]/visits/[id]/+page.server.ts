import { error } from '@sveltejs/kit';
import { soloVisitByEncounter } from '#lib/server/solo';

export async function load({ params, parent }) {
	const { doctor, patient } = await parent();
	const record = await soloVisitByEncounter(
		patient.id,
		Number(params.id),
		{ id: doctor.id, name: String(doctor.name ?? '') },
		patient.pid
	);
	if (!record) error(404, 'Consultation not found');
	return { patient, record, encounterId: Number(params.id) };
}
