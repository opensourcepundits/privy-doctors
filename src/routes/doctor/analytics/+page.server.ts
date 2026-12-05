import { doctorForUser, practiceActivity } from '#lib/server/clinic';
import { doctorPatientAccessActions } from '#lib/server/doctor-patient-access';

export function load({ locals }: { locals: App.Locals }) {
	return { activity: activityFor(locals) };
}

export const actions = doctorPatientAccessActions;

async function activityFor(locals: App.Locals) {
	const empty = { visits: [], scripts: [] };
	if (!locals.user || locals.user.role !== 'doctor') return empty;
	const doctor = await doctorForUser(locals.user.id);
	if (!doctor) return empty;
	return practiceActivity(doctor.id);
}
