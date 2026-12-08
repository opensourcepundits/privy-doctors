import { redirect } from '@sveltejs/kit';
import { CIRCLE_COOKIE, circleCookieOptions } from '#lib/server/circle';

export const POST = async ({ cookies, url }) => {
	const { path, httpOnly, sameSite, secure } = circleCookieOptions(url);
	cookies.delete(CIRCLE_COOKIE, { path, httpOnly, sameSite, secure });
	redirect(303, `/patient?notice=${encodeURIComponent('Returned to your account')}`);
};
