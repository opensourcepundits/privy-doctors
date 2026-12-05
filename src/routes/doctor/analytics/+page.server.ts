import { doctorForUser, practiceActivity } from '#lib/server/clinic';

export function load({ locals }: { locals: App.Locals }) {
	return { activity: activityFor(locals) };
}

async function activityFor(locals: App.Locals) {
	const empty = { visits: [], scripts: [] };
	if (!locals.user || locals.user.role !== 'doctor') return empty;
	const doctor = await doctorForUser(locals.user.id);
	if (!doctor) return empty;
	return practiceActivity(doctor.id);
}
