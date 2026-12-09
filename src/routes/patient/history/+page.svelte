<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import CareCalendar from '#lib/components/CareCalendar.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import SegmentedControl from '#lib/components/SegmentedControl.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import Timeline from '#lib/components/Timeline.svelte';
	import {
		buildFullCalendarEvents,
		filterCalendarEventsBySlice,
		patientCalendarLinks
	} from '#lib/care-calendar';
	import { ageLabel } from '#lib/format';
	import { historyEvents, type HistorySlice } from '#lib/history';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let modeOverride = $state<'timeline' | 'calendar' | null>(null);
	const rawView = $derived(page.url.searchParams.get('view') ?? 'all');
	const displayMode = $derived(
		modeOverride ?? (rawView === 'calendar' || page.url.searchParams.get('mode') === 'calendar' ? 'calendar' : 'timeline')
	);
	const views = [
		['all', 'All history', 'view_timeline'],
		['consultations', 'Consultations', 'stethoscope'],
		['reports', 'Self reports', 'edit_note'],
		['tasks', 'Tasks & tracking', 'checklist'],
		['diagnostics', 'Diagnostics', 'biotech'],
		['images', 'Medical images', 'radiology'],
		['procedures', 'Procedures', 'healing'],
		['vaccinations', 'Vaccinations', 'vaccines']
	] as const;
	const validViewIds = new Set<string>(views.map(([id]) => id));
	const view = $derived(rawView === 'calendar' || !validViewIds.has(rawView) ? 'all' : rawView);

	const modeOptions = [
		{ value: 'timeline', label: 'Timeline', icon: 'view_timeline' },
		{ value: 'calendar', label: 'Calendar', icon: 'calendar_month' }
	] as const;

	function setDisplayMode(next: 'timeline' | 'calendar') {
		modeOverride = next;
		const url = new URL(page.url.href);
		if (next === 'calendar') url.searchParams.set('mode', 'calendar');
		else url.searchParams.delete('mode');
		goto(`${url.pathname}${url.search}${url.hash}`, { replaceState: true, shallow: true, state: page.state });
	}

	function filterHref(id: string) {
		return displayMode === 'calendar' ? `?view=${id}&mode=calendar` : `?view=${id}`;
	}
</script>

<header class="px-4 pt-5 lg:px-0">
	<div class="flex flex-wrap items-start justify-between gap-3">
		<div class="min-w-0">
			<h1 class="display text-2xl font-bold text-ink">Health and medical history</h1>
			<p class="nums text-sm text-ink-secondary">
				{[`${data.patient.first_name} ${data.patient.last_name}`, ageLabel(data.patient.dob, 'yrs'), data.patient.pid].filter(Boolean).join(' · ')}
			</p>
		</div>
		<SegmentedControl
			mode="group"
			tone="ink"
			size="sm"
			ariaLabel="History display mode"
			options={modeOptions}
			value={displayMode}
			onchange={setDisplayMode}
		/>
	</div>
	<p class="mt-3 max-w-3xl text-sm text-muted">
		Conditions: {data.patient.conditions.join(' · ') || 'None filed'}. Allergies: {data.patient.allergies.join(' · ') || 'None filed'}.{#if data.patient.blood_type} Blood type {data.patient.blood_type}.{/if}
	</p>
</header>

<nav class="mt-4 flex flex-wrap items-center gap-2 px-4 lg:px-0" aria-label="History categories">
	{#each views as [id, label, icon] (id)}
		<a
			class={[
				'inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors motion-reduce:transition-none pointer-coarse:min-h-11 sm:text-sm',
				view === id
					? 'border-brand bg-brand text-surface shadow-xs'
					: 'border-line bg-surface text-ink-secondary hover:border-brand/60 hover:text-ink'
			]}
			aria-current={view === id ? 'page' : undefined}
			href={filterHref(id)}
		>
			<Icon name={icon} class="text-[16px]" />
			{label}
		</a>
	{/each}
	{#if view !== 'all'}
		<a class="inline-flex min-h-9 items-center px-2 text-xs font-semibold text-brand hover:underline pointer-coarse:min-h-11" href={filterHref('all')}>
			Reset
		</a>
	{/if}
</nav>

<section class="px-3 py-6 sm:px-4 lg:px-0">
	{#await data.record}
		<Skeleton count={4} />
	{:then record}
		{#if displayMode === 'calendar'}
			{@const allCalendarEvents = record
				? buildFullCalendarEvents({
						prescriptions: record.prescriptions,
						doseLogs: record.doseLogs,
						monitoringPlans: record.monitoringPlans,
						monitoringEntries: record.monitoringEntries,
						selfReports: record.reports,
						appointments: record.appointments,
						encounters: record.encounters,
						labs: record.labs,
						imaging: record.imaging,
						vaccinations: record.vaccinations,
						vitals: record.vitals,
						tasks: record.tasks,
						certificates: record.certificates,
						today: data.today,
						links: patientCalendarLinks()
					})
				: []}
			{@const filteredCalendarEvents = filterCalendarEventsBySlice(allCalendarEvents, view)}
			<div class="max-w-3xl">
				<CareCalendar events={filteredCalendarEvents} today={data.today} />
			</div>
		{:else}
			{@const events = !record
				? []
				: historyEvents(
						{
							encounters: record.encounters,
							reports: record.reports,
							labs: record.labs,
							imaging: record.imaging,
							surgeries: data.patient.surgeries,
							vaccinations: record.vaccinations,
							tasks: record.tasks,
							monitoringPlans: record.monitoringPlans,
							monitoringEntries: record.monitoringEntries,
							vitals: record.vitals,
							prescriptions: record.prescriptions
						},
						view as HistorySlice,
						{
							lab: (id) => `/patient/labs/${id}`,
							image: (id) => `/patient/imaging/${id}`,
							visit: (id) => `/patient/visits/${id}`,
							download: (id) => `/patient/visits/${id}/report`,
							report: (id) => `/patient/reports/${id}`,
							procedure: (item) =>
								`/patient/history/procedures?year=${encodeURIComponent(item.year)}&name=${encodeURIComponent(item.name)}`,
							vaccine: () => '/patient/vaccinations',
							tasks: () => '/patient/tasks',
							monitoring: (planId) => `/patient/monitoring?plan=${planId}`,
							vitals: () => '/patient/vitals',
							prescriptions: () => '/patient/prescriptions',
							medications: () => '/patient/medications',
							privacy: !data.readOnly,
							removable: !data.readOnly,
							share: !data.readOnly
						}
					)}
			<Timeline
				{events}
				today={data.today}
				back={page.url.pathname + page.url.search}
				emptyHref={view !== 'all' ? '?view=all' : ''}
				removeAction={!data.readOnly ? '?/remove' : ''}
			/>
		{/if}
	{:catch}
		<article class="card flex flex-wrap items-center justify-between gap-3">
			<p class="text-sm text-muted">The history could not be loaded.</p>
			<button class="btn-sm-line" type="button" onclick={() => void invalidateAll()}>Try again</button>
		</article>
	{/await}
</section>
