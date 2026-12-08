import { error, fail, redirect } from '@sveltejs/kit';
import { eyesOn } from '#lib/eyes';
import { removeAddedScan } from '#lib/server/circle';
import { imagingById, patientForUser } from '#lib/server/clinic';

export async function load({ params, parent }) {
	const { patient, circle } = await parent();
	const study = await imagingById(patient.id, Number(params.studyId));
	if (!study || (circle && eyesOn(study.eyes_only))) error(404, 'Study not found');
	return { study };
}

export const actions = {
	remove: async ({ params, locals }) => {
		if (locals.circle) return fail(403, { message: 'This chart is read-only from My circle.' });
		if (!locals.user || locals.user.role !== 'patient') redirect(303, '/login');
		const patient = await patientForUser(locals.user.id);
		if (!patient) redirect(303, '/login');
		const removed = await removeAddedScan(patient.id, Number(params.studyId));
		if (!removed) return fail(400, { message: 'That scan is not one you can remove.' });
		redirect(303, '/patient/history?view=images&notice=Scan%20removed');
	}
};
