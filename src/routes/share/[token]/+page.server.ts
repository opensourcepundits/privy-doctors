import { canTrusteeViewChart } from '#lib/server/circle';
import { accessStatus, doctorForUser, patientForUser } from '#lib/server/clinic';
import { loadSharedEvent } from '#lib/server/event-shares';

export async function load({ params, locals }) {
	const loaded = await loadSharedEvent(params.token);
	if (loaded.status !== 'ok') {
		return {
			status: loaded.status,
			signedIn: Boolean(locals.user),
			role: locals.user?.role ?? null
		};
	}

	let viewerAccess:
		| { kind: 'guest' }
		| { kind: 'owner'; historyHref: string }
		| { kind: 'doctor_granted'; chartHref: string }
		| { kind: 'doctor_request'; requestHref: string }
		| { kind: 'trustee'; circleHref: string }
		| { kind: 'patient_other'; circleHref: string } = { kind: 'guest' };

	if (locals.user?.role === 'patient') {
		const patient = await patientForUser(locals.user.id);
		if (patient?.id === loaded.patient.id) {
			viewerAccess = {
				kind: 'owner',
				historyHref:
					loaded.share.kind === 'monitoring'
						? `/patient/monitoring?plan=${loaded.share.eventId}`
						: '/patient/history'
			};
		} else if (patient && (await canTrusteeViewChart(patient.id, loaded.patient.id))) {
			viewerAccess = { kind: 'trustee', circleHref: `/patient/circle/${loaded.patient.pid}` };
		} else {
			viewerAccess = { kind: 'patient_other', circleHref: '/patient/circle' };
		}
	} else if (locals.user?.role === 'doctor') {
		const doctor = await doctorForUser(locals.user.id);
		if (doctor && (await accessStatus(loaded.patient.id, Number(doctor.id))) === 'granted') {
			viewerAccess = {
				kind: 'doctor_granted',
				chartHref:
					loaded.share.kind === 'monitoring'
						? `/doctor/patients/${loaded.patient.pid}/monitoring?plan=${loaded.share.eventId}`
						: `/doctor/patients/${loaded.patient.pid}`
			};
		} else {
			viewerAccess = { kind: 'doctor_request', requestHref: `/doctor/access/${loaded.patient.pid}` };
		}
	}

	return {
		status: 'ok' as const,
		signedIn: Boolean(locals.user),
		role: locals.user?.role ?? null,
		viewerAccess,
		share: loaded.share,
		patient: {
			pid: loaded.patient.pid,
			firstName: loaded.patient.firstName,
			lastName: loaded.patient.lastName
		},
		record: loaded.record ?? null,
		report: loaded.report ?? null,
		monitoring: loaded.monitoring ?? null
	};
}
