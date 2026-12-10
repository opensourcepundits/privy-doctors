import { fail, redirect } from '@sveltejs/kit';
import QRCode from 'qrcode';
import {
	actingPatient,
	activeAccessCode,
	createAccessCode,
	ensureRecordToken,
	patientForUser,
	recordPayload
} from '#lib/server/clinic';

export function load({ locals }: { locals: App.Locals }) {
	if (locals.circle) redirect(303, '/patient');
	const preview = locals.user?.role === 'doctor';
	const patientPromise = locals.user ? actingPatient(locals.user) : Promise.resolve(null);
	return {
		pass: patientPromise.then(async (patient) => {
			if (!patient) return { qr: '', code: null };
			const token = await ensureRecordToken(patient.id);
			const svg = await QRCode.toString(recordPayload(token), {
				type: 'svg',
				margin: 1,
				errorCorrectionLevel: 'M',
				width: 208
			});
			return {
				qr: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
				code: preview ? null : await activeAccessCode(patient.id)
			};
		})
	};
}

export const actions = {
	code: async ({ locals }) => {
		if (locals.circle) return fail(403, { message: 'Not available while viewing a circle chart.' });
		if (!locals.user || locals.user.role !== 'patient') redirect(303, '/login');
		const patient = await patientForUser(locals.user.id);
		if (!patient) redirect(303, '/login');
		await createAccessCode(patient.id);
		redirect(303, `/patient/sharing?notice=${encodeURIComponent('Access code created')}`);
	}
};
