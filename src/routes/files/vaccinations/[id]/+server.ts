import { error } from '@sveltejs/kit';
import { eyesOn } from '#lib/eyes';
import { openPatientFile } from '#lib/server/chart-crypto';
import { canTrusteeViewChart } from '#lib/server/circle';
import { accessStatus, canViewerSeeDoctorRecord, doctorForUser, patientForUser, vaccinationProof } from '#lib/server/clinic';

function downloadName(name: string) {
	const cleaned = name.replace(/[/\\"]/g, '').replace(/[^\w.\- ()]+/g, '').slice(0, 80);
	return cleaned || 'vaccination';
}

export async function GET({ params, locals, url }) {
	if (!locals.user) error(401, 'Sign in required');
	const file = await vaccinationProof(Number(params.id));
	if (!file) error(404, 'Vaccination photo not found');
	if (locals.user.role === 'patient') {
		const patient = await patientForUser(locals.user.id);
		if (!patient) error(403, 'That photo is not on your card');
		if (patient.id !== file.patient_id) {
			const trusteeAllowed = !eyesOn(file.eyes_only) && (await canTrusteeViewChart(patient.id, file.patient_id));
			if (!trusteeAllowed) error(403, 'That photo is not on your card');
		}
		if (file.doctor_id != null && !(await canViewerSeeDoctorRecord({ doctorId: file.doctor_id }, 'vaccinations'))) {
			error(403, 'That photo is not on your card');
		}
	} else {
		const doctor = await doctorForUser(locals.user.id);
		if (!doctor) error(403, 'Sign in required');
		const granted = (await accessStatus(file.patient_id, doctor.id)) === 'granted';
		if (!granted && doctor.id !== file.doctor_id) error(403, 'That photo is not on a chart you can open');
		if (file.doctor_id != null && !(await canViewerSeeDoctorRecord({ doctorId: file.doctor_id }, 'vaccinations'))) {
			error(403, 'That record is not shared by the recording clinician');
		}
	}
	const bytes = await openPatientFile(file.patient_id, file.bytes);
	if (!bytes) error(404, 'This medical record was deleted.');
	const disposition = url.searchParams.has('download') ? 'attachment' : 'inline';
	return new Response(new Uint8Array(bytes), {
		headers: {
			'Content-Type': file.proof_type,
			'Content-Disposition': `${disposition}; filename="${downloadName(file.proof_name)}"`,
			'Cache-Control': 'private, no-store',
			'X-Content-Type-Options': 'nosniff'
		}
	});
}
