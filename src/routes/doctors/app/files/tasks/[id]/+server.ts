import { error } from '@sveltejs/kit';
import { doctorForUser } from '#lib/server/clinic';
import { soloTaskFileForDoctor } from '#lib/server/solo';

function downloadName(name: string | null) {
	const cleaned = (name ?? 'result.pdf').replace(/[/\\"]/g, '').replace(/[^\w.\- ()]+/g, '').slice(0, 80);
	const base = cleaned || 'result.pdf';
	return base.toLowerCase().endsWith('.pdf') ? base : `${base}.pdf`;
}

export async function GET({ params, locals, url }) {
	if (!locals.user || locals.user.role !== 'doctor') error(401, 'Sign in required');
	const doctor = await doctorForUser(locals.user.id);
	if (!doctor) error(403, 'Sign in required');
	const task = await soloTaskFileForDoctor(Number(params.id), Number(doctor.id));
	if (!task?.file_bytes) error(404, 'Result not found');
	const disposition = url.searchParams.has('download') ? 'attachment' : 'inline';
	return new Response(new Uint8Array(task.file_bytes), {
		headers: {
			'Content-Type': 'application/pdf',
			'Content-Disposition': `${disposition}; filename="${downloadName(task.file_name)}"`,
			'Cache-Control': 'private, no-store',
			'X-Content-Type-Options': 'nosniff'
		}
	});
}
