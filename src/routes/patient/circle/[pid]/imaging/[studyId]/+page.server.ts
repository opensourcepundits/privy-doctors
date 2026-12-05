import { error, redirect } from '@sveltejs/kit';
import { eyesOn } from '#lib/eyes';
import { trusteeFor } from '#lib/server/circle';
import { imagingById, patientForUser } from '#lib/server/clinic';

export async function load({ locals, params }) {
	if (!locals.user || locals.user.role !== 'patient') redirect(303, '/login');
	const actor = await patientForUser(locals.user.id);
	if (!actor) redirect(303, '/login');
	const access = await trusteeFor(actor.id, params.pid);
	if (!access?.view_chart) error(404, 'That chart is not shared with you');
	const study = await imagingById(access.ownerId, Number(params.studyId));
	if (!study || eyesOn(study.eyes_only)) error(404, 'Study not found');
	return { access, study };
}
