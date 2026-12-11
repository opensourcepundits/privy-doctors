import { fail, redirect } from '@sveltejs/kit';
import { liveDay } from '#lib/format';
import { doctorForUser, draftConsult, patientByPid } from '#lib/server/clinic';
import { requireSoloDoctor } from '#lib/server/guard';
import { createSoloPatient, soloPatientAllowed, soloPatientsForDoctor } from '#lib/server/solo';

const sexes = ['Female', 'Male'] as const;

export function load({ url, locals }: { url: URL; locals: App.Locals }) {
	const q = url.searchParams.get('q') ?? '';
	const intent = url.searchParams.get('intent');
	return { q, intent, patients: roster(locals, q) };
}

async function roster(locals: App.Locals, q: string) {
	if (!locals.user || locals.user.role !== 'doctor') return [];
	const doctor = await doctorForUser(locals.user.id);
	if (!doctor) return [];
	return soloPatientsForDoctor(doctor.id, q);
}

export const actions = {
	start: async ({ request, locals }) => {
		const doctor = await requireSoloDoctor(locals);
		const data = await request.formData();
		const pid = String(data.get('pid') ?? '').trim();
		if (!pid) return fail(400, { message: 'Select a patient to start the consultation.' });
		const patient = await patientByPid(pid);
		if (!patient || !(await soloPatientAllowed(patient.id, doctor.id))) {
			return fail(404, { message: 'That patient could not be found in your directory.' });
		}
		await draftConsult(patient.id, doctor.id);
		redirect(303, `/doctors/app/patients/${patient.pid}/consult`);
	},
	register: async ({ request, locals }) => {
		const doctor = await requireSoloDoctor(locals);
		const data = await request.formData();
		const firstName = String(data.get('first_name') ?? '').trim();
		const lastName = String(data.get('last_name') ?? '').trim();
		const otherNames = String(data.get('other_names') ?? '').trim();
		const dob = String(data.get('dob') ?? '').trim();
		const sex = String(data.get('sex') ?? '').trim();
		const phone = String(data.get('phone') ?? '').trim();
		const nic = String(data.get('nic') ?? '').trim();
		const passport = String(data.get('passport') ?? '').trim();
		const entered = {
			offerNew: true,
			firstName,
			lastName,
			otherNames,
			dob,
			sex,
			phone,
			nic,
			passport
		};

		if (!firstName || !lastName) return fail(400, { ...entered, message: 'Enter a first and last name.' });
		if (otherNames.length > 120) return fail(400, { ...entered, message: 'Keep other names to 120 characters.' });
		if (dob && (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || Number.isNaN(Date.parse(dob)) || dob < '1900-01-01' || dob > liveDay())) {
			return fail(400, { ...entered, message: 'Enter a valid date of birth on or before today.' });
		}
		if (!sexes.includes(sex as (typeof sexes)[number])) {
			return fail(400, { ...entered, message: 'Choose Female or Male.' });
		}
		if (phone && (phone.length > 40 || !/^[+0-9()\-.\s]+$/.test(phone))) {
			return fail(400, { ...entered, message: 'Enter a phone number using digits, spaces, and + ( ) - .' });
		}
		const identity = /^[A-Za-z0-9][A-Za-z0-9\s-]{4,31}$/;
		if (nic && !identity.test(nic)) {
			return fail(400, { ...entered, message: 'Enter a NIC using 5 to 32 letters and numbers.' });
		}
		if (passport && !identity.test(passport)) {
			return fail(400, { ...entered, message: 'Enter a passport number using 5 to 32 letters and numbers.' });
		}

		const created = await createSoloPatient(doctor.id, {
			firstName,
			lastName,
			otherNames,
			dob,
			sex,
			phone,
			nic,
			passport
		});
		if ('error' in created) return fail(400, { ...entered, message: created.error });
		await draftConsult(created.patient.id, doctor.id);
		redirect(303, `/doctors/app/patients/${created.patient.pid}/consult`);
	}
};
