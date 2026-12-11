import { redirect } from '@sveltejs/kit';
import { SOLO_DOCTOR_COOKIE } from '#lib/server/solo-mode';

export function load({ locals, cookies }) {
	if (!locals.user) redirect(303, '/login');
	if (locals.user.role === 'doctor') {
		redirect(303, cookies.get(SOLO_DOCTOR_COOKIE) === '1' ? '/doctors/app' : '/doctor');
	}
	redirect(303, '/patient');
}
