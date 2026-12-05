import { redirect } from '@sveltejs/kit';
import { medicineTags } from '#lib/doses';
import { liveDay, restDays } from '#lib/format';
import { readMonitoringPlanForm } from '#lib/monitoring';
import { priorities, priorityOf } from '#lib/priority';
import { addConsultOrder, addPrescriptionPhoto, addReferral, consultCertificate, draftConsult, finalizeConsult, giveVaccination, medicinesCatalog, monitoringPlansForConsult, orderMonitoringPlan, orderVaccination, prescriptionPhotos, recordMedicineUse, referralDoctors, removeConsultCertificate, removeConsultOrder, removePrescriptionPhoto, saveConsultCertificate, setConsultCompletion, updateConsultMedication, vaccinationsForConsult } from '#lib/server/clinic';
import { requireChart } from '#lib/server/guard';
import { acceptPrescriptionPhoto, optionalImage } from '#lib/server/uploads';

function completionDate(value: FormDataEntryValue | null) {
	const text = String(value ?? '').trim();
	if (!text) return null;
	if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
	return text;
}

function chargeAmount(value: string) {
	const text = value.trim().replace(/[$,]/g, '');
	if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
	const amount = Math.round(Number(text) * 100) / 100;
	if (!Number.isFinite(amount) || amount < 0 || amount > 1_000_000) return null;
	return amount;
}

function billDraft(data: FormData) {
	const descriptions = data.getAll('item_description').map((value) => String(value));
	const amounts = data.getAll('item_amount').map((value) => String(value));
	const count = Math.max(descriptions.length, amounts.length);
	return {
		billMode: String(data.get('bill_mode') ?? '') === 'items' ? 'items' : 'total',
		billTotal: String(data.get('bill_total') ?? ''),
		items: Array.from({ length: count }, (_, index) => ({
			description: descriptions[index] ?? '',
			amount: amounts[index] ?? ''
		}))
	};
}

function certificateFields(data: FormData) {
	const reason = String(data.get('reason') ?? '').trim();
	const restFrom = completionDate(data.get('rest_from'));
	const restUntil = completionDate(data.get('rest_until'));
	const issuedOn = completionDate(data.get('issued_on'));
	const draft = {
		reason,
		restFrom: typeof restFrom === 'string' ? restFrom : '',
		restUntil: typeof restUntil === 'string' ? restUntil : '',
		issuedOn: typeof issuedOn === 'string' ? issuedOn : ''
	};
	if (!reason || reason.length > 500) {
		return { ...draft, error: 'Enter the reason in 500 characters or fewer.' };
	}
	if (restFrom === false || !restFrom) return { ...draft, error: 'Enter the first day of certified rest.' };
	if (restUntil === false || !restUntil) return { ...draft, error: 'Enter the last day of certified rest.' };
	if (issuedOn === false || !issuedOn) return { ...draft, error: 'Enter the certificate date.' };
	const days = restDays(restFrom, restUntil);
	if (!days) return { ...draft, error: 'The rest period must end on or after it starts.' };
	if (days > 366) return { ...draft, error: 'Certified rest can cover at most one year.' };
	return { ...draft, days };
}

function chargesFrom(data: FormData) {
	const draft = billDraft(data);
	if (draft.billMode === 'items') {
		const filled = draft.items.filter((item) => item.description.trim() || item.amount.trim());
		if (!filled.length) return { ...draft, error: 'Add at least one charge, or enter only the total.' };
		if (filled.length > 12) return { ...draft, error: 'Keep the bill to 12 charges.' };
		const lines: { description: string; amount: number }[] = [];
		for (const item of filled) {
			const description = item.description.trim();
			if (!description || description.length > 120) {
				return { ...draft, error: 'Name each charge in 120 characters or fewer.' };
			}
			const amount = chargeAmount(item.amount);
			if (amount == null) return { ...draft, error: 'Enter each charge as dollars and cents, such as 80 or 80.00.' };
			lines.push({ description, amount });
		}
		return { ...draft, lines };
	}
	const amount = chargeAmount(draft.billTotal);
	if (amount == null) {
		return { ...draft, error: 'Enter the consultation total as dollars and cents, such as 80 or 80.00.' };
	}
	return { ...draft, lines: [{ description: 'Consultation', amount }] };
}

