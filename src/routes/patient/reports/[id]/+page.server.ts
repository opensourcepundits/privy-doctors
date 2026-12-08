import { error, fail, redirect } from '@sveltejs/kit';
import { eyesOn } from '#lib/eyes';
import { isoDate, liveDay } from '#lib/format';
import { readSelfReport } from '#lib/report-form';
import { deleteSelfReport, patientForUser, selfReportById, updateSelfReport } from '#lib/server/clinic';

export async function load({ params, parent }) {
	const { patient, preview, circle, readOnly } = await parent();
	const report = await selfReportById(patient.id, Number(params.id));
	if (!report || (circle && eyesOn(report.eyes_only))) error(404, 'Self report not found');
	return {
		report,
		occurredOn: isoDate(report.occurred_on),
		today: liveDay(),
		preview,
		readOnly
	};
}

export const actions = {
	remove: async ({ params, locals }) => {
		if (locals.circle) return fail(403, { message: 'This chart is read-only from My circle.' });
		if (!locals.user || locals.user.role !== 'patient') redirect(303, '/login');
		const patient = await patientForUser(locals.user.id);
		if (!patient) redirect(303, '/login');
		const removed = await deleteSelfReport(patient.id, Number(params.id));
		if (!removed) return fail(400, { message: 'That self-reported record could not be removed.' });
		redirect(303, '/patient/history?view=reports&notice=Removed%20from%20chart');
	},
	update: async ({ request, params, locals }) => {
		if (locals.circle) return fail(403, { message: 'This chart is read-only from My circle.' });
		if (!locals.user || locals.user.role !== 'patient') redirect(303, '/login');
		const patient = await patientForUser(locals.user.id);
		if (!patient) redirect(303, '/login');
		const parsed = readSelfReport(await request.formData());
		if (!parsed.value) return fail(400, parsed);
		const result = await updateSelfReport(patient.id, Number(params.id), parsed.value);
		if ('error' in result) return fail(400, { ...parsed, message: result.error });
		const notice = 'unchanged' in result ? 'No changes to save' : 'Self report updated';
		redirect(303, `/patient/reports/${params.id}?notice=${encodeURIComponent(notice)}`);
	}
};
