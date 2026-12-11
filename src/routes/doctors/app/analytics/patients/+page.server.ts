import { redirect } from '@sveltejs/kit';

export function load({ url }: { url: URL }) {
	const q = url.searchParams.get('q');
	redirect(303, q ? `/doctors/app/patients?q=${encodeURIComponent(q)}` : '/doctors/app/patients');
}
