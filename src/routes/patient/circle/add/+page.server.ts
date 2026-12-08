import { fail, redirect } from '@sveltejs/kit';
import { liveDay } from '#lib/format';
import { addTrusteeScan, addTrusteeTreatment, prepareTrusteeFile } from '#lib/server/circle';

export async function load({ locals }) {
	if (!locals.circle || !locals.circle.add_records) {
		redirect(303, '/patient');
	}
	return {
		today: liveDay()
	};
}

export const actions = {
	treatment: async ({ request, locals }) => {
		if (!locals.circle || !locals.circle.add_records) {
			return fail(403, { message: 'You cannot add records to this chart.', form: 'treatment' });
		}
		const data = await request.formData();
		const result = await addTrusteeTreatment(locals.circle.actorId, locals.circle.pid, {
			title: String(data.get('title') ?? ''),
			occurredOn: String(data.get('occurred_on') ?? ''),
			endedOn: String(data.get('ended_on') ?? ''),
			ongoing: data.get('ongoing') === 'yes',
			detail: String(data.get('detail') ?? '')
		});
		if ('error' in result) return fail(400, { message: result.error, form: 'treatment' });
		redirect(303, `/patient/history?view=reports&notice=${encodeURIComponent('Treatment added')}`);
	},
	scan: async ({ request, locals }) => {
		if (!locals.circle || !locals.circle.add_records) {
			return fail(403, { message: 'You cannot add records to this chart.', form: 'scan' });
		}
		const data = await request.formData();
		const picked = data.get('file');
		if (!(picked instanceof File)) {
			return fail(400, { message: 'Choose an image or a PDF.', form: 'scan' });
		}
		const file = await prepareTrusteeFile(picked);
		if ('error' in file) return fail(400, { message: file.error, form: 'scan' });
		const result = await addTrusteeScan(
			locals.circle.actorId,
			locals.circle.pid,
			{
				title: String(data.get('title') ?? ''),
				performedOn: String(data.get('performed_on') ?? '')
			},
			file
		);
		if ('error' in result) return fail(400, { message: result.error, form: 'scan' });
		redirect(303, `/patient/history?view=images&notice=${encodeURIComponent('Scan added')}`);
	}
};