function filedNotice(filed: { medications?: number; photos?: number; certificate?: boolean } | undefined) {
	if (filed?.medications && filed.certificate) {
		return 'Consultation, prescriptions, medical certificate, and bill saved to this patient record';
	}
	if (filed?.medications) return 'Consultation, prescriptions, and bill saved to this patient record';
	if (filed?.photos && filed.certificate) {
		return 'Consultation saved with a photograph of the prescription and a medical certificate';
	}
	if (filed?.photos) return 'Consultation saved with a photograph of the prescription';
	if (filed?.certificate) return 'Consultation, medical certificate, and bill saved to this patient record';
	return 'Consultation and bill saved to this patient record';
}

async function context(locals: App.Locals, pid: string) {
	const { doctor, patient } = await requireChart(locals, pid);
	const consult = await draftConsult(patient.id, doctor.id);
	return { doctor, patient, consult };
}

export async function load({ parent }) {
	const { doctor, patient } = await parent();
	const consult = await draftConsult(patient.id, doctor.id);
	const [doctors, medicines, photos, certificate, vaccines, monitoringPlans] = await Promise.all([
		referralDoctors().then((rows) => rows.filter((item) => item.id !== doctor.id)),
		medicinesCatalog(),
		prescriptionPhotos(consult.id),
		consultCertificate(consult.id),
		vaccinationsForConsult(consult.id),
		monitoringPlansForConsult(consult.id, patient.id)
	]);
	return { doctor, patient, consult, doctors, medicines, photos, certificate, vaccines, monitoringPlans, today: liveDay() };
}

