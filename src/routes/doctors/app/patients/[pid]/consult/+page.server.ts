import { redirect } from '@sveltejs/kit';
import { requireSoloChart } from '#lib/server/guard';
import { soloAddConsultEntry, soloDraftConsult, soloRemoveConsultEntry, soloSaveNarrative } from '#lib/server/solo';

async function context(locals: App.Locals, pid: string) {
	const { doctor, patient } = await requireSoloChart(locals, pid);
	const consult = await soloDraftConsult(patient.id, doctor.id);
	return { doctor, patient, consult };
}

export async function load({ parent }) {
	const { doctor, patient } = await parent();
	const consult = await soloDraftConsult(patient.id, doctor.id);
	return { doctor, patient, consult };
}

export const actions = {
	add: async ({ request, params, locals }) => {
		const { consult, doctor } = await context(locals, params.pid);
		const data = await request.formData();
		const kind = String(data.get('kind') ?? 'Observation');
		const label = String(data.get('label') ?? '').trim();
		const detail = String(data.get('detail') ?? '').trim();
		if (!label) return { message: 'Add a label for the log item.' };
		await soloAddConsultEntry(consult.id, doctor.id, kind, label, detail);
		return { saved: true };
	},
	remove: async ({ request, params, locals }) => {
		const { consult, doctor } = await context(locals, params.pid);
		const data = await request.formData();
		await soloRemoveConsultEntry(Number(data.get('id')), consult.id, doctor.id);
		return { saved: true };
	},
	continue: async ({ request, params, locals }) => {
		const { consult, doctor } = await context(locals, params.pid);
		const data = await request.formData();
		await soloSaveNarrative(consult.id, doctor.id, String(data.get('narrative') ?? ''), String(data.get('modality') ?? 'in_person'));
		redirect(303, `/doctors/app/patients/${params.pid}/consult/orders`);
	}
};
