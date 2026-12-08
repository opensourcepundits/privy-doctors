import { redirect } from '@sveltejs/kit';
import { isAllowedCirclePath, redactCirclePatient } from '#lib/server/circle';
import {
	clinicianDirectory,
	notificationsFor,
	patientByPid,
	patientForUser,
	portalPatient,
	syncMissedMonitoringNotifications
} from '#lib/server/clinic';

export async function load({ locals, url }) {
	if (!locals.user) redirect(303, '/login');
	const preview = locals.user.role === 'doctor';
	const circle = !preview ? locals.circle : null;

	if (circle) {
		if (!isAllowedCirclePath(url.pathname, circle)) {
			redirect(303, '/patient');
		}
		const target = await patientByPid(circle.pid);
		if (!target) redirect(303, '/patient');
		const directory = await clinicianDirectory();
		return {
			user: locals.user,
			patient: redactCirclePatient(target),
			preview: false,
			circle,
			readOnly: true,
			directory,
			notifications: []
		};
	}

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
		circle: null,
		readOnly: preview,
		directory,
		notifications
	};
}
