import { error } from '@sveltejs/kit';
import { soloImagingById } from '#lib/server/solo';

export async function load({ params, parent }) {
	const { doctor, patient } = await parent();
	const study = await soloImagingById(patient.id, Number(params.studyId), doctor.id);
	if (!study) error(404, 'Study not found');
	return { patient, study };
}
