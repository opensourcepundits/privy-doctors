import { error, fail, redirect } from '@sveltejs/kit';
import { actingPatient, addPrescriptionItemNote, deleteSelfPrescription, prescriptionsFor, removePrescriptionItemNote } from '#lib/server/clinic';

export async function load({ parent }) {
	const { patient } = await parent();
	return { prescriptions: await prescriptionsFor(patient.id) };
}

async function reader(locals: App.Locals) {
	if (!locals.user) error(401, 'Sign in required');
	const patient = await actingPatient(locals.user);
	if (!patient) error(404, 'Patient not found');
	return patient;
}

export const actions = {
	note: async ({ request, locals }) => {
		const patient = await reader(locals);
		const data = await request.formData();
		const item = Number(data.get('item'));
		const result = await addPrescriptionItemNote(patient.id, item, String(data.get('body') ?? ''));
		if ('error' in result) return fail(400, { noteMessage: result.error, noteItem: item });
		return { noted: true };
	},
	removeNote: async ({ request, locals }) => {
		const patient = await reader(locals);
		const data = await request.formData();
		const result = await removePrescriptionItemNote(patient.id, Number(data.get('id')));
		if ('error' in result) return fail(400, { noteMessage: result.error });
		return { removed: true };
	},
	removeSelf: async ({ request, locals }) => {
		if (!locals.user || locals.user.role !== 'patient') return fail(401, { noteMessage: 'Sign in required.' });
		const patient = await reader(locals);
		const data = await request.formData();
		const removed = await deleteSelfPrescription(patient.id, Number(data.get('id')));
		if (!removed) return fail(400, { noteMessage: 'Only self-reported items can be removed from your chart.' });
		redirect(303, '/patient/prescriptions?notice=Removed%20from%20chart');
	}
};
