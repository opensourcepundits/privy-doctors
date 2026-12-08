import { error } from '@sveltejs/kit';
import { eyesOn } from '#lib/eyes';
import { labById } from '#lib/server/clinic';

export async function load({ params, parent }) {
	const { patient, circle } = await parent();
	const lab = await labById(patient.id, Number(params.labId));
	if (!lab || (circle && eyesOn(lab.eyes_only))) error(404, 'Lab not found');
	return { lab };
}
