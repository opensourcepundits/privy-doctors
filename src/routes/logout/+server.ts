import { redirect } from '@sveltejs/kit';
import { deleteSession, sessionCookie, userFromSession } from '#lib/server/auth';
import { CIRCLE_COOKIE, circleCookieOptions } from '#lib/server/circle';
import { SOLO_DOCTOR_COOKIE, soloCookieOptions } from '#lib/server/solo-mode';

export const POST = async ({ cookies, request, url }) => {
	const user = await userFromSession(cookies.get('sid'));
	const wasSolo = cookies.get(SOLO_DOCTOR_COOKIE) === '1';
	let requestedNext = '';
	try {
		const contentType = request.headers.get('content-type') ?? '';
		if (contentType.includes('application/x-www-form-urlencoded') || contentType.includes('multipart/form-data')) {
			const data = await request.formData();
			requestedNext = String(data.get('next') ?? '').trim();
		}
	} catch {
		/* Ignore empty or unreadable form body on logout. */
	}
	await deleteSession(cookies.get('sid'));
	const { path, httpOnly, sameSite, secure } = sessionCookie(url);
	cookies.delete('sid', { path, httpOnly, sameSite, secure });
	const soloOpts = soloCookieOptions(url);
	cookies.delete(SOLO_DOCTOR_COOKIE, {
		path: soloOpts.path,
		httpOnly: soloOpts.httpOnly,
		sameSite: soloOpts.sameSite,
		secure: soloOpts.secure
	});
	const circleOpts = circleCookieOptions(url);
	cookies.delete(CIRCLE_COOKIE, {
		path: circleOpts.path,
		httpOnly: circleOpts.httpOnly,
		sameSite: circleOpts.sameSite,
		secure: circleOpts.secure
	});
	if (requestedNext === '/doctors' || (user?.role === 'doctor' && wasSolo)) {
		redirect(303, '/doctors');
	}
	redirect(303, user?.role === 'doctor' ? '/doctors/login' : '/login');
};
