import { DEMO_BLOB_READ_WRITE_TOKEN, DEMO_VIDEO_CDN_URL } from '$app/env/private';
import type { DemoPortal } from '#lib/demo-features';
import type { PageServerLoad } from './$types';

const ALLOWED_RETURN_PATHS: Record<string, string> = {
	'/doctor/profile': 'Back to doctor profile',
	'/patient/profile': 'Back to patient profile',
	'/patient/sharing': 'Back to sharing',
	'/login': 'Back to sign in',
	'/doctors/login': 'Back to doctor sign in',
	'/register': 'Back to registration'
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

	let backHref = '/login';
	let backLabel = 'Sign in';

	if (requested && requested in ALLOWED_RETURN_PATHS) {
		backHref = requested;
		backLabel = ALLOWED_RETURN_PATHS[requested];
	} else if (user?.role === 'doctor') {
		backHref = '/doctor/profile';
		backLabel = 'Back to profile';
	} else if (user?.role === 'patient') {
		backHref = '/patient/profile';
		backLabel = 'Back to profile';
	}

	let initialPortal: DemoPortal = 'doctor';
	if (requestedPortal === 'doctor' || requestedPortal === 'patient') {
		initialPortal = requestedPortal;
	} else if (requested === '/patient/profile' || requested === '/patient/sharing' || requested === '/login' || requested === '/register') {
		initialPortal = 'patient';
	} else if (requested === '/doctor/profile' || requested === '/doctors/login') {
		initialPortal = 'doctor';
	} else if (user?.role === 'patient') {
		initialPortal = 'patient';
	}

	const explicitCdnBase = envValue('DEMO_VIDEO_CDN_URL', DEMO_VIDEO_CDN_URL).replace(/\/+$/, '');
	const demoBlobToken = envValue('DEMO_BLOB_READ_WRITE_TOKEN', DEMO_BLOB_READ_WRITE_TOKEN);
	const videoCdnBase = explicitCdnBase || publicBlobDemoBase(demoBlobToken);

	return {
		userRole: user?.role ?? null,
		initialPortal,
		backHref,
		backLabel,
		videoCdnBase
	};
};
