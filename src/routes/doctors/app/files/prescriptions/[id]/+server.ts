import { error } from '@sveltejs/kit';
import { doctorForUser } from '#lib/server/clinic';
import { soloPrescriptionPhotoForDoctor } from '#lib/server/solo';

function downloadName(name: string) {
	const cleaned = name.replace(/[/\\"]/g, '').replace(/[^\w.\- ()]+/g, '').slice(0, 80);
	return cleaned || 'prescription';
}

export async function GET({ params, locals, url }) {
	if (!locals.user || locals.user.role !== 'doctor') error(401, 'Sign in required');
	const doctor = await doctorForUser(locals.user.id);
	if (!doctor) error(403, 'Sign in required');
	const file = await soloPrescriptionPhotoForDoctor(Number(params.id), Number(doctor.id));
	if (!file?.bytes) error(404, 'Prescription photo not found');
	const disposition = url.searchParams.has('download') ? 'attachment' : 'inline';
	return new Response(new Uint8Array(file.bytes), {
		headers: {
			'Content-Type': file.content_type,
			'Content-Disposition': `${disposition}; filename="${downloadName(file.file_name)}"`,
			'Cache-Control': 'private, no-store',
			'X-Content-Type-Options': 'nosniff'
		}
	});
}
