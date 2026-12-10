<script lang="ts">
	import { page } from '$app/state';
	import { setContext } from 'svelte';
	import Frame from '#lib/components/Frame.svelte';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();
	setContext('mentions', {
		get doctors() {
			return data.directory;
		},
		portal: 'patient' as const,
		selfId: null
	});
	const path = $derived(page.url.pathname);
	const query = $derived(page.url.search);
	const notice = $derived(page.url.searchParams.get('notice'));
	const isCircle = $derived(Boolean(data.circle));
	const nav = $derived(
		data.circle
			? [
					{ href: '/patient', label: 'Chart', icon: 'home' },
					...(data.circle.view_chart
						? [
								{ href: '/patient/tasks', label: 'To do', icon: 'checklist' },
								{ href: '/patient/history', label: 'Timeline', icon: 'clinical_notes' }
							]
						: [])
				]
			: [
					{ href: '/patient', label: 'Home', icon: 'home' },
					{ href: '/patient/book', label: 'Book', icon: 'calendar_month' },
					{ href: '/patient/tasks', label: 'To do', icon: 'checklist' },
					{ href: '/patient/history', label: 'History', icon: 'clinical_notes' },
					{ href: '/patient/sharing', label: 'Sharing', icon: 'share' },
					{ href: '/patient/profile', label: 'Profile', icon: 'person' }
				]
	);
	const quickAction = $derived(
		data.circle
			? data.circle.add_records && path !== '/patient/circle/add'
				? { href: '/patient/circle/add', label: 'Add treatment or scan', shortLabel: 'Add record', icon: 'note_add' }
				: null
			: path === '/patient'
				? null
				: { href: '/patient/report', label: 'Report something', shortLabel: 'Report', icon: 'edit_note' }
	);
	const circleBanner = $derived(
		data.circle
			? {
					ownerName: data.circle.name,
					actorName: data.circle.actorName,
					exitAction: '/patient/circle/leave'
				}
			: null
	);
</script>

<Frame
	scheme="patient"
	theme={isCircle ? 'circle' : 'patient'}
	{circleBanner}
	{path}
	{query}
	{notice}
	{nav}
	who="{data.patient.first_name} {data.patient.last_name}"
	role={data.circle ? `Circle chart · via ${data.circle.actorName}` : 'Patient portal'}
	notifications={data.notifications}
	markSeen={data.readOnly ? '' : '/patient/notifications?/seen'}
	{quickAction}
>
	{#if data.patient.shredded}
		<p class="mx-4 mt-4 rounded-lg bg-ink px-3.5 py-2.5 text-sm text-surface print:hidden lg:mx-0">
			This medical record was deleted. Clinical notes, results, and files can no longer be opened.
		</p>
	{/if}
	{#if data.preview}
		<p class="mx-4 mt-4 rounded-lg bg-ink px-3.5 py-2.5 text-sm text-surface print:hidden lg:mx-0">
			Viewing the patient portal as {data.patient.first_name} {data.patient.last_name}. <a class="font-semibold underline" href="/doctor">Return to the clinic</a>
		</p>
	{/if}
	{@render children()}
</Frame>
