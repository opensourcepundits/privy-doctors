import { fail, redirect } from '@sveltejs/kit';
import {
	doctorForUser,
	draftConsult,
	patientByPid,
	patientsForDoctorWithRecords,
	requestChartAccess
} from '#lib/server/clinic';
import { doctorPatientAccessActions } from '#lib/server/doctor-patient-access';

export function load({ url, locals }: { url: URL; locals: App.Locals }) {
	const q = url.searchParams.get('q') ?? '';
	return { q, patients: roster(locals, q) };
}

export const actions = {
	...doctorPatientAccessActions,
	startConsult: async ({ request, locals }) => {
		if (!locals.user || locals.user.role !== 'doctor') redirect(303, '/doctors/login');
		const doctor = await doctorForUser(locals.user.id);
		if (!doctor) redirect(303, '/doctors/login');
		const data = await request.formData();
		const pid = String(data.get('pid') ?? '').trim();
		if (!pid) return fail(400, { action: 'startConsult' as const, message: 'Select a patient to start a consultation.' });
		const patient = await patientByPid(pid);
		if (!patient || patient.shredded) {
			return fail(404, { action: 'startConsult' as const, message: 'Patient record not found.' });
		}
		const access = await requestChartAccess(patient.id, doctor.id);
		if (access !== 'granted') redirect(303, `/doctor/access/${patient.pid}`);
		await draftConsult(patient.id, doctor.id);
		redirect(303, `/doctor/patients/${patient.pid}/consult`);
	}
};

async function roster(locals: App.Locals, q: string) {
	if (!locals.user || locals.user.role !== 'doctor') return [];
	const doctor = await doctorForUser(locals.user.id);
	if (!doctor) return [];
	return patientsForDoctorWithRecords({ id: doctor.id, name: String(doctor.name ?? '') }, q);
}
