import { error, redirect } from '@sveltejs/kit';
import { CIRCLE_COOKIE, circleCookieOptions, trusteeFor } from '#lib/server/circle';
import { patientForUser } from '#lib/server/clinic';

export async function load({ locals, params, cookies, url }) {
	if (!locals.user || locals.user.role !== 'patient') redirect(303, '/login');
	const actor = await patientForUser(locals.user.id);
	if (!actor) redirect(303, '/login');
	const access = await trusteeFor(actor.id, params.pid);
	if (!access) error(404, 'That chart is not shared with you');
	cookies.set(CIRCLE_COOKIE, access.pid, circleCookieOptions(url));
	redirect(303, '/patient');
}
