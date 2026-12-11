import { fail, redirect } from '@sveltejs/kit';
import { liveDay } from '#lib/format';
import { doctorForUser, draftConsult, patientByPid } from '#lib/server/clinic';
import { requireSoloDoctor } from '#lib/server/guard';
import { createSoloPatient, soloPatientAllowed, soloPatientsWithRecords } from '#lib/server/solo';

const sexes = ['Female', 'Male'] as const;

export function load({ url, locals }: { url: URL; locals: App.Locals }) {
	const q = url.searchParams.get('q') ?? '';
	return {
		q,
		patients: roster(locals, q)
	};
}

async function roster(locals: App.Locals, q: string) {
	if (!locals.user || locals.user.role !== 'doctor') return [];
	const doctor = await doctorForUser(locals.user.id);
	if (!doctor) return [];
	return soloPatientsWithRecords({ id: doctor.id, name: String(doctor.name ?? '') }, q);
}

function parseList(raw: string) {
	return raw
		.split(/[\r\n,]+/)
		.map((item) => item.trim())
		.filter(Boolean)
		.slice(0, 12);
}

export const actions = {
	startConsult: async ({ request, locals }) => {
		const doctor = await requireSoloDoctor(locals);
		const data = await request.formData();
		const pid = String(data.get('pid') ?? '').trim();
		const patient = await patientByPid(pid);
		if (!patient || !(await soloPatientAllowed(patient.id, doctor.id))) {
			return fail(404, { message: 'Patient record not found.' });
		}
		await draftConsult(patient.id, doctor.id);
		redirect(303, `/doctors/app/patients/${patient.pid}/consult`);
	},
	addPatient: async ({ request, locals }) => {
		const doctor = await requireSoloDoctor(locals);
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
		const allergiesRaw = String(data.get('allergies') ?? '').trim();
		const conditionsRaw = String(data.get('conditions') ?? '').trim();
		const startConsult = data.get('start_consult') === '1';

		const entered = {
			offerNew: true,
			firstName,
			lastName,
			otherNames,
			dob,
			sex,
			bloodType,
			phone,
			nic,
			passport,
			allergies: allergiesRaw,
			conditions: conditionsRaw
		};

		if (!firstName || !lastName) return fail(400, { ...entered, message: 'Enter a first and last name.' });
		if (otherNames.length > 120) return fail(400, { ...entered, message: 'Keep other names to 120 characters.' });
		if (dob && (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || Number.isNaN(Date.parse(dob)) || dob < '1900-01-01' || dob > liveDay())) {
			return fail(400, { ...entered, message: 'Enter a valid date of birth on or before today.' });
		}
		if (!sexes.includes(sex as (typeof sexes)[number])) {
			return fail(400, { ...entered, message: 'Choose Female or Male.' });
		}
		if (bloodType && !/^(A|B|AB|O)[+-]$/.test(bloodType)) {
			return fail(400, { ...entered, message: 'Enter a blood type such as A+ or O-.' });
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
			bloodType,
			phone,
			nic,
			passport,
			allergies: parseList(allergiesRaw),
			conditions: parseList(conditionsRaw)
		});
		if ('error' in created) return fail(400, { ...entered, message: created.error });

		if (startConsult) {
			await draftConsult(created.patient.id, doctor.id);
			redirect(303, `/doctors/app/patients/${created.patient.pid}/consult`);
		}
		redirect(303, `/doctors/app/patients?notice=${encodeURIComponent(`${created.patient.first_name} ${created.patient.last_name} added to My patients`)}`);
	}
};
