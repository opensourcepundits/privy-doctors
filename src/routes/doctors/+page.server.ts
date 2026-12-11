import { fail, redirect } from '@sveltejs/kit';
import { authenticate, createSession, deleteSession, sessionCookie } from '#lib/server/auth';
import { CIRCLE_COOKIE, circleCookieOptions } from '#lib/server/circle';
import { doctorForUser } from '#lib/server/clinic';
import { SOLO_DOCTOR_COOKIE, soloCookieOptions } from '#lib/server/solo-mode';

const rejected = 'Those credentials are not recognized.';

export function load({ locals, cookies, url }) {
	if (locals.user?.role === 'doctor' && cookies.get(SOLO_DOCTOR_COOKIE) === '1') {
		redirect(303, '/doctors/app');
	}
	return {
		notice: url.searchParams.get('reset') === '1' ? 'Password updated. Sign in with the new password.' : ''
	};
}

export const actions = {
	default: async ({ request, cookies, url }) => {
		const data = await request.formData();
		const email = String(data.get('email') ?? '').trim().toLowerCase();
		const password = String(data.get('password') ?? '');
		const user = await authenticate(email, password, 'doctor');
		if (!user) return fail(400, { email, message: rejected });
		const doctor = await doctorForUser(user.id);
		if (!doctor) return fail(400, { email, message: rejected });

		const existingSid = cookies.get('sid');
		if (existingSid) await deleteSession(existingSid);

		const sid = await createSession(user.id);
		cookies.set('sid', sid, sessionCookie(url));
		cookies.set(SOLO_DOCTOR_COOKIE, '1', soloCookieOptions(url));

		const circleOpts = circleCookieOptions(url);
		cookies.delete(CIRCLE_COOKIE, {
			path: circleOpts.path,
			httpOnly: circleOpts.httpOnly,
			sameSite: circleOpts.sameSite,
			secure: circleOpts.secure
		});

		redirect(303, '/doctors/app');
	}
};
