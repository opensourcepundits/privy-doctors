import { error } from '@sveltejs/kit';
import { eyesOn } from '#lib/eyes';
import { canTrusteeViewChart } from '#lib/server/circle';
import { accessStatus, canViewerSeeDoctorRecord, doctorForUser, patientForUser, prescriptionPhotoAccess, prescriptionPhotoBytes } from '#lib/server/clinic';
import { shareAllowsPrescriptionPhoto } from '#lib/server/event-shares';

function downloadName(name: string) {
	const cleaned = name.replace(/[/\\"]/g, '').replace(/[^\w.\- ()]+/g, '').slice(0, 80);
	return cleaned || 'prescription';
}

export async function GET({ params, locals, url }) {
	const file = await prescriptionPhotoAccess(Number(params.id));
	if (!file) error(404, 'Prescription photo not found');
	const sharedOk = await shareAllowsPrescriptionPhoto(url.searchParams.get('share'), file.consultation_id);
	if (!sharedOk) {
		if (!locals.user) error(401, 'Sign in required');
		if (locals.user.role === 'patient') {
			const patient = await patientForUser(locals.user.id);
			if (!patient) error(403, 'That photo is not on your chart');
			if (patient.id !== file.patient_id) {
				const trusteeAllowed = !eyesOn(file.eyes_only) && (await canTrusteeViewChart(patient.id, file.patient_id));
				if (!trusteeAllowed) error(403, 'That photo is not on your chart');
			}
			if (!(await canViewerSeeDoctorRecord({ doctorId: file.doctor_id }, 'prescriptions'))) {
				error(403, 'That photo is not on your chart');
			}
		} else {
			const doctor = await doctorForUser(locals.user.id);
			if (!doctor) error(403, 'Sign in required');
			const granted = (await accessStatus(file.patient_id, doctor.id)) === 'granted';
			if (!granted && doctor.id !== file.doctor_id) error(403, 'That photo is not on a chart you can open');
			if (!(await canViewerSeeDoctorRecord({ doctorId: file.doctor_id }, 'prescriptions'))) {
				error(403, 'That photo is not shared by the prescribing clinician');
			}
		}
	}
	const bytes = await prescriptionPhotoBytes(file.id);
	if (!bytes) error(404, 'This medical record was deleted.');
	const disposition = url.searchParams.has('download') ? 'attachment' : 'inline';
	return new Response(new Uint8Array(bytes), {
		headers: {
			'Content-Type': file.content_type,
			'Content-Disposition': `${disposition}; filename="${downloadName(file.file_name)}"`,
			'Cache-Control': 'private, no-store',
			'X-Content-Type-Options': 'nosniff'
		}
	});
}
