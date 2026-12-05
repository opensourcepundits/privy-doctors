import { fail, redirect, type RequestEvent } from '@sveltejs/kit';
import { isoDate } from '#lib/format';
import {
	doctorForUser,
	lookupPatientByPid,
	patientByPid,
	redeemAccessCode,
	redeemRecordToken,
	requestChartAccess
} from './clinic';

export type PidPatientResult = {
	pid: string;
	first_name: string;
	last_name: string;
	dob: string | null;
	sex: string;
	access: string;
	has_portal: boolean;
};

async function requireDoctor(locals: App.Locals) {
	if (!locals.user || locals.user.role !== 'doctor') redirect(303, '/doctors/login');
	const row = await doctorForUser(locals.user.id);
	if (!row) redirect(303, '/doctors/login');
	return row;
}

export const doctorPatientAccessActions = {
	lookupPid: async ({ request, locals }: RequestEvent) => {
		const clinician = await requireDoctor(locals);
		const data = await request.formData();
		const pid = String(data.get('pid') ?? '').trim();
		const result = await lookupPatientByPid(clinician.id, pid);
		if ('error' in result) {
			const status = result.error.startsWith('Enter') ? 400 : 404;
			return fail(status, { action: 'lookupPid' as const, pid, message: result.error });
		}
		return {
			action: 'lookupPid' as const,
			pid: result.patient.pid,
			patient: result.patient satisfies PidPatientResult
		};
	},
	requestAccess: async ({ request, locals }: RequestEvent) => {
		const clinician = await requireDoctor(locals);
		const data = await request.formData();
		const pid = String(data.get('pid') ?? '').trim();
		if (!pid) return fail(400, { action: 'requestAccess' as const, message: 'Enter a patient ID first.' });
		const patient = await patientByPid(pid);
		if (!patient || patient.shredded) {
			return fail(404, { action: 'requestAccess' as const, message: 'No patient matches that PID.' });
		}
		const result = await requestChartAccess(patient.id, clinician.id);
		if (result === 'granted') {
			redirect(303, `/doctor/patients/${patient.pid}`);
		}
		const summary: PidPatientResult = {
			pid: patient.pid,
			first_name: patient.first_name,
			last_name: patient.last_name,
			dob: patient.dob ? isoDate(patient.dob) : null,
			sex: patient.sex,
			access: result === 'requested' ? 'pending' : result === 'no_portal' ? 'none' : result,
			has_portal: Boolean(patient.user_id)
		};
		if (result === 'revoked') {
			return fail(403, {
				action: 'requestAccess' as const,
				patient: summary,
				message: `${patient.first_name} turned off your access. Enter an access code or scan their QR code instead.`
			});
		}
		if (result === 'no_portal') {
			return fail(400, {
				action: 'requestAccess' as const,
				patient: summary,
				message: `${patient.first_name} has no portal account, so a request cannot be approved there. Enter an access code or scan their QR code instead.`
			});
		}
		const notice =
			result === 'requested'
				? `Access request sent. ${patient.first_name} has a notification in the patient portal.`
				: `An access request is already waiting for ${patient.first_name} to allow access.`;
		return {
			action: 'requestAccess' as const,
			patient: summary,
			notice
		};
	},
	accessCode: async ({ request, locals }: RequestEvent) => {
		const clinician = await requireDoctor(locals);
		const data = await request.formData();
		const result = await redeemAccessCode(clinician.id, String(data.get('code') ?? ''));
		if ('error' in result) return fail(400, { action: 'accessCode' as const, message: result.error });
		redirect(303, `/doctor/patients/${result.pid}?notice=${encodeURIComponent('Record access granted')}`);
	},
	scanQr: async ({ request, locals }: RequestEvent) => {
		const clinician = await requireDoctor(locals);
		const data = await request.formData();
		const result = await redeemRecordToken(clinician.id, String(data.get('payload') ?? ''));
		if ('error' in result) return fail(400, { action: 'scanQr' as const, message: result.error });
		redirect(303, `/doctor/patients/${result.pid}?notice=${encodeURIComponent('Record access granted')}`);
	}
};
