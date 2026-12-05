<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { onMount, setContext } from 'svelte';
	import Frame from '#lib/components/Frame.svelte';
	import { pwa } from '#lib/pwa.svelte';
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
	const nav = [
		{ href: '/patient', label: 'Home', icon: 'home' },
		{ href: '/patient/book', label: 'Book', icon: 'calendar_month' },
		{ href: '/patient/tasks', label: 'To do', icon: 'checklist' },
		{ href: '/patient/history', label: 'History', icon: 'clinical_notes' },
		{ href: '/patient/profile', label: 'Profile', icon: 'person' }
	];
	const quickAction = $derived(
		path === '/patient'
			? null
			: { href: '/patient/report', label: 'Report something', shortLabel: 'Report', icon: 'edit_note' }
	);

	onMount(() => {
		if (!data.preview) {
			pwa.warmTabs(nav.map((item) => item.href));
			pwa.scheduleSync();
		}
	});

	afterNavigate(() => {
		if (!data.preview) {
			pwa.warmTabs(nav.map((item) => item.href));
			pwa.scheduleSync();
		}
	});
</script>

<Frame
	scheme="patient"
	{path}
	{query}
	{notice}
	{nav}
	who="{data.patient.first_name} {data.patient.last_name}"
	role="Patient portal"
	notifications={data.notifications}
	markSeen={data.preview ? '' : '/patient/notifications?/seen'}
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
