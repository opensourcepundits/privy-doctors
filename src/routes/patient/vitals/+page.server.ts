import { error, fail, redirect } from '@sveltejs/kit';
import { eyesOn } from '#lib/eyes';
import { actingPatient, deleteSelfVital, labsFor, logVital, patientForUser, portalPatientFor, vitalsFor } from '#lib/server/clinic';

export async function load({ locals }) {
	if (!locals.user) redirect(303, '/login');
	const patient = await portalPatientFor(locals);
	if (!patient) redirect(303, '/login');
	const hidePrivate = Boolean(locals.circle);
	const [vitals, rawLabs] = await Promise.all([vitalsFor(patient.id), labsFor(patient.id)]);
	const labs = hidePrivate ? rawLabs.filter((row) => !eyesOn(row.eyes_only)) : rawLabs;
	return { vitals, labs };
}

export const actions = {
	log: async ({ request, locals }) => {
		if (locals.circle) return fail(403, { message: 'This chart is read-only from My circle.' });
		if (!locals.user) error(401, 'Sign in required');
		const patient = await actingPatient(locals.user);
		if (!patient) error(404, 'Patient not found');
		const data = await request.formData();
		const systolic = Number(data.get('systolic'));
		const diastolic = Number(data.get('diastolic'));
		const heartRate = Number(data.get('heartRate'));
		if (!systolic || !diastolic || !heartRate) return { message: 'Enter blood pressure and heart rate.' };
		const recordedAt = String(data.get('recorded_at') ?? '').trim();
		await logVital(patient.id, systolic, diastolic, heartRate, 'Self-reported', recordedAt || null);
		redirect(303, '/patient/vitals?notice=Reading saved and transmitted');
	},
	remove: async ({ request, locals }) => {
		if (locals.circle) return fail(403, { message: 'This chart is read-only from My circle.' });
		if (!locals.user || locals.user.role !== 'patient') return fail(401, { message: 'Sign in required.' });
		const patient = await patientForUser(locals.user.id);
		if (!patient) return fail(404, { message: 'Patient not found.' });
		const data = await request.formData();
		const removed = await deleteSelfVital(patient.id, Number(data.get('id')));
		if (!removed) return fail(400, { message: 'Only self-reported readings can be removed from your chart.' });
		redirect(303, '/patient/vitals?notice=Removed%20from%20chart');
	}
};
