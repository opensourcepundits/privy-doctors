import { redirect } from '@sveltejs/kit';
import { doctorForUser, notificationsFor } from '#lib/server/clinic';
import { soloOpenConsults } from '#lib/server/solo';

export async function load({ locals, depends }) {
	depends('solo:open-consults');
	if (!locals.user || locals.user.role !== 'doctor') redirect(303, '/doctors');
	const doctor = await doctorForUser(locals.user.id);
	if (!doctor) redirect(303, '/doctors');
	const [openConsults, notifications] = await Promise.all([
		soloOpenConsults(doctor.id),
		doctor.user_id ? notificationsFor(doctor.user_id) : []
	]);
	return { user: locals.user, doctor, openConsults, notifications };
}
