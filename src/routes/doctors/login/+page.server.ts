import { fail, redirect } from '@sveltejs/kit';
import { authenticate, createSession, sessionCookie } from '#lib/server/auth';
import { doctorForUser } from '#lib/server/clinic';
import { SOLO_DOCTOR_COOKIE, soloCookieOptions } from '#lib/server/solo-mode';

const rejected = 'Those credentials are not recognized.';

function safeShareNext(value: string | null | undefined) {
	const text = (value ?? '').trim();
	return /^\/share\/[0-9a-f]{48}$/.test(text) ? text : '';
}

export function load({ locals, url }) {
	const next = safeShareNext(url.searchParams.get('next'));
	if (locals.user) {
		if (next) redirect(303, next);
		if (locals.user.role === 'doctor') redirect(303, '/doctor');
		if (locals.user.role === 'patient') redirect(303, '/patient');
	}
	return {
		notice: url.searchParams.get('reset') === '1' ? 'Password updated. Sign in with the new password.' : '',
		next
	};
}

export const actions = {
	default: async ({ request, cookies, url }) => {
		const data = await request.formData();
		const next = safeShareNext(String(data.get('next') ?? url.searchParams.get('next') ?? ''));
		const email = String(data.get('email') ?? '').trim().toLowerCase();
		const password = String(data.get('password') ?? '');
		const user = await authenticate(email, password, 'doctor');
		if (!user) return fail(400, { email, message: rejected });
		const doctor = await doctorForUser(user.id);
		if (!doctor) return fail(400, { email, message: rejected });
		const sid = await createSession(user.id);
		cookies.set('sid', sid, sessionCookie(url));
		const soloOpts = soloCookieOptions(url);
		cookies.delete(SOLO_DOCTOR_COOKIE, {
			path: soloOpts.path,
			httpOnly: soloOpts.httpOnly,
			sameSite: soloOpts.sameSite,
			secure: soloOpts.secure
		});
		redirect(303, next || '/doctor');
	}
};
