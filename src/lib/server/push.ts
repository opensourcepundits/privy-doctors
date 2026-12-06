import { sendNotification } from 'web-push';
import { VAPID_PRIVATE_KEY, VAPID_PUBLIC_KEY, VAPID_SUBJECT } from '$app/env/private';
import {
	DEFAULT_NOTIFICATION_PREFERENCES,
	type NotificationPreferences,
	type PushCategory,
	type PushSettingsState
} from '#lib/notifications';
import { client } from './db';

const DEFAULT_VAPID_SUBJECT = 'mailto:notifications@careos.app';

function readEnv(name: string, fallback: string | undefined) {
	const raw = process.env[name]?.trim() || fallback?.trim() || '';
	return raw.replace(/^["']|["']$/g, '').trim();
}

function cleanVapidKey(value: string) {
	return value.replace(/\s+/g, '').replace(/=+$/g, '');
}

function normalizeSubject(raw: string) {
	const trimmed = raw.trim();
	if (!trimmed) return DEFAULT_VAPID_SUBJECT;
	if (trimmed.startsWith('mailto:') || trimmed.startsWith('https://')) return trimmed;
	if (trimmed.includes('@') && !trimmed.includes(' ')) return `mailto:${trimmed}`;
	return DEFAULT_VAPID_SUBJECT;
}

function vapidConfig() {
	const publicKey = cleanVapidKey(
		readEnv('VAPID_PUBLIC_KEY', VAPID_PUBLIC_KEY) || readEnv('PUBLIC_VAPID_PUBLIC_KEY', undefined)
	);
	const privateKey = cleanVapidKey(readEnv('VAPID_PRIVATE_KEY', VAPID_PRIVATE_KEY));
	const subject = normalizeSubject(readEnv('VAPID_SUBJECT', VAPID_SUBJECT));
	if (!publicKey || !privateKey) return null;
	return { publicKey, privateKey, subject };
}

export function vapidPublicKey() {
	return vapidConfig()?.publicKey ?? null;
}

export function pushConfigured() {
	return vapidConfig() !== null;
}

function isMissingPushRelation(error: unknown) {
	if (!error || typeof error !== 'object') return false;
	const rec = error as { code?: unknown; message?: unknown };
	const code = typeof rec.code === 'string' ? rec.code : '';
	const message = typeof rec.message === 'string' ? rec.message : '';
	return (
		code === '42P01' ||
		code === '42703' ||
		/relation "(push_subscriptions|notification_preferences)" does not exist/i.test(message)
	);
}

function sanitizeUrl(url: string | null | undefined, fallback: string) {
	if (typeof url !== 'string') return fallback;
	const trimmed = url.trim();
	if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return fallback;
	return trimmed;
}

export async function notificationPreferencesFor(userId: number): Promise<NotificationPreferences> {
	try {
		const [row] = await client<NotificationPreferences[]>`
			SELECT
				push_enabled,
				tasks_assigned,
				appointment_requested,
				appointment_approved,
				appointment_cancelled,
				chart_access_requested,
				invoice_issued,
				consultation_finalized,
				chart_access_approved,
				self_report_alert,
				colleague_joined
			FROM notification_preferences
			WHERE user_id = ${userId}
		`;
		if (!row) return { ...DEFAULT_NOTIFICATION_PREFERENCES };
		return {
			push_enabled: Boolean(row.push_enabled),
			tasks_assigned: Boolean(row.tasks_assigned),
			appointment_requested: Boolean(row.appointment_requested),
			appointment_approved: Boolean(row.appointment_approved),
			appointment_cancelled: Boolean(row.appointment_cancelled),
			chart_access_requested: Boolean(row.chart_access_requested),
			invoice_issued: Boolean(row.invoice_issued),
			consultation_finalized: Boolean(row.consultation_finalized),
			chart_access_approved: Boolean(row.chart_access_approved),
			self_report_alert: Boolean(row.self_report_alert),
			colleague_joined: Boolean(row.colleague_joined)
		};
	} catch (error) {
		if (isMissingPushRelation(error)) return { ...DEFAULT_NOTIFICATION_PREFERENCES };
		throw error;
	}
}

export async function saveNotificationPreferences(
	userId: number,
	patch: Partial<NotificationPreferences>
): Promise<{ ok: true; preferences: NotificationPreferences } | { error: string }> {
	try {
		const current = await notificationPreferencesFor(userId);
		const next: NotificationPreferences = {
			push_enabled: patch.push_enabled ?? current.push_enabled,
			tasks_assigned: patch.tasks_assigned ?? current.tasks_assigned,
			appointment_requested: patch.appointment_requested ?? current.appointment_requested,
			appointment_approved: patch.appointment_approved ?? current.appointment_approved,
			appointment_cancelled: patch.appointment_cancelled ?? current.appointment_cancelled,
			chart_access_requested: patch.chart_access_requested ?? current.chart_access_requested,
			invoice_issued: patch.invoice_issued ?? current.invoice_issued,
			consultation_finalized: patch.consultation_finalized ?? current.consultation_finalized,
			chart_access_approved: patch.chart_access_approved ?? current.chart_access_approved,
			self_report_alert: patch.self_report_alert ?? current.self_report_alert,
			colleague_joined: patch.colleague_joined ?? current.colleague_joined
		};
		await client`
			INSERT INTO notification_preferences (
				user_id,
				push_enabled,
				tasks_assigned,
				appointment_requested,
				appointment_approved,
				appointment_cancelled,
				chart_access_requested,
				invoice_issued,
				consultation_finalized,
				chart_access_approved,
				self_report_alert,
				colleague_joined,
				updated_at
			) VALUES (
				${userId},
				${next.push_enabled},
				${next.tasks_assigned},
				${next.appointment_requested},
				${next.appointment_approved},
				${next.appointment_cancelled},
				${next.chart_access_requested},
				${next.invoice_issued},
				${next.consultation_finalized},
				${next.chart_access_approved},
				${next.self_report_alert},
				${next.colleague_joined},
				now()
			)
			ON CONFLICT (user_id) DO UPDATE SET
				push_enabled = EXCLUDED.push_enabled,
				tasks_assigned = EXCLUDED.tasks_assigned,
				appointment_requested = EXCLUDED.appointment_requested,
				appointment_approved = EXCLUDED.appointment_approved,
				appointment_cancelled = EXCLUDED.appointment_cancelled,
				chart_access_requested = EXCLUDED.chart_access_requested,
				invoice_issued = EXCLUDED.invoice_issued,
				consultation_finalized = EXCLUDED.consultation_finalized,
				chart_access_approved = EXCLUDED.chart_access_approved,
				self_report_alert = EXCLUDED.self_report_alert,
				colleague_joined = EXCLUDED.colleague_joined,
				updated_at = now()
		`;
		return { ok: true, preferences: next };
	} catch (error) {
		if (isMissingPushRelation(error)) {
			return { error: 'Notification tables or columns are not up to date yet. Run the database SQL first.' };
		}
		throw error;
	}
}

export async function pushDeviceCount(userId: number): Promise<{ count: number; tablesReady: boolean }> {
	try {
		const [row] = await client<{ count: number }[]>`
			SELECT COUNT(*)::int AS count FROM push_subscriptions WHERE user_id = ${userId}
		`;
		return { count: row?.count ?? 0, tablesReady: true };
	} catch (error) {
		if (isMissingPushRelation(error)) return { count: 0, tablesReady: false };
		throw error;
	}
}

export async function hasPushSubscription(userId: number, endpoint: string): Promise<boolean> {
	const trimmed = endpoint.trim();
	if (!trimmed) return false;
	try {
		const [row] = await client<{ id: number }[]>`
			SELECT id FROM push_subscriptions WHERE user_id = ${userId} AND endpoint = ${trimmed} LIMIT 1
		`;
		return Boolean(row);
	} catch (error) {
		if (isMissingPushRelation(error)) return false;
		throw error;
	}
}

export async function pushSettingsForUser(userId: number): Promise<PushSettingsState> {
	const cfg = vapidConfig();
	const [preferences, devices] = await Promise.all([
		notificationPreferencesFor(userId),
		pushDeviceCount(userId)
	]);
	return {
		configured: cfg !== null,
		publicKey: cfg?.publicKey ?? null,
		preferences,
		deviceCount: devices.count,
		tablesReady: devices.tablesReady
	};
}

export function validPushEndpoint(raw: string) {
	const endpoint = raw.trim();
	if (!endpoint || endpoint.length > 2048) return null;
	try {
		const parsed = new URL(endpoint);
		if (parsed.protocol !== 'https:') return null;
		return parsed.href;
	} catch {
		return null;
	}
}

export async function savePushSubscription(
	userId: number,
	input: { endpoint: string; p256dh: string; auth: string },
	userAgent: string | null
): Promise<{ ok: true; deviceCount: number } | { error: string }> {
	const endpoint = validPushEndpoint(input.endpoint);
	const p256dh = input.p256dh.trim();
	const auth = input.auth.trim();
	if (!endpoint || !p256dh || !auth || p256dh.length > 512 || auth.length > 512) {
		return { error: 'Invalid browser push subscription.' };
	}
	const agent = userAgent ? userAgent.trim().slice(0, 300) : null;
	try {
		await client`
			INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, user_agent, created_at, updated_at)
			VALUES (${userId}, ${endpoint}, ${p256dh}, ${auth}, ${agent}, now(), now())
			ON CONFLICT (endpoint) DO UPDATE SET
				user_id = EXCLUDED.user_id,
				p256dh = EXCLUDED.p256dh,
				auth = EXCLUDED.auth,
				user_agent = EXCLUDED.user_agent,
				updated_at = now()
		`;
		const { count } = await pushDeviceCount(userId);
		return { ok: true, deviceCount: count };
	} catch (error) {
		if (isMissingPushRelation(error)) {
			return { error: 'Notification tables are not created yet. Run the database SQL first.' };
		}
		throw error;
	}
}

export async function removePushSubscription(
	userId: number,
	endpoint: string
): Promise<{ ok: true; deviceCount: number } | { error: string }> {
	const trimmed = endpoint.trim();
	if (!trimmed) return { error: 'Missing subscription endpoint.' };
	try {
		await client`
			DELETE FROM push_subscriptions
			WHERE user_id = ${userId} AND endpoint = ${trimmed}
		`;
		const { count } = await pushDeviceCount(userId);
		return { ok: true, deviceCount: count };
	} catch (error) {
		if (isMissingPushRelation(error)) return { ok: true, deviceCount: 0 };
		throw error;
	}
}

export async function removeAllPushSubscriptions(userId: number) {
	try {
		await client`DELETE FROM push_subscriptions WHERE user_id = ${userId}`;
	} catch (error) {
		if (!isMissingPushRelation(error)) throw error;
	}
}

type PushPayload = {
	title: string;
	body: string;
	url?: string | null;
	tag?: string;
	category?: PushCategory;
	force?: boolean;
};

export async function sendPushNotification(
	userId: number | null,
	payload: PushPayload
): Promise<{ sent: number; failed: number; total: number; skipped: boolean; errors: string[] }> {
	if (!userId) return { sent: 0, failed: 0, total: 0, skipped: true, errors: [] };
	const cfg = vapidConfig();
	if (!cfg) return { sent: 0, failed: 0, total: 0, skipped: true, errors: ['VAPID keys are not configured.'] };

	try {
		if (!payload.force) {
			const prefs = await notificationPreferencesFor(userId);
			if (!prefs.push_enabled) return { sent: 0, failed: 0, total: 0, skipped: true, errors: [] };
			if (payload.category && !prefs[payload.category]) {
				return { sent: 0, failed: 0, total: 0, skipped: true, errors: [] };
			}
		}

		const subscriptions = await client<
			{ id: number; endpoint: string; p256dh: string; auth: string }[]
		>`
			SELECT id, endpoint, p256dh, auth
			FROM push_subscriptions
			WHERE user_id = ${userId}
		`;
		if (!subscriptions.length) return { sent: 0, failed: 0, total: 0, skipped: false, errors: [] };

		const body = JSON.stringify({
			title: payload.title,
			body: payload.body,
			url: sanitizeUrl(payload.url, '/'),
			tag: payload.tag ?? payload.category ?? 'careos'
		});

		const options = {
			vapidDetails: {
				subject: cfg.subject,
				publicKey: cfg.publicKey,
				privateKey: cfg.privateKey
			},
			TTL: 60 * 60 * 12,
			urgency: 'high' as const
		};

		let sent = 0;
		let failed = 0;
		const expiredIds: number[] = [];
		const errors: string[] = [];

		await Promise.all(
			subscriptions.map(async (sub) => {
				try {
					await sendNotification(
						{
							endpoint: sub.endpoint,
							keys: { p256dh: sub.p256dh, auth: sub.auth }
						},
						body,
						options
					);
					sent += 1;
				} catch (error) {
					failed += 1;
					const statusCode =
						error && typeof error === 'object' && 'statusCode' in error
							? Number((error as { statusCode?: unknown }).statusCode)
							: 0;
					const respBody =
						error && typeof error === 'object' && 'body' in error && typeof (error as { body?: unknown }).body === 'string'
							? (error as { body: string }).body.trim().slice(0, 140)
							: '';
					const message = error instanceof Error ? error.message : 'Push delivery error';
					const detail = statusCode
						? `HTTP ${statusCode}${respBody ? `: ${respBody}` : ''}`
						: message;
					errors.push(detail);
					if (statusCode === 404 || statusCode === 410) {
						expiredIds.push(sub.id);
					} else {
						console.error('Web Push delivery failed:', detail, error);
					}
				}
			})
		);

		if (expiredIds.length) {
			await Promise.all(
				expiredIds.map((id) =>
					client`DELETE FROM push_subscriptions WHERE id = ${id}`.catch(() => null)
				)
			);
		}

		return { sent, failed, total: subscriptions.length, skipped: false, errors };
	} catch (error) {
		if (!isMissingPushRelation(error)) {
			console.error('Web Push dispatch error:', error);
		}
		const message = error instanceof Error ? error.message : 'Unexpected push error';
		return { sent: 0, failed: 0, total: 0, skipped: true, errors: [message] };
	}
}

export async function sendTestPush(userId: number, role: 'doctor' | 'patient') {
	return sendPushNotification(userId, {
		title: 'careOS notifications active',
		body:
			role === 'doctor'
				? 'Push alerts for appointments and patient updates are working on this device.'
				: 'Push alerts for tasks and appointments are working on this device.',
		url: role === 'doctor' ? '/doctor/profile' : '/patient/profile',
		tag: `careos-test-${Date.now()}`,
		force: true
	});
}
