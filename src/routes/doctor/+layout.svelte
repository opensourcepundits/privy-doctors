<script lang="ts">
	import { afterNavigate, invalidate } from '$app/navigation';
	import { page } from '$app/state';
	import { onMount, setContext } from 'svelte';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import Frame from '#lib/components/Frame.svelte';
	import { pwa } from '#lib/pwa.svelte';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();
	const openConsults = 'doctor:open-consults';
	const RECHECK_COOLDOWN_MS = 15_000;
	let lastRecheckAt = 0;

	let cancelDialogOpen = $state(false);
	let cancelPatientName = $state('');
	let pendingCancelForm = $state<HTMLFormElement | null>(null);
	let confirmedCancelForm: HTMLFormElement | null = null;

	onMount(() => {
		pwa.warmTabs(nav.map((item) => item.href));
		pwa.scheduleSync();
	});

	afterNavigate((navigation) => {
		pwa.warmTabs(nav.map((item) => item.href));
		pwa.scheduleSync();
		if (navigation.type === 'enter' || !navigator.onLine) return;
		// Only refresh open consults when leaving a consultation flow (ordinary tab switches don't alter open sessions).
		const fromPath = navigation.from?.url.pathname ?? '';
		if (fromPath.includes('/consult')) {
			lastRecheckAt = Date.now();
			void invalidate(openConsults);
		}
	});

	function recheckOpenConsults() {
		if (document.visibilityState !== 'visible' || !navigator.onLine) return;
		const now = Date.now();
		if (now - lastRecheckAt < RECHECK_COOLDOWN_MS) return;
		lastRecheckAt = now;
		void invalidate(openConsults);
	}

	function handleCancelSubmit(event: SubmitEvent & { currentTarget: HTMLFormElement }, patientName: string) {
		if (confirmedCancelForm === event.currentTarget) {
			confirmedCancelForm = null;
			return;
		}
		event.preventDefault();
		pendingCancelForm = event.currentTarget;
		cancelPatientName = patientName;
		cancelDialogOpen = true;
	}

	function confirmCancel() {
		const target = pendingCancelForm;
		cancelDialogOpen = false;
		if (!target) return;
		confirmedCancelForm = target;
		target.requestSubmit();
	}

	setContext('mentions', {
		get doctors() {
			return data.directory;
		},
		portal: 'doctor' as const,
		get selfId() {
			return data.doctor.id;
		}
	});
	const path = $derived(page.url.pathname);
	const query = $derived(page.url.search);
	const notice = $derived(page.url.searchParams.get('notice'));
	const sessions = $derived(
		data.openConsults.filter((item) => {
			const consult = `/doctor/patients/${item.pid}/consult`;
			return path !== consult && !path.startsWith(`${consult}/`);
		})
	);
	const nav = $derived([
		{ href: '/doctor', label: 'Home', icon: 'home' },
		{ href: '/doctor/history', label: 'History', icon: 'history' },
		{ href: '/doctor/search?intent=consult', label: 'Consult', icon: 'add', fab: true, badge: data.openConsults.length || undefined },
		{ href: '/doctor/analytics', label: 'Data', icon: 'monitoring' },
		{ href: '/doctor/profile', label: 'Profile', icon: 'person' }
	]);
</script>

<svelte:document onvisibilitychange={recheckOpenConsults} />
<svelte:window
	onpageshow={(event) => {
		if (event.persisted && navigator.onLine) invalidate(openConsults);
	}}
/>

<Frame
	scheme="doctor"
	{path}
	{query}
	{notice}
	{nav}
	who={data.doctor.name}
	role={data.doctor.specialty}
	notifications={data.notifications}
	markSeen="/doctor/notifications?/seen"
>
	{#each sessions as session (session.id)}
		<div class="mx-4 mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-warning-border bg-warning-soft px-4 py-3 text-sm text-ink print:hidden lg:mx-0">
			<p class="min-w-0 flex-1">
				Consultation in progress with <span class="font-semibold">{session.first_name} {session.last_name}</span>.
			</p>
			<a class="btn-sm" href="/doctor/patients/{session.pid}/consult">Resume</a>
			<form
				method="POST"
				action="/doctor/session?/cancel"
				onsubmit={(event) => handleCancelSubmit(event, `${session.first_name} ${session.last_name}`)}
			>
				<input type="hidden" name="id" value={session.id} />
				<input type="hidden" name="return" value={path} />
				<button class="btn-sm-danger" type="submit">Cancel</button>
			</form>
		</div>
	{/each}
	{@render children()}
</Frame>

<ConfirmDialog
	bind:open={cancelDialogOpen}
	title="Cancel active consultation?"
	description="Cancel the consultation with {cancelPatientName}? Notes from this session will be discarded."
	confirmLabel="Cancel consultation"
	cancelLabel="Keep session"
	tone="danger"
	onconfirm={confirmCancel}
	oncancel={() => (pendingCancelForm = null)}
/>
