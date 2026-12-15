import type { Handle } from '@sveltejs/kit/hooks';
import { setClockProvider } from '#lib/format';
import { userFromSession } from '#lib/server/auth';
import { CIRCLE_COOKIE, circleCookieOptions, isAllowedCirclePath, resolveCircleSession } from '#lib/server/circle';
import { currentUserClock, resolveUserClock, runWithUserClock } from '#lib/server/clock';
import { client } from '#lib/server/db';
import { runInSoloMode } from '#lib/server/solo-mode';
import { runWithChartViewer, type ChartViewer } from '#lib/server/viewer-context';

setClockProvider(currentUserClock);

export const handle: Handle = async ({ event, resolve }) => {
	const clock = resolveUserClock(event.cookies, event.request);
	const solo = event.url.pathname.startsWith('/doctors/app');
	return runWithUserClock(clock, () =>
		runInSoloMode(solo, async () => {
		event.locals.user = await userFromSession(event.cookies.get('sid'));
		event.locals.circle = null;

		const circlePid = event.cookies.get(CIRCLE_COOKIE);
		if (circlePid) {
			if (event.locals.user?.role === 'patient') {
				event.locals.circle = await resolveCircleSession(event.locals.user.id, circlePid);
			}
			if (!event.locals.circle) {
				const { path, httpOnly, sameSite, secure } = circleCookieOptions(event.url);
				event.cookies.delete(CIRCLE_COOKIE, { path, httpOnly, sameSite, secure });
			}
		}

		if (
			event.locals.circle &&
			event.url.pathname.startsWith('/patient') &&
			!isAllowedCirclePath(event.url.pathname, event.locals.circle) &&
			event.request.method !== 'GET' &&
			event.request.method !== 'HEAD'
		) {
			return new Response('Not allowed while viewing a circle chart', { status: 403 });
		}

		let viewer: ChartViewer | null = null;
		if (event.locals.user?.role === 'patient') {
			viewer = { role: 'patient' };
		} else if (event.locals.user?.role === 'doctor') {
			const [doc] = await client<{ id: number }[]>`
				SELECT id FROM doctors WHERE user_id = ${event.locals.user.id} LIMIT 1
			`;
			if (doc) viewer = { role: 'doctor', doctorId: Number(doc.id) };
		}

		const response = await runWithChartViewer(viewer, () => resolve(event));
		response.headers.set('X-Content-Type-Options', 'nosniff');
		response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
		response.headers.set('X-Frame-Options', 'DENY');
		return response;
		})
	);
};
