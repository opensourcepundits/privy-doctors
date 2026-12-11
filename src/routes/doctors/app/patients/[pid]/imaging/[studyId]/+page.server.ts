import { error } from '@sveltejs/kit';
import { soloChartForPatient } from '#lib/server/solo';

export async function load({ params, parent }) {
	const { doctor, patient } = await parent();
	const chart = await soloChartForPatient(patient.id, { id: doctor.id, name: String(doctor.name ?? '') });
	const study = chart.imaging.find((item) => Number(item.id) === Number(params.studyId)) ?? null;
	if (!study) error(404, 'Study not found');
	return { patient, study };
}
