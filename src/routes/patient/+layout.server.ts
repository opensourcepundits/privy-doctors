import { redirect } from '@sveltejs/kit';
import { clinicianDirectory, notificationsFor, patientForUser, portalPatient, syncMissedMonitoringNotifications } from '#lib/server/clinic';

export async function load({ locals }) {
	if (!locals.user) redirect(303, '/login');
	const preview = locals.user.role === 'doctor';
	const patient = preview ? await portalPatient() : await patientForUser(locals.user.id);
	if (!patient) redirect(303, '/login');
	if (!preview && patient.user_id) {
		await syncMissedMonitoringNotifications(patient.id, patient.user_id);
	}
	const [directory, notifications] = await Promise.all([
		clinicianDirectory(),
		patient.user_id ? notificationsFor(patient.user_id) : Promise.resolve([])
	]);
	return {
		user: locals.user,
		patient: { ...patient, record_token: null, invite_token: null },
		preview,
		directory,
		notifications
	};
}
