<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import AccessRequests from '#lib/components/AccessRequests.svelte';
	import Timeline from '#lib/components/Timeline.svelte';
	import { ageLabel } from '#lib/format';
	import { historyEvents, type HistorySlice } from '#lib/history';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let treatmentOngoing = $state(false);
	const view = $derived(page.url.searchParams.get('view') ?? 'all');
	const views = [
		['all', 'All history'],
		['consultations', 'Consultations'],
		['reports', 'Self reports'],
		['tasks', 'Tasks & tracking'],
		['diagnostics', 'Diagnostics'],
		['images', 'Medical images'],
		['procedures', 'Procedures'],
		['vaccinations', 'Vaccinations']
	] as const;

	const events = $derived.by(() => {
		if (!data.access.view_chart || !data.record || !data.owner || data.owner.shredded) return [];
		const pid = data.access.pid;
		return historyEvents(
			{
				encounters: data.record.encounters,
				reports: data.record.reports,
				labs: data.record.labs,
				imaging: data.record.imaging,
				surgeries: data.owner.surgeries,
				vaccinations: data.record.vaccinations,
				tasks: data.record.tasks,
				monitoringPlans: data.record.monitoringPlans,
				monitoringEntries: data.record.monitoringEntries,
				vitals: data.record.vitals,
				prescriptions: data.record.prescriptions
			},
			view as HistorySlice,
			{
				lab: (id) => `/patient/circle/${pid}/labs/${id}`,
				image: (id) => `/patient/circle/${pid}/imaging/${id}`,
				visit: (id) => `/patient/circle/${pid}/visits/${id}`,
				report: (id) => `/patient/circle/${pid}/reports/${id}`
			}
		);
	});
</script>

<header class="px-4 pt-6 lg:px-0">
	<a class="text-sm font-semibold text-brand" href="/patient/circle">My circle</a>
	<h1 class="display mt-2 text-2xl font-bold lg:text-3xl">{data.access.name}</h1>
	<p class="mt-1 text-sm text-[#64748B]">
		{[
			data.owner?.dob ? ageLabel(data.owner.dob, 'yrs') : '',
			data.access.pid,
			'You are a trustee for this chart.'
		]
			.filter(Boolean)
			.join(' · ')}
	</p>
	{#if data.access.view_chart && data.owner && !data.owner.shredded}
		<p class="mt-2 max-w-3xl text-sm text-[#64748B]">
			Conditions: {data.owner.conditions.join(' · ') || 'None filed'}. Allergies: {data.owner.allergies.join(' · ') || 'None filed'}.{#if data.owner.blood_type} Blood type {data.owner.blood_type}.{/if}
		</p>
	{/if}
</header>

<section class="space-y-4 px-4 py-4 lg:px-0">
	{#if form?.message}
		<p class="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{form.message}</p>
	{/if}

	{#if data.access.accept_access}
		{#if data.requests.length}
			<div class="grid gap-3">
				<AccessRequests requests={data.requests} />
			</div>
		{:else}
			<p class="text-sm text-[#64748B]">No doctor requests are waiting.</p>
		{/if}
	{/if}

	{#if data.access.view_chart}
		{#if data.owner?.shredded}
			<p class="rounded-xl bg-[#0F172A] px-3 py-2 text-sm text-white">
				This medical record was deleted. Clinical notes, results, and files can no longer be opened.
			</p>
		{:else}
			<div class="space-y-4">
				<h2 class="display text-lg font-semibold">Health and medical history</h2>
				<nav class="flex gap-2 overflow-x-auto pb-1" aria-label="History filters">
					{#each views as [id, label] (id)}
						<a
							class="shrink-0 rounded-full px-3 py-2 text-sm font-semibold {view === id ? 'bg-brand text-white' : 'bg-white text-[#64748B]'}"
							href="?view={id}"
						>
							{label}
						</a>
					{/each}
				</nav>
				<Timeline {events} emptyHref={view !== 'all' ? '?view=all' : ''} />
			</div>
		{/if}
	{/if}

	{#if data.access.add_records}
		<form class="card space-y-2" method="POST" action="?/treatment" use:enhance>
			<p class="font-semibold">Add a treatment</p>
			<p class="text-xs text-[#64748B]">It is tagged as added by you. {data.access.name} can remove it later.</p>
			<input class="field" name="title" required maxlength="120" placeholder="Treatment" />
			<label class="block text-sm font-semibold">
				Started
				<input class="field mt-1" name="occurred_on" type="date" required max={data.today} value={data.today} />
			</label>
			<label class="flex items-center gap-2 text-sm font-semibold">
				<input type="checkbox" name="ongoing" value="yes" bind:checked={treatmentOngoing} />
				It is still going on
			</label>
			{#if !treatmentOngoing}
				<label class="block text-sm font-semibold">
					Ended
					<input class="field mt-1" name="ended_on" type="date" required max={data.today} />
				</label>
			{/if}
			<label class="block text-sm font-semibold">
				Notes
				<textarea class="field mt-1" name="detail" maxlength="1000" placeholder="Anything a clinician should know"></textarea>
			</label>
			<button class="btn" type="submit">Add treatment</button>
		</form>
		<form class="card space-y-2" method="POST" action="?/scan" enctype="multipart/form-data" use:enhance>
			<p class="font-semibold">Add a scan</p>
			<input class="field" name="title" required maxlength="120" placeholder="Scan name" />
			<input class="field" name="performed_on" type="date" required max={data.today} value={data.today} />
			<input name="file" type="file" required accept="image/jpeg,image/png,image/gif,image/webp,application/pdf,.pdf" />
			<button class="btn" type="submit">Add scan</button>
		</form>
	{/if}

	{#if !data.access.view_chart && !data.access.accept_access && !data.access.add_records}
		<p class="text-sm text-[#64748B]">No permissions are turned on for this chart.</p>
	{/if}
</section>
