import type { Handle } from '@sveltejs/kit/hooks';
import { setClockProvider } from '#lib/format';
import { userFromSession } from '#lib/server/auth';
import { currentUserClock, resolveUserClock, runWithUserClock } from '#lib/server/clock';

setClockProvider(currentUserClock);

export const handle: Handle = async ({ event, resolve }) => {
	const clock = resolveUserClock(event.cookies, event.request);
	return runWithUserClock(clock, async () => {
		event.locals.user = await userFromSession(event.cookies.get('sid'));
		const response = await resolve(event);
		response.headers.set('X-Content-Type-Options', 'nosniff');
		response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
		response.headers.set('X-Frame-Options', 'DENY');
		return response;
	});
};
