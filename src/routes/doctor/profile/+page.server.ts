import { fail, redirect } from '@sveltejs/kit';
import {
	doctorForUser,
	doctorSchedule,
	removeAvailability,
	setDayAvailability,
	updateDoctorProfile,
	updateDoctorSharingSettings
} from '#lib/server/clinic';
import { pushSettingsForUser, saveNotificationPreferences } from '#lib/server/push';

async function requireDoctor(locals: App.Locals) {
	if (!locals.user || locals.user.role !== 'doctor') redirect(303, '/doctors/login');
	const doctor = await doctorForUser(locals.user.id);
	if (!doctor) redirect(303, '/doctors/login');
	return doctor;
}

export function load({ locals }: { locals: App.Locals }) {
	return {
		week: weekFor(locals),
		pushSettings:
			locals.user && locals.user.role === 'doctor'
				? pushSettingsForUser(locals.user.id)
				: Promise.resolve(null)
	};
}

async function weekFor(locals: App.Locals) {
	if (!locals.user) return [];
	const doctor = await doctorForUser(locals.user.id);
	if (!doctor) return [];
	return doctorSchedule(doctor.id);
}

export const actions = {
	save: async ({ request, locals }) => {
		const doctor = await requireDoctor(locals);
		const data = await request.formData();
		const input = {
			name: String(data.get('name') ?? ''),
			credentials: String(data.get('credentials') ?? ''),
			specialty: String(data.get('specialty') ?? ''),
			practice: String(data.get('practice') ?? ''),
			location: String(data.get('location') ?? ''),
			locationPinUrl: String(data.get('location_pin_url') ?? ''),
			phone: String(data.get('phone') ?? '')
		};
		const result = await updateDoctorProfile(doctor.id, doctor.user_id, input);
		if ('error' in result) return fail(400, { message: result.error, details: true, ...input });
		redirect(303, '/doctor/profile?notice=Profile saved');
	},
	add: async ({ request, locals }) => {
		const doctor = await requireDoctor(locals);
		const data = await request.formData();
		const starts = data.getAll('start').map(String);
		const ends = data.getAll('end').map(String);
		const count = Math.max(starts.length, ends.length);
		const ranges = Array.from({ length: count }, (_, index) => ({
			start: starts[index] ?? '',
			end: ends[index] ?? ''
		}));
		const kind = String(data.get('kind') ?? '');
		const result = await setDayAvailability(doctor.id, {
			kind,
			weekday: Number(data.get('weekday')),
			ranges
		});
		if ('error' in result) return fail(400, { message: result.error, kind });
		redirect(303, '/doctor/profile?notice=Hours saved');
	},
	remove: async ({ request, locals }) => {
		const doctor = await requireDoctor(locals);
		const data = await request.formData();
		const id = Number(data.get('id'));
		if (!Number.isInteger(id)) return fail(400, { message: 'That range could not be removed.' });
		await removeAvailability(doctor.id, id);
		redirect(303, '/doctor/profile?notice=Hours removed');
	},
	notifications: async ({ request, locals }) => {
		await requireDoctor(locals);
		const userId = locals.user!.id;
		const data = await request.formData();
		const pushEnabled = data.get('push_enabled') === 'yes';
		const patch = pushEnabled
			? {
					push_enabled: true,
					appointment_requested: data.get('appointment_requested') === 'yes',
					appointment_approved: data.get('appointment_approved') === 'yes',
					appointment_cancelled: data.get('appointment_cancelled') === 'yes',
					chart_access_approved: data.get('chart_access_approved') === 'yes',
					self_report_alert: data.get('self_report_alert') === 'yes',
					colleague_joined: data.get('colleague_joined') === 'yes'
				}
			: { push_enabled: false };
		const saved = await saveNotificationPreferences(userId, patch);
		if ('error' in saved) return fail(400, { notifications: true, message: saved.error });
		redirect(303, `/doctor/profile?notice=${encodeURIComponent('Notification preferences saved')}`);
	},
	sharing: async ({ request, locals }) => {
		const doctor = await requireDoctor(locals);
		const data = await request.formData();
		const result = await updateDoctorSharingSettings(Number(doctor.id), {
			shareWithPatients: data.get('share_with_patients') === 'yes',
			consultNotes: data.get('consult_notes') === 'yes',
			prescriptions: data.get('prescriptions') === 'yes',
			treatments: data.get('treatments') === 'yes',
			diagnostics: data.get('diagnostics') === 'yes',
			vaccinations: data.get('vaccinations') === 'yes',
			certificates: data.get('certificates') === 'yes'
		});
		if ('error' in result) return fail(400, { sharing: true, message: result.error });
		redirect(303, `/doctor/profile?notice=${encodeURIComponent('Chart visibility settings saved')}`);
	}
};
