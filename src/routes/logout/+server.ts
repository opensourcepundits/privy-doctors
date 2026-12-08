import { redirect } from '@sveltejs/kit';
import { deleteSession, sessionCookie, userFromSession } from '#lib/server/auth';
import { CIRCLE_COOKIE, circleCookieOptions } from '#lib/server/circle';

export const POST = async ({ cookies, url }) => {
	const user = await userFromSession(cookies.get('sid'));
	await deleteSession(cookies.get('sid'));
	const { path, httpOnly, sameSite, secure } = sessionCookie(url);
	cookies.delete('sid', { path, httpOnly, sameSite, secure });
	const circleOpts = circleCookieOptions(url);
	cookies.delete(CIRCLE_COOKIE, {
		path: circleOpts.path,
		httpOnly: circleOpts.httpOnly,
		sameSite: circleOpts.sameSite,
		secure: circleOpts.secure
	});
	redirect(303, user?.role === 'doctor' ? '/doctors/login' : '/login');
};
