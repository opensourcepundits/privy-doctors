import { redirect } from '@sveltejs/kit';
import { requireSoloDoctor } from '#lib/server/guard';
import { soloCancelConsult } from '#lib/server/solo';

export function load() {
	redirect(303, '/doctors/app');
}

export const actions = {
	cancel: async ({ request, locals }) => {
		const doctor = await requireSoloDoctor(locals);
		const data = await request.formData();
		const id = Number(data.get('id'));
		const raw = String(data.get('return') ?? '');
		const back = raw.startsWith('/doctors/app') && !raw.includes('/consult') ? raw : '';
		const result = await soloCancelConsult(id, doctor.id);
		if ('error' in result) {
			redirect(303, `${back || '/doctors/app'}?notice=${encodeURIComponent(result.error)}`);
		}
		const dest = back || `/doctors/app/patients/${result.pid}`;
		redirect(303, `${dest}?notice=${encodeURIComponent('Consultation cancelled')}`);
	}
};
