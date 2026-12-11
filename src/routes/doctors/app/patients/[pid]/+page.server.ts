import { fail, redirect } from '@sveltejs/kit';
import { liveDay } from '#lib/format';
import { orderLab } from '#lib/server/clinic';
import { requireSoloChart } from '#lib/server/guard';
import { soloChartForPatient, updateSoloPatientDetails } from '#lib/server/solo';

const sexes = ['Female', 'Male'] as const;

export async function load({ parent }: { parent: () => Promise<{ doctor: { id: number; name: string }; patient: { id: number } }> }) {
	const { doctor, patient } = await parent();
	const chart = await soloChartForPatient(patient.id, { id: doctor.id, name: String(doctor.name ?? '') });
	return {
		today: liveDay(),
		chart
	};
}

function parseList(raw: string) {
	return raw
		.split(/[\r\n,]+/)
		.map((item) => item.trim())
		.filter(Boolean)
		.slice(0, 12);
}

export const actions = {
	orderLab: async ({ request, params, locals }) => {
		const { doctor, patient } = await requireSoloChart(locals, params.pid);
		const data = await request.formData();
		const name = String(data.get('name') ?? '').trim();
		const facility = String(data.get('facility') ?? '').trim();
		if (!name) return fail(400, { message: 'Name the laboratory panel.' });
		const orderedBy = `${doctor.name}, ${doctor.credentials}`;
		await orderLab(patient.id, doctor.id, name, facility || 'Quest Diagnostics', orderedBy);
		redirect(303, `/doctors/app/patients/${params.pid}?tab=labs&notice=${encodeURIComponent('Laboratory order saved')}`);
	},
	updatePatient: async ({ request, params, locals }) => {
		const { patient } = await requireSoloChart(locals, params.pid);
		const data = await request.formData();
		const firstName = String(data.get('first_name') ?? '').trim();
		const lastName = String(data.get('last_name') ?? '').trim();
		const otherNames = String(data.get('other_names') ?? '').trim();
		const dob = String(data.get('dob') ?? '').trim();
		const sex = String(data.get('sex') ?? '').trim();
		const bloodType = String(data.get('blood_type') ?? '').trim();
		const phone = String(data.get('phone') ?? '').trim();
		const nic = String(data.get('nic') ?? '').trim();
		const passport = String(data.get('passport') ?? '').trim();
		const allergies = parseList(String(data.get('allergies') ?? ''));
		const conditions = parseList(String(data.get('conditions') ?? ''));

		if (!firstName || !lastName) return fail(400, { editOpen: true, editError: 'Enter a first and last name.' });
		if (otherNames.length > 120) return fail(400, { editOpen: true, editError: 'Keep other names to 120 characters.' });
		if (dob && (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || Number.isNaN(Date.parse(dob)) || dob < '1900-01-01' || dob > liveDay())) {
			return fail(400, { editOpen: true, editError: 'Enter a valid date of birth on or before today.' });
		}
		if (!sexes.includes(sex as (typeof sexes)[number])) {
			return fail(400, { editOpen: true, editError: 'Choose Female or Male.' });
		}
		if (bloodType && !/^(A|B|AB|O)[+-]$/.test(bloodType)) {
			return fail(400, { editOpen: true, editError: 'Enter a blood type such as A+ or O-.' });
		}
		if (phone && (phone.length > 40 || !/^[+0-9()\-.\s]+$/.test(phone))) {
			return fail(400, { editOpen: true, editError: 'Enter a valid phone number.' });
		}

		const updated = await updateSoloPatientDetails(patient.id, {
			firstName,
			lastName,
			otherNames,
			dob,
			sex,
			bloodType,
			phone,
			nic,
			passport,
			allergies,
			conditions
		});
		if ('error' in updated) return fail(400, { editOpen: true, editError: updated.error });
		redirect(303, `/doctors/app/patients/${params.pid}?notice=${encodeURIComponent('Patient details updated')}`);
	}
};
