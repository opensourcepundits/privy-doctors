import { redirect } from '@sveltejs/kit';
import { DEMO_BLOB_READ_WRITE_TOKEN, DEMO_VIDEO_CDN_URL } from '$app/env/private';
import type { DemoPortal } from '#lib/demo-features';
import type { PageServerLoad } from './$types';

const ALLOWED_RETURN_PATHS: Record<DemoPortal, Record<string, string>> = {
	doctor: {
		'/doctor/profile': 'Back to doctor profile'
	},
	patient: {
		'/patient/profile': 'Back to patient profile',
		'/patient/sharing': 'Back to sharing'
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
	const user = locals.user;

	if (!user) {
		redirect(303, requested.startsWith('/doctor') ? '/doctors/login' : '/login');
	}

	const portal: DemoPortal = user.role === 'doctor' ? 'doctor' : 'patient';
	const allowedReturns = ALLOWED_RETURN_PATHS[portal];

	let backHref = portal === 'doctor' ? '/doctor/profile' : '/patient/sharing';
	let backLabel = portal === 'doctor' ? 'Back to profile' : 'Back to sharing';

	if (portal === 'patient' && locals.circle) {
		backHref = '/patient';
		backLabel = 'Back to chart';
	} else if (requested && requested in allowedReturns) {
		backHref = requested;
		backLabel = allowedReturns[requested];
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
