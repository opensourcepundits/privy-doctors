<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import AccessRequests from '#lib/components/AccessRequests.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Timeline from '#lib/components/Timeline.svelte';
	import DatePicker from '#lib/components/ui/DatePicker.svelte';
	import { ageLabel } from '#lib/format';
	import { historyEvents, type HistorySlice } from '#lib/history';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let treatmentOngoing = $state(false);
	let addingTreatment = $state(false);
	let addingScan = $state(false);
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
	<a class="inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-brand hover:underline pointer-coarse:min-h-11" href="/patient/circle">
		<Icon name="arrow_back" class="text-[18px]" />
		My circle
	</a>
	<h1 class="display mt-1 text-2xl font-bold text-ink lg:text-3xl">{data.access.name}</h1>
	<p class="nums mt-1 text-sm text-muted">
		{[
			data.owner?.dob ? ageLabel(data.owner.dob, 'yrs') : '',
			data.access.pid,
			'You are a trustee for this chart.'
		]
			.filter(Boolean)
			.join(' · ')}
	</p>
	{#if data.access.view_chart && data.owner && !data.owner.shredded}
		<p class="mt-2 max-w-3xl text-sm text-muted">
			Conditions: {data.owner.conditions.join(' · ') || 'None filed'}. Allergies: {data.owner.allergies.join(' · ') || 'None filed'}.{#if data.owner.blood_type} Blood type {data.owner.blood_type}.{/if}
		</p>
	{/if}
</header>

<section class="space-y-4 px-4 py-4 lg:px-0">
	{#if form?.message}
		<p class="rounded-lg border border-danger-border bg-danger-soft px-4 py-3 text-sm text-danger-fg" role="alert">
			{form.message}
		</p>
	{/if}

	{#if data.access.accept_access}
		{#if data.requests.length}
			<div class="grid gap-3">
				<AccessRequests requests={data.requests} />
			</div>
		{:else}
			<p class="text-sm text-muted">No doctor requests are waiting.</p>
		{/if}
	{/if}

	{#if data.access.view_chart}
		{#if data.owner?.shredded}
			<p class="rounded-lg bg-ink px-4 py-3 text-sm text-surface">
				This medical record was deleted. Clinical notes, results, and files can no longer be opened.
			</p>
		{:else}
			<div class="space-y-4">
				<h2 class="display text-lg font-semibold text-ink">Health and medical history</h2>
				<nav class="no-scrollbar flex gap-2 overflow-x-auto pb-1" aria-label="History filters">
					{#each views as [id, label] (id)}
						<a
							class={[
								'inline-flex min-h-9 shrink-0 items-center rounded-full border px-3 py-1.5 text-sm font-semibold transition-colors motion-reduce:transition-none pointer-coarse:min-h-11',
								view === id
									? 'border-brand bg-brand text-surface'
									: 'border-line bg-surface text-muted hover:border-brand hover:text-ink'
							]}
							aria-current={view === id ? 'page' : undefined}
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
		<form
			class="card space-y-3"
			method="POST"
			action="?/treatment"
			use:enhance={() => {
				addingTreatment = true;
				return async ({ update }) => {
					try {
						await update();
					} finally {
						addingTreatment = false;
					}
				};
			}}
		>
			<div>
				<h3 class="display text-base font-semibold text-ink">Add a treatment</h3>
				<p class="mt-0.5 text-xs text-muted">It is tagged as added by you. {data.access.name} can remove it later.</p>
			</div>
			<label class="block text-sm font-semibold text-ink" for="circle-treatment-title">
				Treatment
				<input id="circle-treatment-title" class="field mt-1" name="title" required maxlength="120" placeholder="Treatment" />
			</label>
			<div class="block">
				<label class="block text-sm font-semibold text-ink" for="circle-treatment-started">Started</label>
				<DatePicker id="circle-treatment-started" class="mt-1" name="occurred_on" required max={data.today} value={data.today} />
			</div>
			<label class="flex min-h-9 items-center gap-2 text-sm font-semibold text-ink pointer-coarse:min-h-11">
				<input type="checkbox" name="ongoing" value="yes" bind:checked={treatmentOngoing} />
				It is still going on
			</label>
			{#if !treatmentOngoing}
				<div class="block">
					<label class="block text-sm font-semibold text-ink" for="circle-treatment-ended">Ended</label>
					<DatePicker id="circle-treatment-ended" class="mt-1" name="ended_on" required max={data.today} />
				</div>
			{/if}
			<label class="block text-sm font-semibold text-ink" for="circle-treatment-notes">
				Notes <span class="font-normal text-muted">(optional)</span>
				<textarea id="circle-treatment-notes" class="field mt-1" name="detail" maxlength="1000" placeholder="Anything a clinician should know"></textarea>
			</label>
			<button class="btn" type="submit" disabled={addingTreatment}>
				{addingTreatment ? 'Adding treatment…' : 'Add treatment'}
			</button>
		</form>

		<form
			class="card space-y-3"
			method="POST"
			action="?/scan"
			enctype="multipart/form-data"
			use:enhance={() => {
				addingScan = true;
				return async ({ update }) => {
					try {
						await update();
					} finally {
						addingScan = false;
					}
				};
			}}
		>
			<h3 class="display text-base font-semibold text-ink">Add a scan</h3>
			<label class="block text-sm font-semibold text-ink" for="circle-scan-title">
				Scan name
				<input id="circle-scan-title" class="field mt-1" name="title" required maxlength="120" placeholder="Scan name" />
			</label>
			<div class="block">
				<label class="block text-sm font-semibold text-ink" for="circle-scan-date">Date performed</label>
				<DatePicker id="circle-scan-date" class="mt-1" name="performed_on" required max={data.today} value={data.today} />
			</div>
			<label class="block text-sm font-semibold text-ink" for="circle-scan-file">
				Scan file (image or PDF)
				<input
					id="circle-scan-file"
					class="mt-1 block w-full text-sm text-ink-secondary file:mr-3 file:rounded-md file:border file:border-field-border file:bg-surface file:px-3 file:py-2 file:text-xs file:font-semibold file:text-ink hover:file:border-brand"
					name="file"
					type="file"
					required
					accept="image/jpeg,image/png,image/gif,image/webp,application/pdf,.pdf"
				/>
			</label>
			<button class="btn" type="submit" disabled={addingScan}>
				{addingScan ? 'Adding scan…' : 'Add scan'}
			</button>
		</form>
	{/if}

	{#if !data.access.view_chart && !data.access.accept_access && !data.access.add_records}
		<p class="text-sm text-muted">No permissions are turned on for this chart.</p>
	{/if}
</section>
