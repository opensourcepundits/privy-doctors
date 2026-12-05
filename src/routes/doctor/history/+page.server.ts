import { consultHistory, doctorForUser } from '#lib/server/clinic';

export function load({ locals }: { locals: App.Locals }) {
	return { history: historyFor(locals) };
}

async function historyFor(locals: App.Locals) {
	if (!locals.user || locals.user.role !== 'doctor') return [];
	const doctor = await doctorForUser(locals.user.id);
	if (!doctor) return [];
	return consultHistory(doctor.id);
}
