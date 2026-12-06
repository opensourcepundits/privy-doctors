import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import {
	hasPushSubscription,
	pushSettingsForUser,
	removeAllPushSubscriptions,
	removePushSubscription,
	savePushSubscription
} from '#lib/server/push';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

export const GET: RequestHandler = async ({ locals, url }) => {
	if (!locals.user) {
		return json({ error: 'Sign in required.' }, { status: 401, headers: NO_STORE });
	}
	const endpoint = url.searchParams.get('endpoint')?.trim() ?? '';
	const [settings, subscribed] = await Promise.all([
		pushSettingsForUser(locals.user.id),
		endpoint ? hasPushSubscription(locals.user.id, endpoint) : Promise.resolve(false)
	]);
	return json({ ...settings, subscribed }, { headers: NO_STORE });
};

export const POST: RequestHandler = async ({ locals, request }) => {
	if (!locals.user) {
		return json({ error: 'Sign in required.' }, { status: 401, headers: NO_STORE });
	}
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return json({ error: 'Invalid JSON body.' }, { status: 400, headers: NO_STORE });
	}
	const rec = body && typeof body === 'object' ? (body as Record<string, unknown>) : null;
	const keys =
		rec?.keys && typeof rec.keys === 'object' ? (rec.keys as Record<string, unknown>) : null;
	const endpoint = typeof rec?.endpoint === 'string' ? rec.endpoint : '';
	const p256dh = typeof keys?.p256dh === 'string' ? keys.p256dh : '';
	const auth = typeof keys?.auth === 'string' ? keys.auth : '';

	const result = await savePushSubscription(
		locals.user.id,
		{ endpoint, p256dh, auth },
		request.headers.get('user-agent')
	);
	if ('error' in result) {
		return json({ error: result.error }, { status: 400, headers: NO_STORE });
	}
	return json({ ok: true, deviceCount: result.deviceCount }, { headers: NO_STORE });
};

export const DELETE: RequestHandler = async ({ locals, request }) => {
	if (!locals.user) {
		return json({ error: 'Sign in required.' }, { status: 401, headers: NO_STORE });
	}
	let body: unknown = null;
	try {
		body = await request.json();
	} catch {
		// Allow empty body when clearing via query/default
	}
	const rec = body && typeof body === 'object' ? (body as Record<string, unknown>) : null;
	if (rec?.all === true) {
		await removeAllPushSubscriptions(locals.user.id);
		return json({ ok: true, deviceCount: 0 }, { headers: NO_STORE });
	}
	const endpoint = typeof rec?.endpoint === 'string' ? rec.endpoint : '';
	if (!endpoint) {
		return json({ error: 'Subscription endpoint is required.' }, { status: 400, headers: NO_STORE });
	}
	const result = await removePushSubscription(locals.user.id, endpoint);
	if ('error' in result) {
		return json({ error: result.error }, { status: 400, headers: NO_STORE });
	}
	return json({ ok: true, deviceCount: result.deviceCount }, { headers: NO_STORE });
};
