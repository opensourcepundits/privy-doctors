import { fail, redirect } from '@sveltejs/kit';
import { isShareEventKind, issueEventShare, revokeEventShare } from '#lib/server/event-shares';

export function load({ locals }) {
	if (locals.user?.role === 'doctor') redirect(303, '/doctor');
	if (locals.user?.role === 'patient') redirect(303, '/patient/history');
	redirect(303, '/login');
}

export const actions = {
	create: async ({ locals, request, url }) => {
		if (!locals.user) return fail(401, { message: 'Sign in to share this event.' });
		const data = await request.formData();
		const kind = data.get('kind');
		const id = Number(data.get('id'));
		const pid = String(data.get('pid') ?? '').trim();
		const rotate = data.get('rotate') === '1';
		const deviceNow = String(data.get('device_now') ?? '').trim();

		if (!isShareEventKind(kind) || !Number.isInteger(id) || id <= 0) {
			return fail(400, { message: 'That event cannot be shared.' });
		}

		const result = await issueEventShare({
			user: locals.user,
			kind,
			eventId: id,
			pid: pid || undefined,
			rotate,
			deviceNow: deviceNow || undefined
		});
		if (!result.ok) {
			return fail(result.status, { message: result.error });
		}

		return {
			link: `${url.origin}/share/${result.token}`,
			expiresAt: result.expiresAt,
			eventTitle: result.eventTitle
		};
	},

	revoke: async ({ locals, request }) => {
		if (!locals.user) return fail(401, { message: 'Sign in to revoke this share link.' });
		const data = await request.formData();
		const kind = data.get('kind');
		const id = Number(data.get('id'));
		const pid = String(data.get('pid') ?? '').trim();
		const deviceNow = String(data.get('device_now') ?? '').trim();

		if (!isShareEventKind(kind) || !Number.isInteger(id) || id <= 0) {
			return fail(400, { message: 'That share link could not be revoked.' });
		}

		const result = await revokeEventShare({
			user: locals.user,
			kind,
			eventId: id,
			pid: pid || undefined,
			deviceNow: deviceNow || undefined
		});
		if (!result.ok) {
			return fail(result.status, { message: result.error });
		}

		return { revoked: true };
	}
};
