import { fail, redirect } from '@sveltejs/kit';
import { createSession, sessionCookie } from '#lib/server/auth';
import { registerPatient } from '#lib/server/clinic';
import { hashPassword } from '#lib/server/password';

const sexes = ['Female', 'Male'] as const;

function safeShareNext(value: string | null | undefined) {
	const text = (value ?? '').trim();
	return /^\/share\/[0-9a-f]{48}$/.test(text) ? text : '';
}

export function load({ locals, url }) {
	const next = safeShareNext(url.searchParams.get('next'));
	if (locals.user) {
		if (next) redirect(303, next);
		if (locals.user.role === 'patient') redirect(303, '/patient');
		if (locals.user.role === 'doctor') redirect(303, '/doctor');
	}
	return { next };
}

export const actions = {
	default: async ({ request, cookies, url }) => {
		const data = await request.formData();
		const next = safeShareNext(String(data.get('next') ?? url.searchParams.get('next') ?? ''));
		const firstName = String(data.get('firstName') ?? '').trim();
		const lastName = String(data.get('lastName') ?? '').trim();
		const otherNames = String(data.get('otherNames') ?? '').trim();
		const email = String(data.get('email') ?? '').trim().toLowerCase();
		const password = String(data.get('password') ?? '');
		const sex = String(data.get('sex') ?? '').trim();
		const dob = String(data.get('dob') ?? '').trim();
		const phone = String(data.get('phone') ?? '').trim();
		const nic = String(data.get('nic') ?? '').trim();
		const passport = String(data.get('passport') ?? '').trim();
		const entered = { firstName, lastName, otherNames, email, sex, dob, phone, nic, passport };
		if (!firstName || !lastName) return fail(400, { ...entered, message: 'Enter your name.' });
		if (otherNames.length > 120) return fail(400, { ...entered, message: 'Keep other names to 120 characters.' });
		if (!email.includes('@')) return fail(400, { ...entered, message: 'Enter a valid email.' });
		if (password.length < 8) return fail(400, { ...entered, message: 'Use a password of at least 8 characters.' });
		if (!sexes.includes(sex as (typeof sexes)[number])) return fail(400, { ...entered, message: 'Choose Female or Male.' });
		const identity = /^[A-Za-z0-9][A-Za-z0-9\s-]{4,31}$/;
		if (!nic && !passport) return fail(400, { ...entered, message: 'Enter a NIC or a passport number.' });
		if (nic && !identity.test(nic)) return fail(400, { ...entered, message: 'Enter a NIC using letters and numbers.' });
		if (passport && !identity.test(passport)) return fail(400, { ...entered, message: 'Enter a passport number using letters and numbers.' });
		const created = await registerPatient({
			email,
			passwordHash: hashPassword(password),
			firstName,
			lastName,
			otherNames,
			sex,
			dob,
			phone,
			nic,
			passport
		});
		if ('error' in created) return fail(400, { ...entered, message: created.error });
		const sid = await createSession(created.userId);
		cookies.set('sid', sid, sessionCookie(url));
		if (next) redirect(303, next);
		if (created.joined) {
			redirect(303, '/patient/history?notice=' + encodeURIComponent('Your clinic consultations are on this timeline.'));
		}
		redirect(303, '/patient');
	}
};
