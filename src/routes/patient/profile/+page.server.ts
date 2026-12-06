import { fail, redirect } from '@sveltejs/kit';
import QRCode from 'qrcode';
import { formatDate } from '#lib/format';
import {
	accountEmail,
	actingPatient,
	activeAccessCode,
	createAccessCode,
	doctorById,
	encountersFor,
	ensureRecordToken,
	monitoringEntriesForPatient,
	monitoringPlansForPatient,
	patientForUser,
	recordPayload,
	shredPatient,
	updatePatientField
} from '#lib/server/clinic';
import {
	pushSettingsForUser,
	saveNotificationPreferences,
	sendTestPush
} from '#lib/server/push';

export function load({ locals }: { locals: App.Locals }) {
	const preview = locals.user?.role === 'doctor';
	const patientPromise = locals.user ? actingPatient(locals.user) : Promise.resolve(null);
	return {
		pass: patientPromise.then(async (patient) => {
			if (!patient) return { clinician: null, email: '', qr: '', code: null };
			const [clinician, email] = await Promise.all([
				doctorById(patient.primary_doctor_id),
				accountEmail(patient.user_id)
			]);
			const token = await ensureRecordToken(patient.id);
			const svg = await QRCode.toString(recordPayload(token), {
				type: 'svg',
				margin: 1,
				errorCorrectionLevel: 'M',
				width: 208
			});
			return {
				clinician,
				email,
				qr: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
				code: preview ? null : await activeAccessCode(patient.id)
			};
		}),
		consultations: patientPromise.then(async (patient) => {
			if (!patient || patient.shredded) return [];
			const rows = await encountersFor(patient.id);
			return rows.map((row: Record<string, unknown>) => {
				const focus = typeof row.focus === 'string' && row.focus.trim() ? row.focus.trim() : 'Consultation';
				const doctor = typeof row.doctor_name === 'string' ? row.doctor_name.trim() : '';
				const when = row.occurred_on instanceof Date || typeof row.occurred_on === 'string' ? formatDate(row.occurred_on) : '';
				return {
					id: Number(row.id),
					label: [when, focus, doctor].filter(Boolean).join(' · ')
				};
			});
		}),
		graphs: patientPromise.then(async (patient) => {
			if (!patient || patient.shredded) return [];
			const [plans, entries] = await Promise.all([
				monitoringPlansForPatient(patient.id),
				monitoringEntriesForPatient(patient.id)
			]);
			return plans.map((plan) => {
				const planEntries = entries.filter((entry) => entry.plan_id === plan.id);
				const latest = planEntries.at(-1) ?? null;
				return {
					plan,
					count: planEntries.length,
					latest
				};
			});
		}),
		pushSettings:
			locals.user && !preview ? pushSettingsForUser(locals.user.id) : Promise.resolve(null)
	};
}

export const actions = {
	update: async ({ request, locals }) => {
		if (!locals.user) redirect(303, '/login');
		const patient = await actingPatient(locals.user);
		if (!patient) redirect(303, '/login');
		const data = await request.formData();
		const field = String(data.get('field') ?? '');
		const value = String(data.get('value') ?? '');
		if (data.get('confirmed') !== 'yes') {
			return fail(400, { message: 'Confirm this change before it is saved.', field, value });
		}
		const result = await updatePatientField(patient.id, field, value);
		if ('error' in result) return fail(400, { message: result.error, field, value });
		redirect(303, `/patient/profile?notice=${encodeURIComponent('Profile updated')}`);
	},
	code: async ({ locals }) => {
		if (!locals.user || locals.user.role !== 'patient') redirect(303, '/login');
		const patient = await patientForUser(locals.user.id);
		if (!patient) redirect(303, '/login');
		await createAccessCode(patient.id);
		redirect(303, `/patient/profile?notice=${encodeURIComponent('Access code created')}`);
	},
	shred: async ({ locals, request }) => {
		if (!locals.user || locals.user.role !== 'patient') redirect(303, '/login');
		const patient = await patientForUser(locals.user.id);
		if (!patient) redirect(303, '/login');
		const data = await request.formData();
		if (data.get('understood') !== 'yes') {
			return fail(400, { shred: true, message: 'Check “I understand” before deleting the record.' });
		}
		if (String(data.get('confirm') ?? '').trim().toLowerCase() !== 'confirm') {
			return fail(400, { shred: true, message: 'Type confirm to delete the record.' });
		}
		await shredPatient(patient.id);
		redirect(303, `/patient/profile?notice=${encodeURIComponent('Medical record deleted')}`);
	},
	notifications: async ({ locals, request }) => {
		if (!locals.user || locals.user.role !== 'patient') redirect(303, '/login');
		const data = await request.formData();
		const pushEnabled = data.get('push_enabled') === 'yes';
		const patch = pushEnabled
			? {
					push_enabled: true,
					tasks_assigned: data.get('tasks_assigned') === 'yes',
					appointment_approved: data.get('appointment_approved') === 'yes',
					appointment_cancelled: data.get('appointment_cancelled') === 'yes',
					chart_access_requested: data.get('chart_access_requested') === 'yes',
					consultation_finalized: data.get('consultation_finalized') === 'yes',
					invoice_issued: data.get('invoice_issued') === 'yes'
				}
			: { push_enabled: false };
		const saved = await saveNotificationPreferences(locals.user.id, patch);
		if ('error' in saved) return fail(400, { notifications: true, message: saved.error });
		redirect(303, `/patient/profile?notice=${encodeURIComponent('Notification preferences saved')}`);
	},
	testPush: async ({ locals }) => {
		if (!locals.user || locals.user.role !== 'patient') redirect(303, '/login');
		const result = await sendTestPush(locals.user.id, 'patient');
		if (result.skipped) {
			return fail(400, {
				notifications: true,
				message: 'VAPID keys are not configured on this server yet.'
			});
		}
		if (result.total === 0) {
			return fail(400, {
				notifications: true,
				message: 'Enable notifications on this device before sending a test.'
			});
		}
		if (result.sent === 0) {
			const reason = result.errors[0] ? ` (${result.errors[0]})` : '';
			return fail(400, {
				notifications: true,
				message: `Could not deliver the test notification${reason}. Try disabling and re-enabling this device.`
			});
		}
		return {
			testPush: true,
			testMessage: `Test notification delivered to ${result.sent} ${result.sent === 1 ? 'device' : 'devices'}. If no banner appears, check browser and OS notification permissions.`
		};
	}
};
