import { fail, redirect } from '@sveltejs/kit';
import { liveDay } from '#lib/format';
import { MAX_REPORT_FILES, MAX_REPORT_FILE_BYTES } from '#lib/image-upload';
import { readSelfReport } from '#lib/report-form';
import { sealPatientFile } from '#lib/server/chart-crypto';
import {
	addReportFile,
	addSelfReport,
	alertClinicians,
	alertReportDoctors,
	deleteSelfReport,
	patientForUser,
	selfReportById
} from '#lib/server/clinic';
import { saveReportFile, sniffDocument } from '#lib/server/uploads';
import type { Actions } from './$types';

export async function load({ locals, parent }: { locals: App.Locals; parent: () => Promise<{ patient: { id: number } }> }) {
	if (locals.circle) redirect(303, '/patient');
	const { patient } = await parent();
	return { today: liveDay(), clinicians: await alertClinicians(patient.id) };
}

async function requirePatient(locals: App.Locals) {
	if (locals.circle) return { denied: fail(403, { message: 'Not available while viewing a circle chart.' }) };
	if (!locals.user || locals.user.role !== 'patient') redirect(303, '/login');
	const patient = await patientForUser(locals.user.id);
	if (!patient) redirect(303, '/login');
	return { patient };
}

async function prepareDocument(file: File) {
	if (file.size > MAX_REPORT_FILE_BYTES) {
		return { error: 'Each document must be 4 MB or smaller.' as const };
	}
	const bytes = Buffer.from(await file.arrayBuffer());
	const kind = sniffDocument(bytes);
	if (!kind) return { error: 'Attach an image or a PDF.' as const };
	return {
		name: file.name.replace(/[/\\]/g, '').slice(0, 120) || `document.${kind.ext}`,
		bytes,
		ext: kind.ext,
		type: kind.type
	};
}

export const actions: Actions = {
	submit: async ({ request, locals }) => {
		const auth = await requirePatient(locals);
		if ('denied' in auth) return auth.denied;
		const { patient } = auth;
		const data = await request.formData();
		const parsed = readSelfReport(data);
		if (!parsed.value) return fail(400, parsed);
		const picked = data.getAll('files').filter((item): item is File => item instanceof File && item.size > 0);
		if (picked.length > MAX_REPORT_FILES) {
			return fail(400, { ...parsed, message: `Attach at most ${MAX_REPORT_FILES} documents.` });
		}
		const prepared: { name: string; bytes: Buffer; ext: string; type: string }[] = [];
		for (const file of picked) {
			const doc = await prepareDocument(file);
			if ('error' in doc) return fail(400, { ...parsed, message: doc.error });
			prepared.push(doc);
		}
		const reportId = await addSelfReport(patient.id, parsed.value);
		for (const [index, file] of prepared.entries()) {
			const stored = `report-${reportId}-${index + 1}.${file.ext}`;
			await saveReportFile(stored, await sealPatientFile(patient.id, file.bytes));
			await addReportFile(reportId, file.name, stored, file.type);
		}
		const doctorIds = data.getAll('doctor_id').map((value) => Number(value));
		const alerted = await alertReportDoctors(reportId, patient, doctorIds, parsed.value.title);
		const notice = alerted.length ? `Self report filed. Alerted ${alerted.join(', ')}` : 'Self report filed';
		redirect(303, `/patient/history?notice=${encodeURIComponent(notice)}`);
	},

	stage: async ({ request, locals }) => {
		const auth = await requirePatient(locals);
		if ('denied' in auth) return auth.denied;
		const { patient } = auth;
		const data = await request.formData();
		const parsed = readSelfReport(data);
		if (!parsed.value) return fail(400, parsed);
		const reportId = await addSelfReport(patient.id, parsed.value);
		return { reportId };
	},

	attach: async ({ request, locals }) => {
		const auth = await requirePatient(locals);
		if ('denied' in auth) return auth.denied;
		const { patient } = auth;
		const data = await request.formData();
		const reportId = Number(data.get('report_id'));
		if (!Number.isInteger(reportId) || reportId <= 0) {
			return fail(400, { message: 'Missing self report reference.' });
		}
		const report = await selfReportById(patient.id, reportId);
		if (!report) return fail(404, { message: 'Self report not found.' });
		if (report.files.length >= MAX_REPORT_FILES) {
			return fail(400, { message: `Attach at most ${MAX_REPORT_FILES} documents.` });
		}
		const file = data.get('file');
		if (!(file instanceof File) || file.size === 0) {
			return fail(400, { message: 'Choose a document to upload.' });
		}
		const doc = await prepareDocument(file);
		if ('error' in doc) return fail(400, { message: doc.error });
		const stored = `report-${reportId}-${report.files.length + 1}.${doc.ext}`;
		await saveReportFile(stored, await sealPatientFile(patient.id, doc.bytes));
		await addReportFile(reportId, doc.name, stored, doc.type);
		return { ok: true };
	},

	complete: async ({ request, locals }) => {
		const auth = await requirePatient(locals);
		if ('denied' in auth) return auth.denied;
		const { patient } = auth;
		const data = await request.formData();
		const reportId = Number(data.get('report_id'));
		if (!Number.isInteger(reportId) || reportId <= 0) {
			return fail(400, { message: 'Missing self report reference.' });
		}
		const report = await selfReportById(patient.id, reportId);
		if (!report) return fail(404, { message: 'Self report not found.' });
		const doctorIds = data.getAll('doctor_id').map((value) => Number(value));
		const alerted = await alertReportDoctors(reportId, patient, doctorIds, report.title);
		const notice = alerted.length ? `Self report filed. Alerted ${alerted.join(', ')}` : 'Self report filed';
		redirect(303, `/patient/history?notice=${encodeURIComponent(notice)}`);
	},

	discard: async ({ request, locals }) => {
		const auth = await requirePatient(locals);
		if ('denied' in auth) return auth.denied;
		const { patient } = auth;
		const data = await request.formData();
		const reportId = Number(data.get('report_id'));
		if (Number.isInteger(reportId) && reportId > 0) {
			await deleteSelfReport(patient.id, reportId);
		}
		return { ok: true };
	}
};
