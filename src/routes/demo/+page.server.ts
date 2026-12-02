import type { PageServerLoad } from './$types';

const ALLOWED_RETURN_PATHS: Record<string, string> = {
	'/doctor/profile': 'Back to doctor profile',
	'/patient/profile': 'Back to patient profile',
	'/login': 'Back to sign in',
	'/doctors/login': 'Back to doctor sign in',
	'/register': 'Back to registration'
};

export const load: PageServerLoad = async ({ locals, url }) => {
	const requested = url.searchParams.get('from') ?? '';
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

	return {
		userRole: user?.role ?? null,
		backHref,
		backLabel
	};
};
