import { error, redirect } from '@sveltejs/kit';
import { medicineTags } from '#lib/doses';
import { medicinesCatalog, recordMedicineUse } from '#lib/server/clinic';
import { requireSoloChart } from '#lib/server/guard';
import {
	soloAddConsultOrder,
	soloAddPrescriptionPhoto,
	soloConsultForChart,
	soloFileSignedMedication,
	soloRemoveConsultOrder,
	soloRemovePrescriptionPhoto,
	soloSetFiledCompletion,
	soloUpdateConsultMedication
} from '#lib/server/solo';
import { acceptPrescriptionPhoto } from '#lib/server/uploads';

function completionDate(value: FormDataEntryValue | null) {
	const text = String(value ?? '').trim();
	if (!text) return null;
	if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
	return text;
}

async function context(locals: App.Locals, pid: string, consultId: number) {
	const { doctor, patient } = await requireSoloChart(locals, pid);
	const consult = await soloConsultForChart(patient.id, consultId, doctor.id);
	if (!consult) error(404, 'Consultation not found');
	if (consult.status === 'in_session' && consult.doctor_id === doctor.id) {
		redirect(303, `/doctors/app/patients/${patient.pid}/consult/orders`);
	}
	if (consult.status !== 'signed' || consult.doctor_id !== doctor.id) {
		error(403, 'Only the doctor who signed this consultation can edit the prescription.');
	}
	return { doctor, patient, consult };
}

export async function load({ params, locals }) {
	const { doctor, patient, consult } = await context(locals, params.pid, Number(params.id));
	const medicines = await medicinesCatalog();
	return { doctor, patient, consult, medicines };
}

export const actions = {
	medication: async ({ request, params, locals }) => {
		const { consult, doctor } = await context(locals, params.pid, Number(params.id));
		const data = await request.formData();
		const title = String(data.get('title') ?? '').trim();
		if (!title) return { message: 'Name the medication.' };
		const instruction = String(data.get('note') ?? '').trim();
		if (instruction.length > 300) return { message: 'Keep instructions to 300 characters or fewer.' };
		const completes = completionDate(data.get('completes_on'));
		if (completes === false) return { message: 'Enter a valid completion date for this medicine.' };
		const prescriptionCompletes = completionDate(data.get('prescription_completes_on'));
		if (prescriptionCompletes === false) return { message: 'Enter a valid completion date for the prescription.' };
		if (prescriptionCompletes) await soloSetFiledCompletion(consult.id, doctor.id, prescriptionCompletes);
		const tagText = medicineTags([...data.getAll('frequency'), ...data.getAll('meal')].map(String)).text;
		const orderId = Number(data.get('id'));
		if (orderId) {
			const result = await soloUpdateConsultMedication(consult.id, orderId, doctor.id, doctor.name, title, completes, tagText, instruction);
			if ('error' in result) return { message: result.error };
			return { saved: true };
		}
		await soloAddConsultOrder(consult.id, doctor.id, 'medication', title, '', instruction, completes, tagText);
		await recordMedicineUse(doctor.id, doctor.name, title, '');
		await soloFileSignedMedication(consult.id, doctor.id, title, completes, tagText, instruction);
		return { saved: true };
	},
	completion: async ({ request, params, locals }) => {
		const { consult, doctor } = await context(locals, params.pid, Number(params.id));
		const data = await request.formData();
		const completes = completionDate(data.get('completes_on'));
		if (completes === false) return { message: 'Enter a valid completion date for the prescription.' };
		await soloSetFiledCompletion(consult.id, doctor.id, completes);
		return { saved: true };
	},
	remove: async ({ request, params, locals }) => {
		const { consult, doctor } = await context(locals, params.pid, Number(params.id));
		const data = await request.formData();
		await soloRemoveConsultOrder(Number(data.get('id')), consult.id, doctor.id);
		return { saved: true };
	},
	photo: async ({ request, params, locals }) => {
		const { consult, doctor } = await context(locals, params.pid, Number(params.id));
		const data = await request.formData();
		const file = data.get('photo');
		if (!(file instanceof File)) return { message: 'Choose a photo of the prescription.' };
		const accepted = await acceptPrescriptionPhoto(file);
		if ('error' in accepted) return { message: accepted.error };
		try {
			const saved = await soloAddPrescriptionPhoto(consult.id, doctor.id, accepted.name, accepted.bytes, accepted.ext, accepted.type);
			if (saved && 'error' in saved) return { message: saved.error };
		} catch (err) {
			console.error(err);
			return { message: 'The photo could not be saved. Choose a smaller JPEG or PNG and try again.' };
		}
		return { saved: true };
	},
	removePhoto: async ({ request, params, locals }) => {
		const { consult, doctor } = await context(locals, params.pid, Number(params.id));
		const data = await request.formData();
		await soloRemovePrescriptionPhoto(Number(data.get('id')), consult.id, doctor.id);
		return { saved: true };
	}
};
