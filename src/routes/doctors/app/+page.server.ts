import { fail, redirect } from '@sveltejs/kit';
import { CLINIC_DAY } from '#lib/format';
import { doctorForUser } from '#lib/server/clinic';
import { requireSoloDoctor } from '#lib/server/guard';
import {
	respondToSoloAppointment,
	scheduleSoloAppointment,
	soloPatientsForDoctor,
	soloRescheduleSlots,
	soloTodayAppointments,
	soloUpcomingAppointments
} from '#lib/server/solo';

export function load({ locals }: { locals: App.Locals }) {
	return {
		clinicDay: CLINIC_DAY,
		schedule: clinicSchedule(locals)
	};
}

async function clinicSchedule(locals: App.Locals) {
	if (!locals.user || locals.user.role !== 'doctor') {
		return { appointments: [], upcoming: [], slots: [], patients: [] };
	}
	const doctor = await doctorForUser(locals.user.id);
	if (!doctor) return { appointments: [], upcoming: [], slots: [], patients: [] };
	const [appointments, upcoming, slots, patients] = await Promise.all([
		soloTodayAppointments(doctor.id),
		soloUpcomingAppointments(doctor.id),
		soloRescheduleSlots(doctor.id),
		soloPatientsForDoctor(doctor.id)
	]);
	return {
		appointments,
		upcoming,
		slots,
		patients: patients.map((p) => ({
			pid: p.pid,
			first_name: p.first_name,
			last_name: p.last_name
		}))
	};
}

async function reply(request: Request, locals: App.Locals, action: 'accept' | 'decline' | 'reschedule') {
	const doctor = await requireSoloDoctor(locals);
	const data = await request.formData();
	const result = await respondToSoloAppointment(doctor.id, Number(data.get('id')), action, {
		note: String(data.get('note') ?? ''),
		startsAt: String(data.get('starts_at') ?? '')
	});
	if ('error' in result) return fail(400, { message: result.error });
	const notice =
		action === 'accept'
			? 'Appointment approved'
			: action === 'decline'
				? result.status === 'cancelled'
					? 'Appointment cancelled'
					: 'Appointment declined'
				: 'Appointment rescheduled';
	redirect(303, `/doctors/app?notice=${encodeURIComponent(notice)}`);
}

export const actions = {
	accept: ({ request, locals }: { request: Request; locals: App.Locals }) => reply(request, locals, 'accept'),
	decline: ({ request, locals }: { request: Request; locals: App.Locals }) => reply(request, locals, 'decline'),
	reschedule: ({ request, locals }: { request: Request; locals: App.Locals }) => reply(request, locals, 'reschedule'),
	schedule: async ({ request, locals }: { request: Request; locals: App.Locals }) => {
		const doctor = await requireSoloDoctor(locals);
		const data = await request.formData();
		const pid = String(data.get('pid') ?? '').trim();
		const kind = String(data.get('kind') ?? 'clinic') === 'home' ? 'home' : 'clinic';
		const date = String(data.get('date') ?? '').trim();
		const time = String(data.get('time') ?? '').trim();
		const durationMin = Number(data.get('duration_min') ?? 30);
		const title = String(data.get('title') ?? '').trim();
		const reason = String(data.get('reason') ?? '').trim();

		const result = await scheduleSoloAppointment(
			{ id: doctor.id, location: String(doctor.location ?? '') },
			{ pid, kind, date, time, durationMin, title, reason }
		);
		if ('error' in result) {
			return fail(400, {
				scheduleOpen: true,
				scheduleError: result.error,
				pid,
				kind,
				date,
				time,
				title,
				reason
			});
		}
		redirect(303, `/doctors/app?notice=${encodeURIComponent('Appointment scheduled')}`);
	}
};
