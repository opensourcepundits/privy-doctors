import { error } from '@sveltejs/kit';
import { sharingModuleForOrderKind } from '#lib/doctor-sharing';
import { openPatientFile } from '#lib/server/chart-crypto';
import { canTrusteeViewChart } from '#lib/server/circle';
import { accessStatus, canViewerSeeDoctorRecord, doctorForUser, patientForUser, taskFile } from '#lib/server/clinic';
import { readTaskPdf } from '#lib/server/uploads';

function downloadName(name: string | null) {
	const cleaned = (name ?? 'result.pdf').replace(/[/\\"]/g, '').replace(/[^\w.\- ()]+/g, '').slice(0, 80);
	const base = cleaned || 'result.pdf';
	return base.toLowerCase().endsWith('.pdf') ? base : `${base}.pdf`;
}

export async function GET({ params, locals, url }) {
	if (!locals.user) error(401, 'Sign in required');
	const task = await taskFile(Number(params.id));
	if (!task?.stored_name) error(404, 'Result not found');
	const taskModule = sharingModuleForOrderKind(task.order_kind);
	if (locals.user.role === 'patient') {
		const patient = await patientForUser(locals.user.id);
		if (!patient) error(403, 'That result is not on your chart');
		if (patient.id !== task.patient_id) {
			const trusteeAllowed = await canTrusteeViewChart(patient.id, task.patient_id);
			if (!trusteeAllowed) error(403, 'That result is not on your chart');
		}
		if (task.doctor_id != null && !(await canViewerSeeDoctorRecord({ doctorId: task.doctor_id }, taskModule))) {
			error(403, 'That result is not on your chart');
		}
	} else {
		const doctor = await doctorForUser(locals.user.id);
		if (!doctor || (await accessStatus(task.patient_id, doctor.id)) !== 'granted') {
			error(403, 'That result is not on a chart you can open');
		}
		if (task.doctor_id != null && !(await canViewerSeeDoctorRecord({ doctorId: task.doctor_id }, taskModule))) {
			error(403, 'That result is not shared by the ordering clinician');
		}
	}
	let stored: Buffer;
	try {
		stored = await readTaskPdf(task.id);
	} catch {
		error(404, 'Result file is missing');
	}
	const bytes = await openPatientFile(task.patient_id, stored);
	if (!bytes) error(404, 'This medical record was deleted.');
	const disposition = url.searchParams.has('download') ? 'attachment' : 'inline';
	return new Response(new Uint8Array(bytes), {
		headers: {
			'Content-Type': 'application/pdf',
			'Content-Disposition': `${disposition}; filename="${downloadName(task.file_name)}"`,
			'Cache-Control': 'private, no-store',
			'X-Content-Type-Options': 'nosniff'
		}
	});
}
