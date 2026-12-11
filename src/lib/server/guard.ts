import { error, redirect } from '@sveltejs/kit';
import { accessStatus, doctorForUser, patientByPid } from './clinic';
import { soloPatientByPid } from './solo';

export async function requireChart(locals: App.Locals, pid: string) {
	if (!locals.user || locals.user.role !== 'doctor') error(401, 'Sign in required');
	const doctor = await doctorForUser(locals.user.id);
	const patient = await patientByPid(pid);
	if (!doctor || !patient) error(404, 'Record not found');
	if ((await accessStatus(patient.id, doctor.id)) !== 'granted') {
		redirect(303, `/doctor/access/${patient.pid}`);
	}
	return { doctor, patient: { ...patient, record_token: null, invite_token: null, nic: null, passport: null } };
}

export async function requireSoloDoctor(locals: App.Locals) {
	if (!locals.user || locals.user.role !== 'doctor') redirect(303, '/doctors');
	const doctor = await doctorForUser(locals.user.id);
	if (!doctor) redirect(303, '/doctors');
	return doctor;
}

export async function requireSoloChart(locals: App.Locals, pid: string) {
	if (!locals.user || locals.user.role !== 'doctor') redirect(303, '/doctors');
	const doctor = await doctorForUser(locals.user.id);
	if (!doctor) redirect(303, '/doctors');
	const patient = await soloPatientByPid(Number(doctor.id), pid);
	if (!patient) error(404, 'Patient record not found');
	return { doctor, patient };
}
