import { defineEnvVars } from '@sveltejs/kit/env';

function optional(value: string | undefined) {
	const trimmed = value?.trim();
	return trimmed ? trimmed : undefined;
}

export const variables = defineEnvVars({
	DATABASE_URL: {
		description: 'Pooled Neon connection string. The Vercel Neon integration sets this. Locally it points at Docker Postgres.',
		schema: optional
	},
	DATABASE_URL_UNPOOLED: {
		description: 'Direct Neon connection string for migrations. Set by the Vercel Neon integration.',
		schema: optional
	},
	POSTGRES_URL: {
		description: 'Legacy pooled URL also set by the Vercel Neon integration.',
		schema: optional
	},
	DATA_KEK: {
		description: '32-byte key, base64 or hex, that wraps each patient chart key. Required in production.',
		schema: optional
	},
	KEYS_DATABASE_URL: {
		description:
			'Postgres URL for patient chart keys. Set this in the Vercel project environment. When unset, keys live in DATABASE_URL.',
		schema: optional
	},
	BLOB_READ_WRITE_TOKEN: {
		description:
			'Read-write token for the private Vercel Blob store that holds uploads. Required in production. Local `vite dev` writes to data/uploads when unset.',
		schema: optional
	},
	DEMO_BLOB_READ_WRITE_TOKEN: {
		description:
			'Read-write token for the separate public Vercel Blob store that hosts /demo feature walkthrough videos. Derives the public Blob CDN base URL automatically when DEMO_VIDEO_CDN_URL is unset.',
		schema: optional
	},
	DEMO_VIDEO_CDN_URL: {
		description:
			'Optional explicit CDN base URL (no trailing slash) for /demo walkthrough video clips, overriding DEMO_BLOB_READ_WRITE_TOKEN when set.',
		schema: optional
	},
	RESEND_API_KEY: {
		description: 'Resend API key used to send password reset email. Required in production for forgot password.',
		schema: optional
	},
	MAIL_FROM: {
		description:
			'Sender address for password reset email, such as careOS <reset@example.com>. The address must be allowed by Resend.',
		schema: optional
	},
	VAPID_PUBLIC_KEY: {
		description: 'URL-safe base64 VAPID public key for Web Push notifications. Set in Vercel project environment variables.',
		schema: optional
	},
	VAPID_PRIVATE_KEY: {
		description: 'URL-safe base64 VAPID private key for Web Push notifications. Keep secret; set in Vercel project environment variables.',
		schema: optional
	},
	VAPID_SUBJECT: {
		description: 'VAPID contact URI (mailto: or https:// URL) sent to push services, such as mailto:notifications@careos.app.',
		schema: optional
	}
});
