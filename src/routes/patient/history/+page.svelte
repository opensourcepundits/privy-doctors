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
	const visibleUrl = $derived(page.shallow?.url ?? page.url);
	const rawView = $derived(visibleUrl.searchParams.get('view') ?? 'all');
	const displayMode = $derived(
		modeOverride ?? (rawView === 'calendar' || visibleUrl.searchParams.get('mode') === 'calendar' ? 'calendar' : 'timeline')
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
	type ViewId = (typeof views)[number][0];
	type CategoryId = Exclude<ViewId, 'all'>;
	const categoryIds: readonly CategoryId[] = views
		.map(([id]) => id)
		.filter((id): id is CategoryId => id !== 'all');
	const validCategorySet = new Set<string>(categoryIds);

	const selectedViews = $derived.by<CategoryId[]>(() => {
		if (!rawView || rawView === 'all' || rawView === 'calendar') return [];
		const picked = rawView
			.split(',')
			.map((part) => part.trim())
			.filter((part): part is CategoryId => validCategorySet.has(part));
		const unique = [...new Set(picked)];
		return unique.length >= categoryIds.length ? [] : unique;
	});

	const activeSlices = $derived<readonly HistorySlice[]>(
		selectedViews.length ? selectedViews : ['all']
	);

	const modeOptions = [
		{ value: 'timeline', label: 'Timeline', icon: 'view_timeline' },
		{ value: 'calendar', label: 'Calendar', icon: 'calendar_month' }
	] as const;

	function syncUrl(nextViews: readonly CategoryId[], nextMode: 'timeline' | 'calendar' = displayMode) {
		const url = new URL(visibleUrl.href);
		if (nextViews.length) url.searchParams.set('view', nextViews.join(','));
		else url.searchParams.delete('view');
		if (nextMode === 'calendar') url.searchParams.set('mode', 'calendar');
		else url.searchParams.delete('mode');
		goto(`${url.pathname}${url.search}${url.hash}`, { replace: true, shallow: true, reset: false });
	}

	function setDisplayMode(next: 'timeline' | 'calendar') {
		modeOverride = next;
		syncUrl(selectedViews, next);
	}

	function toggleView(id: ViewId) {
		if (id === 'all') {
			syncUrl([]);
			return;
		}
		const exists = selectedViews.includes(id);
		const next = exists
			? selectedViews.filter((item) => item !== id)
			: [...selectedViews, id];
		syncUrl(next.length >= categoryIds.length ? [] : next);
	}

	function labelForView(id: CategoryId) {
		return views.find(([vid]) => vid === id)?.[1] ?? id;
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

<div class="mt-4 max-w-3xl space-y-2 px-4 lg:px-0">
	<div class="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="History categories">
		{#each views as [id, label, icon] (id)}
			{@const active = id === 'all' ? selectedViews.length === 0 : selectedViews.includes(id)}
			<button
				class={[
					'flex h-11 w-full items-center justify-between gap-2 rounded-lg border px-3 text-left text-xs font-semibold transition-colors motion-reduce:transition-none sm:text-[13px]',
					active
						? 'border-brand bg-brand text-surface shadow-xs'
						: 'border-line bg-surface text-ink-secondary hover:border-brand/60 hover:text-ink'
				]}
				type="button"
				aria-pressed={active}
				onclick={() => toggleView(id)}
			>
				<span class="flex min-w-0 items-center gap-2">
					<Icon name={icon} class="shrink-0 text-[16px]" />
					<span class="truncate">{label}</span>
				</span>
				{#if active}
					<Icon name="check" class="shrink-0 text-[15px]" />
				{/if}
			</button>
		{/each}
	</div>
	<div class="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
		{#if selectedViews.length}
			<p role="status" aria-live="polite">
				Filtering: <strong class="text-ink">{selectedViews.map(labelForView).join(' + ')}</strong>
			</p>
			<button
				class="font-semibold text-brand hover:underline"
				type="button"
				onclick={() => toggleView('all')}
			>
				Reset filters
			</button>
		{:else}
			<p>Select one or more filter cards to combine categories.</p>
		{/if}
	</div>
</div>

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
			{@const filteredCalendarEvents = filterCalendarEventsBySlice(allCalendarEvents, activeSlices)}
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
						activeSlices,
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
				back={visibleUrl.pathname + visibleUrl.search}
				emptyHref={selectedViews.length ? '?view=all' : ''}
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
