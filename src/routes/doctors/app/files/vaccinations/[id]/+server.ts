import { error } from '@sveltejs/kit';
import { doctorForUser } from '#lib/server/clinic';
import { soloVaccinationProofForDoctor } from '#lib/server/solo';

function downloadName(name: string) {
	const cleaned = name.replace(/[/\\"]/g, '').replace(/[^\w.\- ()]+/g, '').slice(0, 80);
	return cleaned || 'vaccination';
}

export async function GET({ params, locals, url }) {
	if (!locals.user || locals.user.role !== 'doctor') error(401, 'Sign in required');
	const doctor = await doctorForUser(locals.user.id);
	if (!doctor) error(403, 'Sign in required');
	const file = await soloVaccinationProofForDoctor(Number(params.id), Number(doctor.id));
	if (!file?.proof_bytes) error(404, 'Vaccination photo not found');
	const disposition = url.searchParams.has('download') ? 'attachment' : 'inline';
	return new Response(new Uint8Array(file.proof_bytes), {
		headers: {
			'Content-Type': file.proof_type,
			'Content-Disposition': `${disposition}; filename="${downloadName(file.proof_name)}"`,
			'Cache-Control': 'private, no-store',
			'X-Content-Type-Options': 'nosniff'
		}
	});
}
