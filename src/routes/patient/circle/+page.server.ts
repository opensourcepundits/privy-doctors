import { fail, redirect } from '@sveltejs/kit';
import { ageLabel } from '#lib/format';
import {
	CIRCLE_COOKIE,
	addTrusteeByCode,
	addTrusteeByQr,
	addedRecords,
	circleCookieOptions,
	circleLists,
	lookupTrusteeByCode,
	lookupTrusteeByQr,
	removeAddedReport,
	removeAddedScan,
	removeTrustee,
	setTrusteePower,
	trusteeFor
} from '#lib/server/circle';
import { patientForUser } from '#lib/server/clinic';

const powers = new Set(['view_chart', 'accept_access', 'add_records']);

export async function load({ locals, parent }) {
	const { preview } = await parent();
	if (!locals.user || preview) {
		return { preview, trustees: [], sharedWithMe: [], added: { reports: [], scans: [] } };
	}
	const patient = await patientForUser(locals.user.id);
	if (!patient) redirect(303, '/login');
	const [lists, added] = await Promise.all([
		circleLists(patient.id),
		addedRecords(patient.id)
	]);
	return { preview, ...lists, added };
}

export const actions = {
	open: async ({ request, locals, cookies, url }) => {
		const patient = await signedIn(locals);
		if (!patient) redirect(303, '/login');
		const data = await request.formData();
		const pid = String(data.get('pid') ?? '').trim();
		const access = await trusteeFor(patient.id, pid);
		if (!access) return fail(404, { message: 'That chart is not shared with you.' });
		cookies.set(CIRCLE_COOKIE, access.pid, circleCookieOptions(url));
		redirect(303, '/patient');
	},
	lookupScan: async ({ request, locals }) => {
		const patient = await signedIn(locals);
		if (!patient) redirect(303, '/login');
		const data = await request.formData();
		const payload = String(data.get('payload') ?? '').trim();
		const result = await lookupTrusteeByQr(patient.id, payload);
		if ('error' in result) return fail(400, { message: result.error });
		return {
			candidate: {
				pid: result.candidate.pid,
				name: result.candidate.name,
				age: ageLabel(result.candidate.dob, 'years'),
				method: 'qr' as const,
				token: payload
			}
		};
	},
	lookupCode: async ({ request, locals }) => {
		const patient = await signedIn(locals);
		if (!patient) redirect(303, '/login');
		const data = await request.formData();
		const code = String(data.get('code') ?? '');
		const result = await lookupTrusteeByCode(patient.id, code);
		if ('error' in result) return fail(400, { message: result.error, code });
		return {
			candidate: {
				pid: result.candidate.pid,
				name: result.candidate.name,
				age: ageLabel(result.candidate.dob, 'years'),
				method: 'code' as const,
				token: result.code
			},
			code: result.code
		};
	},
	add: async ({ request, locals }) => {
		const patient = await signedIn(locals);
		if (!patient) redirect(303, '/login');
		const data = await request.formData();
		const method = String(data.get('method') ?? '');
		const token = String(data.get('token') ?? '');
		const result =
			method === 'qr'
				? await addTrusteeByQr(patient.id, token)
				: method === 'code'
					? await addTrusteeByCode(patient.id, token)
					: { error: 'Scan their QR code or enter a one-time access code from their profile.' as const };
		if ('error' in result) return fail(400, { message: result.error });
		redirect(303, '/patient/circle?notice=Added%20to%20your%20circle');
	},
	power: async ({ request, locals }) => {
		const patient = await signedIn(locals);
		if (!patient) redirect(303, '/login');
		const data = await request.formData();
		const power = String(data.get('power') ?? '');
		if (!powers.has(power)) return fail(400, { message: 'That permission is not available.' });
		const saved = await setTrusteePower(patient.id, Number(data.get('id')), power, data.get('allow') === 'yes');
		if (!saved) return fail(400, { message: 'That person is not in your circle.' });
		return { saved: power };
	},
	remove: async ({ request, locals }) => {
		const patient = await signedIn(locals);
		if (!patient) redirect(303, '/login');
		const data = await request.formData();
		await removeTrustee(patient.id, Number(data.get('id')));
		redirect(303, '/patient/circle?notice=Removed%20from%20your%20circle');
	},
	removeReport: async ({ request, locals }) => {
		const patient = await signedIn(locals);
		if (!patient) redirect(303, '/login');
		const data = await request.formData();
		const removed = await removeAddedReport(patient.id, Number(data.get('id')));
		if (!removed) return fail(400, { message: 'That treatment is not one you can remove.' });
		redirect(303, '/patient/circle?notice=Treatment%20removed');
	},
	removeScan: async ({ request, locals }) => {
		const patient = await signedIn(locals);
		if (!patient) redirect(303, '/login');
		const data = await request.formData();
		const removed = await removeAddedScan(patient.id, Number(data.get('id')));
		if (!removed) return fail(400, { message: 'That scan is not one you can remove.' });
		redirect(303, '/patient/circle?notice=Scan%20removed');
	}
};

async function signedIn(locals: App.Locals) {
	if (!locals.user || locals.user.role !== 'patient') return null;
	return patientForUser(locals.user.id);
}
