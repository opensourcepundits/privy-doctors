import { DEMO_BLOB_READ_WRITE_TOKEN, DEMO_VIDEO_CDN_URL } from '$app/env/private';
import type { DemoPortal } from '#lib/demo-features';
import type { PageServerLoad } from './$types';

const AUTHED_RETURN_PATHS: Record<DemoPortal, Record<string, string>> = {
	doctor: {
		'/doctor/profile': 'Back to doctor profile'
	},
	patient: {
		'/patient/profile': 'Back to patient profile',
		'/patient/sharing': 'Back to sharing'
	}
};

const PUBLIC_RETURN_PATHS: Record<DemoPortal, Record<string, string>> = {
	doctor: {
		'/doctors/login': 'Back to doctor sign in'
	},
	patient: {
		'/login': 'Back to sign in',
		'/register': 'Back to registration'
	}
};

function envValue(name: string, fallback: string | undefined): string {
	return (process.env[name]?.trim() || fallback?.trim() || '').trim();
}

function publicBlobDemoBase(token: string): string {
	const [, , , storeId = ''] = token.split('_');
	if (!storeId) return '';
	return `https://${storeId.toLowerCase()}.public.blob.vercel-storage.com/demo`;
}

export const load: PageServerLoad = async ({ locals, url }) => {
	const requested = url.searchParams.get('from') ?? '';
	const requestedPortal = url.searchParams.get('portal');
	const user = locals.user;

	let portal: DemoPortal;
	let backHref: string;
	let backLabel: string;

	if (user) {
		portal = user.role === 'doctor' ? 'doctor' : 'patient';
		const allowedReturns = AUTHED_RETURN_PATHS[portal];
		backHref = portal === 'doctor' ? '/doctor/profile' : '/patient/sharing';
		backLabel = portal === 'doctor' ? 'Back to profile' : 'Back to sharing';

		if (portal === 'patient' && locals.circle) {
			backHref = '/patient';
			backLabel = 'Back to chart';
		} else if (requested && requested in allowedReturns) {
			backHref = requested;
			backLabel = allowedReturns[requested];
		}
	} else {
		if (
			requested === '/doctors/login' ||
			requested === '/doctor' ||
			requested.startsWith('/doctor/') ||
			requestedPortal === 'doctor'
		) {
			portal = 'doctor';
		} else {
			portal = 'patient';
		}

		const allowedReturns = PUBLIC_RETURN_PATHS[portal];
		backHref = portal === 'doctor' ? '/doctors/login' : '/login';
		backLabel = portal === 'doctor' ? 'Doctor sign in' : 'Sign in';

		if (requested && requested in allowedReturns) {
			backHref = requested;
			backLabel = allowedReturns[requested];
		}
	}

	const explicitCdnBase = envValue('DEMO_VIDEO_CDN_URL', DEMO_VIDEO_CDN_URL).replace(/\/+$/, '');
	const demoBlobToken = envValue('DEMO_BLOB_READ_WRITE_TOKEN', DEMO_BLOB_READ_WRITE_TOKEN);
	const videoCdnBase = explicitCdnBase || publicBlobDemoBase(demoBlobToken);

	return {
		portal,
		backHref,
		backLabel,
		videoCdnBase
	};
};