export const actions = {
	medication: async ({ request, params, locals }) => {
		const { consult, doctor } = await context(locals, params.pid);
		const data = await request.formData();
		const title = String(data.get('title') ?? '').trim();
		if (!title) return { message: 'Name the medication.' };
		const instruction = String(data.get('note') ?? '').trim();
		if (instruction.length > 300) return { message: 'Keep instructions to 300 characters or fewer.' };
		const completes = completionDate(data.get('completes_on'));
		if (completes === false) return { message: 'Enter a valid completion date for this medicine.' };
		const tagText = medicineTags([...data.getAll('frequency'), ...data.getAll('meal')].map(String)).text;
		const orderId = Number(data.get('id'));
		if (orderId) {
			const result = await updateConsultMedication(consult.id, orderId, doctor.id, doctor.name, title, completes, tagText, instruction);
			if ('error' in result) return { message: result.error };
			return { saved: true };
		}
		await addConsultOrder(consult.id, 'medication', title, '', instruction, completes, tagText);
		await recordMedicineUse(doctor.id, doctor.name, title, '');
		return { saved: true };
	},
	referral: async ({ request, params, locals }) => {
		const { consult, doctor } = await context(locals, params.pid);
		const data = await request.formData();
		const result = await addReferral(consult.id, doctor.id, Number(data.get('doctor_id')), String(data.get('note') ?? '').trim());
		if (result.error) return { message: result.error, referral: true };
		return { saved: true };
	},
	test: async ({ request, params, locals }) => {
		const { consult } = await context(locals, params.pid);
		const data = await request.formData();
		const title = String(data.get('title') ?? '').trim();
		if (!title) return { message: 'Name the test.' };
		const priority = priorityOf(String(data.get('detail') ?? ''));
		if (!priority) return { message: `Choose a priority: ${priorities.join(', ')}.` };
		await addConsultOrder(consult.id, 'test', title, priority, '');
		return { saved: true };
	},
	give: async ({ request, params, locals }) => {
		const { consult } = await context(locals, params.pid);
		const data = await request.formData();
		const proof = await optionalImage(data.get('proof'));
		if (proof && 'error' in proof) return { message: proof.error, vaccine: 'give' as const };
		const result = await giveVaccination(
			consult.id,
			{
				name: String(data.get('name') ?? ''),
				givenOn: String(data.get('given_on') ?? ''),
				lot: String(data.get('lot') ?? ''),
				site: String(data.get('site') ?? ''),
				note: String(data.get('note') ?? '')
			},
			proof
		);
		if ('error' in result) return { message: result.error, vaccine: 'give' as const };
		return { saved: true };
	},
	orderVaccine: async ({ request, params, locals }) => {
		const { consult } = await context(locals, params.pid);
		const data = await request.formData();
		const result = await orderVaccination(consult.id, String(data.get('name') ?? ''), String(data.get('note') ?? ''));
		if ('error' in result) return { message: result.error, vaccine: 'order' as const };
		return { saved: true };
	},
	orderMonitoring: async ({ request, params, locals }) => {
		const { consult } = await context(locals, params.pid);
		const data = await request.formData();
		const parsed = readMonitoringPlanForm(data, liveDay());
		if ('error' in parsed) return { message: parsed.error, monitoring: true };
		const result = await orderMonitoringPlan(consult.id, parsed.value);
		if ('error' in result) return { message: result.error, monitoring: true };
		return { saved: true };
	},
	completion: async ({ request, params, locals }) => {
		const { consult } = await context(locals, params.pid);
		const data = await request.formData();
		const completes = completionDate(data.get('completes_on'));
		if (completes === false) return { message: 'Enter a valid completion date for the prescription.' };
		await setConsultCompletion(consult.id, completes);
		return { saved: true };
	},
	remove: async ({ request, params, locals }) => {
		const { consult } = await context(locals, params.pid);
		const data = await request.formData();
		await removeConsultOrder(Number(data.get('id')), consult.id);
		return { saved: true };
	},
	photo: async ({ request, params, locals }) => {
		const { consult } = await context(locals, params.pid);
		const data = await request.formData();
		const file = data.get('photo');
		if (!(file instanceof File)) return { message: 'Choose a photo of the prescription.' };
		const accepted = await acceptPrescriptionPhoto(file);
		if ('error' in accepted) return { message: accepted.error };
		try {
			const saved = await addPrescriptionPhoto(consult.id, accepted.name, accepted.bytes, accepted.ext, accepted.type);
			if (saved && 'error' in saved) return { message: saved.error };
		} catch (error) {
			console.error(error);
			return { message: 'The photo could not be saved. Choose a smaller JPEG or PNG and try again.' };
		}
		return { saved: true };
	},
	certificate: async ({ request, params, locals }) => {
		const { consult } = await context(locals, params.pid);
		const data = await request.formData();
		const draft = certificateFields(data);
		const kept = {
			reason: draft.reason,
			restFrom: draft.restFrom,
			restUntil: draft.restUntil,
			issuedOn: draft.issuedOn
		};
		if ('error' in draft) return { message: draft.error, certificateOpen: true, certificateDraft: kept };
		const saved = await saveConsultCertificate(consult.id, {
			reason: draft.reason,
			restFrom: draft.restFrom,
			restUntil: draft.restUntil,
			issuedOn: draft.issuedOn
		});
		if (saved && 'error' in saved) return { message: saved.error, certificateOpen: true, certificateDraft: kept };
		return { certificateSaved: true };
	},
	removeCertificate: async ({ params, locals }) => {
		const { consult } = await context(locals, params.pid);
		await removeConsultCertificate(consult.id);
		return { saved: true };
	},
	removePhoto: async ({ request, params, locals }) => {
		const { consult } = await context(locals, params.pid);
		const data = await request.formData();
		await removePrescriptionPhoto(Number(data.get('id')), consult.id);
		return { saved: true };
	},
	finalize: async ({ request, params, locals }) => {
		const { consult, patient } = await context(locals, params.pid);
		const data = await request.formData();
		const draft = chargesFrom(data);
		const completes = completionDate(data.get('completes_on'));
		const consultTitle = String(data.get('consult_title') ?? '').replace(/\s+/g, ' ').trim();
		const kept = { billMode: draft.billMode, billTotal: draft.billTotal, items: draft.items, consultTitle };
		if (completes === false) return { message: 'Enter a valid completion date for the prescription.', completesOn: '', ...kept };
		if ('error' in draft) return { message: draft.error, completesOn: completes ?? '', ...kept };
		if (!consultTitle) return { message: 'Enter the consultation title.', completesOn: completes ?? '', ...kept };
		if (consultTitle.length > 160) return { message: 'Keep the consultation title to 160 characters.', completesOn: completes ?? '', ...kept };
		const filed = await finalizeConsult(consult.id, completes, draft.lines, consultTitle);
		if (filed && 'error' in filed) return { message: filed.error, completesOn: completes ?? '', ...kept };
		const notice = filedNotice(filed);
		redirect(303, `/doctor/patients/${patient.pid}?tab=consults&notice=${notice}`);
	}
};
