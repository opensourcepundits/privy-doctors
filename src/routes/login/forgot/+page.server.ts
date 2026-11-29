import { fail, redirect } from '@sveltejs/kit';
import { requestPasswordReset } from '#lib/server/password-reset';

function carriedEmail(url: URL) {
	const email = String(url.searchParams.get('email') ?? '').trim();
	if (!email || email.length > 120) return '';
	return email;
}

export function load({ locals, url }) {
	if (locals.user?.role === 'patient') redirect(303, '/patient');
	if (locals.user?.role === 'doctor') redirect(303, '/doctor');
	return { email: carriedEmail(url) };
}

export const actions = {
	default: async ({ request, url }) => {
		const data = await request.formData();
		const email = String(data.get('email') ?? '').trim().toLowerCase();
		if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) {
			return fail(400, { email, message: 'Enter a valid email.' });
		}
		const result = await requestPasswordReset(email, 'patient', url.origin);
		if ('error' in result) return fail(400, { email, message: result.error });
		return { email, sent: true, devLink: 'devLink' in result ? result.devLink : undefined };
	}
};
