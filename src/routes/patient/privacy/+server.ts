import { error, redirect } from '@sveltejs/kit';
import { patientForUser } from '#lib/server/clinic';
import { setEyesOnly } from '#lib/server/privacy';

const kinds = new Set(['encounter', 'prescription', 'report', 'lab', 'imaging', 'vaccination', 'procedure', 'monitoring']);

function safeBack(value: string) {
	if (!value.startsWith('/patient') || value.startsWith('//') || value.includes('\\') || value.includes('://')) return '/patient';
	return value;
}

export async function POST({ locals, request }) {
	if (locals.circle) error(403, 'Not allowed while viewing a circle chart');
	if (!locals.user || locals.user.role !== 'patient') error(401, 'Sign in');
	const patient = await patientForUser(locals.user.id);
	if (!patient) error(401, 'Sign in');
	const data = await request.formData();
	const kind = String(data.get('kind') ?? '');
	const id = Number(data.get('id'));
	const on = data.get('on') === 'yes';
	const back = safeBack(String(data.get('back') ?? ''));
	const procedure = { year: String(data.get('year') ?? '').trim(), name: String(data.get('name') ?? '').trim() };
	if (kinds.has(kind) && (kind === 'procedure' || (Number.isInteger(id) && id > 0))) {
		await setEyesOnly(patient.id, kind as 'encounter' | 'prescription' | 'report' | 'lab' | 'imaging' | 'vaccination' | 'procedure' | 'monitoring', id, on, procedure);
	}
	redirect(303, back);
}
