<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import CareCalendar from '#lib/components/CareCalendar.svelte';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import SegmentedControl from '#lib/components/SegmentedControl.svelte';
	import SignupLink from '#lib/components/SignupLink.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import TaskChecklist from '#lib/components/TaskChecklist.svelte';
	import VaxxList from '#lib/components/VaxxList.svelte';
	import Timeline from '#lib/components/Timeline.svelte';
	import { buildFullCalendarEvents, doctorCalendarLinks, filterCalendarEventsBySlice } from '#lib/care-calendar';
	import { ageLabel, asDate, formatDate } from '#lib/format';
	import { byRecent, historyEvents, type HistorySlice, type TimelineEvent } from '#lib/history';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let modeOverride = $state<'timeline' | 'calendar' | null>(null);
	let orderingLab = $state(false);
	let cancelDialogOpen = $state(false);
	let pendingCancelForm = $state<HTMLFormElement | null>(null);
	let confirmedCancelForm: HTMLFormElement | null = null;

	const tabs = [
		['timeline', 'All', 'view_timeline'],
		['consults', 'Consults', 'stethoscope'],
		['prescriptions', 'Prescriptions', 'medication'],
		['images', 'Images', 'radiology'],
		['labs', 'Labs', 'biotech'],
		['tasks', 'Tasks', 'checklist']
	] as const;
	type TabId = (typeof tabs)[number][0];
	type ChartFilterId = Exclude<TabId, 'timeline'>;
	const filterIds: readonly ChartFilterId[] = tabs
		.map(([id]) => id)
		.filter((id): id is ChartFilterId => id !== 'timeline');
	const validFilterSet = new Set<string>(filterIds);

	const visibleUrl = $derived(page.shallow?.url ?? page.url);
	const rawTab = $derived(visibleUrl.searchParams.get('tab'));
	const displayMode = $derived<'timeline' | 'calendar'>(
		modeOverride ?? (rawTab === 'calendar' || visibleUrl.searchParams.get('mode') === 'calendar' ? 'calendar' : 'timeline')
	);
	const selectedTabs = $derived.by<ChartFilterId[]>(() => {
		if (!rawTab || rawTab === 'timeline' || rawTab === 'calendar') return [];
		const picked = rawTab
			.split(',')
			.map((part) => {
				const clean = part.trim();
				return clean === 'checkups' ? 'consults' : clean;
			})
			.filter((part): part is ChartFilterId => validFilterSet.has(part));
		const unique = [...new Set(picked)];
		return unique.length >= filterIds.length ? [] : unique;
	});

	const isAll = $derived(selectedTabs.length === 0);
	const isOnlyTasks = $derived(selectedTabs.length === 1 && selectedTabs[0] === 'tasks');
	const isOnlyLabs = $derived(selectedTabs.length === 1 && selectedTabs[0] === 'labs');
	const includesPrescriptions = $derived(selectedTabs.includes('prescriptions'));

	const displayModeOptions = [
		{ value: 'timeline', label: 'Timeline', icon: 'view_timeline' },
		{ value: 'calendar', label: 'Calendar', icon: 'calendar_month' }
	] as const;

	function syncUrl(nextTabs: readonly ChartFilterId[], nextMode: 'timeline' | 'calendar' = displayMode) {
		const url = new URL(visibleUrl.href);
		if (nextTabs.length) url.searchParams.set('tab', nextTabs.join(','));
		else url.searchParams.delete('tab');
		if (nextMode === 'calendar') url.searchParams.set('mode', 'calendar');
		else url.searchParams.delete('mode');
		goto(`${url.pathname}${url.search}${url.hash}`, { shallow: true, replace: true, reset: false });
	}

	function toggleTab(id: TabId) {
		if (id === 'timeline') {
			syncUrl([]);
			return;
		}
		const exists = selectedTabs.includes(id);
		const next = exists
			? selectedTabs.filter((item) => item !== id)
			: [...selectedTabs, id];
		syncUrl(next.length >= filterIds.length ? [] : next);
	}

	function labelForTab(id: ChartFilterId) {
		return tabs.find(([tid]) => tid === id)?.[1] ?? id;
	}

	function setDisplayMode(next: 'timeline' | 'calendar') {
		modeOverride = next;
		syncUrl(selectedTabs, next);
	}

	function handleCancelSubmit(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
		if (confirmedCancelForm === event.currentTarget) {
			confirmedCancelForm = null;
			return;
		}
		event.preventDefault();
		pendingCancelForm = event.currentTarget;
		cancelDialogOpen = true;
	}

	function confirmCancelConsult() {
		const target = pendingCancelForm;
		cancelDialogOpen = false;
		if (!target) return;
		confirmedCancelForm = target;
		target.requestSubmit();
	}

	type Chart = Awaited<PageProps['data']['chart']>;

	function needsBanner(loaded: Chart) {
		return loaded.consultations.filter(
			(consult) =>
				consult.status === 'in_session' &&
				consult.doctor_id === data.doctor.id &&
				!data.openConsults.some((open) => open.id === consult.id)
		);
	}

	function chartEventsFor(loaded: Chart) {
		const slices: HistorySlice[] = [];
		if (isAll) {
			slices.push('all');
		} else {
			if (selectedTabs.includes('consults')) slices.push('consultations');
			if (selectedTabs.includes('images')) slices.push('images');
			if (selectedTabs.includes('labs')) slices.push('diagnostics');
			if (selectedTabs.includes('tasks')) slices.push('tasks');
		}

		const links = {
			lab: (id: number) => `/doctor/patients/${data.patient.pid}/labs/${id}`,
			image: (id: number) => `/doctor/patients/${data.patient.pid}/imaging/${id}`,
			visit: (id: number) => `/doctor/patients/${data.patient.pid}/visits/${id}`,
			report: (id: number) => `/doctor/patients/${data.patient.pid}/reports/${id}`,
			procedure: (item: { year: string; name: string }) =>
				`/doctor/patients/${data.patient.pid}/procedures?year=${encodeURIComponent(item.year)}&name=${encodeURIComponent(item.name)}`,
			vaccine: () => `/doctor/patients/${data.patient.pid}?tab=tasks`,
			tasks: () => `/doctor/patients/${data.patient.pid}?tab=tasks`,
			monitoring: (planId: number) => `/doctor/patients/${data.patient.pid}/monitoring?plan=${planId}`,
			prescriptions: (id: number) => `/doctor/patients/${data.patient.pid}/prescriptions/${id}`,
			share: true,
			pid: data.patient.pid
		};
		const events: TimelineEvent[] = slices.length
			? historyEvents(
					{
						encounters: loaded.encounters,
						reports: loaded.reports,
						labs: loaded.labs,
						imaging: loaded.imaging,
						surgeries: data.patient.surgeries,
						vaccinations: loaded.vaccinations,
						tasks: loaded.tasks,
						monitoringPlans: loaded.monitoringPlans,
						monitoringEntries: loaded.monitoringEntries,
						vitals: loaded.vitals,
						prescriptions: loaded.prescriptions
					},
					slices,
					links
				)
			: [];
		if (isAll || selectedTabs.includes('consults')) {
			const covered = new Set(loaded.encounters.map((visit) => visit.consultation_id).filter(Boolean));
			for (const consult of loaded.consultations) {
				if (covered.has(consult.id)) continue;
				if (loaded.encounters.some((visit) => visit.focus === 'Signed consultation' && consult.narrative && visit.findings === consult.narrative)) continue;
				const date = asDate(consult.started_at);
				const note = (consult.narrative ?? '').trim();
				const live = consult.status === 'in_session' && consult.doctor_id === data.doctor.id;
				events.push({
					at: date.getTime(),
					rank: consult.id,
					day: new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(date),
					year: String(date.getFullYear()),
					kind: 'Consultation',
					tone: 'bg-brand',
					title: note.split('\n')[0]?.slice(0, 80) || 'Consultation in progress',
					meta: [[consult.doctor_name, consult.credentials].filter(Boolean).join(', '), consult.status === 'in_session' ? 'In progress' : consult.status].filter(Boolean).join(' · '),
					body: '',
					note: '',
					href: live ? `/doctor/patients/${data.patient.pid}/consult` : `/doctor/patients/${data.patient.pid}/consults/${consult.id}`,
					link: live ? 'Resume consultation' : 'Open consultation',
					image: '',
					share: {
						kind: 'consultation',
						id: consult.id,
						pid: data.patient.pid,
						title: note.split('\n')[0]?.slice(0, 80) || 'Consultation'
					}
				});
			}
		}
		if (includesPrescriptions) {
			events.push(...prescriptionEventsFor(loaded));
		}
		return events.sort(byRecent);
	}

	function calendarEventsFor(loaded: Chart) {
		const all = buildFullCalendarEvents({
			prescriptions: loaded.prescriptions,
			doseLogs: loaded.doseLogs,
			monitoringPlans: loaded.monitoringPlans,
			monitoringEntries: loaded.monitoringEntries,
			selfReports: loaded.reports,
			appointments: loaded.appointments,
			encounters: loaded.encounters,
			consultations: loaded.consultations,
			currentDoctorId: data.doctor.id,
			labs: loaded.labs,
			imaging: loaded.imaging,
			vaccinations: loaded.vaccinations,
			vitals: loaded.vitals,
			tasks: loaded.tasks,
			certificates: loaded.certificates,
			today: data.today,
			links: doctorCalendarLinks(data.patient.pid)
		});
		return filterCalendarEventsBySlice(all, isAll ? 'timeline' : selectedTabs);
	}

	function prescriptionEventsFor(loaded: Chart) {
		return loaded.prescriptions.map((order) => {
			const date = asDate(order.ordered_at);
			return {
				at: date.getTime(),
				day: new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(date),
				year: String(date.getFullYear()),
				kind: 'Prescription',
				tone: order.status === 'completed' ? 'bg-success' : order.status === 'ceased' ? 'bg-muted' : 'bg-brand',
				title: `Order #${order.code}`,
				meta: [order.prescriber, order.specialty, order.status].filter(Boolean).join(' · '),
				body: order.items.length
					? order.items.map((item) => [item.name, item.strength].filter(Boolean).join(' ')).join(' · ')
					: order.photos.length
						? 'Photograph of the written prescription'
						: (order.course_label ?? ''),
				note: [order.facility, order.completes_on ? `Completes ${formatDate(order.completes_on)}` : ''].filter(Boolean).join(' · '),
				href: `/doctor/patients/${data.patient.pid}/prescriptions/${order.id}`,
				link: 'Open prescription',
				image: order.photos[0] ? `/files/prescriptions/${order.photos[0].id}` : ''
			} satisfies TimelineEvent;
		});
	}
</script>

{#await data.chart then loaded}
	{#each needsBanner(loaded) as consult (consult.id)}
		<div class="mx-4 mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-warning-border bg-warning-soft px-4 py-3 text-sm text-warning-fg lg:mx-0">
			<p class="min-w-0 flex-1">Consultation in progress with <span class="font-semibold text-ink">{data.patient.first_name} {data.patient.last_name}</span>.</p>
			<a class="btn-sm" href="/doctor/patients/{data.patient.pid}/consult">Resume</a>
			<form method="POST" action="/doctor/session?/cancel" onsubmit={handleCancelSubmit}>
				<input type="hidden" name="id" value={consult.id} />
				<input type="hidden" name="return" value={page.url.pathname} />
				<button class="btn-sm-danger" type="submit">Cancel</button>
			</form>
		</div>
	{/each}
{:catch}{/await}

<header class="px-4 pt-5 lg:px-0">
	<a class="inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-brand pointer-coarse:min-h-11" href="/doctor">
		<Icon name="arrow_back" class="text-base" />
		Schedule
	</a>
	<div class="mt-3 flex items-center gap-3">
		<div class="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-brand font-bold text-surface">
			{data.patient.first_name[0]}{data.patient.last_name[0]}
		</div>
		<div class="min-w-0">
			<h1 class="display text-2xl font-bold text-ink">{data.patient.first_name} {data.patient.last_name}</h1>
			{#if data.patient.other_names}
				<p class="text-sm text-muted">Other names: {data.patient.other_names}</p>
			{/if}
			{#if data.patient.shredded}
				<p class="text-sm text-muted">This medical record was deleted.</p>
			{/if}
			<p class="text-sm text-muted">{[
				data.patient.pid,
				ageLabel(data.patient.dob),
				data.patient.sex,
				data.patient.blood_type ? `Blood ${data.patient.blood_type}` : ''
			].filter(Boolean).join(' · ')}</p>
			{#if data.patient.dob}
				<p class="mt-0.5 text-xs text-muted">DOB {formatDate(data.patient.dob)}</p>
			{/if}
		</div>
	</div>

	{#if data.patient.allergies.length}
		<div class="mt-3 flex items-start gap-2 rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-sm text-danger-fg" role="status">
			<Icon name="warning" class="mt-0.5 shrink-0 text-[18px]" />
			<p class="min-w-0">
				<span class="font-semibold">Critical allergies:</span>
				{data.patient.allergies.join(', ')}
			</p>
		</div>
	{:else}
		<p class="mt-3 flex items-center gap-1.5 rounded-lg border border-line bg-surface-subtle px-3 py-2 text-xs font-medium text-ink-secondary">
			<Icon name="verified_user" class="shrink-0 text-[16px] text-muted" />
			No known allergies on file
		</p>
	{/if}

	<div class="mt-3">
		<SignupLink link={data.signupLink} name={data.patient.first_name} />
	</div>
	<a class="btn mt-4" href="/doctor/patients/{data.patient.pid}/consult">
		<Icon name="play_arrow" class="text-lg" />
		Start consultation
	</a>
</header>

<div class="mt-4 max-w-3xl space-y-2.5 px-4 lg:px-0">
	<div class="flex flex-wrap items-center justify-between gap-2">
		<p class="text-xs text-muted">
			{#if selectedTabs.length}
				Filtering: <strong class="text-ink">{selectedTabs.map(labelForTab).join(' + ')}</strong>
				<button
					class="ml-2 font-semibold text-brand hover:underline"
					type="button"
					onclick={() => toggleTab('timeline')}
				>
					Reset
				</button>
			{:else}
				Select one or more filter cards to combine sections.
			{/if}
		</p>
		<SegmentedControl
			options={displayModeOptions}
			value={displayMode}
			ariaLabel="Chart display mode"
			onchange={setDisplayMode}
		/>
	</div>
	<div class="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6" role="group" aria-label="Chart sections">
		{#each tabs as [id, label, icon] (id)}
			{@const active = id === 'timeline' ? isAll : selectedTabs.includes(id)}
			<button
				class={[
					'flex h-11 w-full items-center justify-between gap-1.5 rounded-lg border px-2.5 text-left text-xs font-semibold transition-colors motion-reduce:transition-none',
					active
						? 'border-brand bg-brand text-surface shadow-xs'
						: 'border-line bg-surface text-ink-secondary hover:border-brand/60 hover:text-ink'
				]}
				type="button"
				aria-pressed={active}
				onclick={() => toggleTab(id)}
			>
				<span class="flex min-w-0 items-center gap-1.5">
					<Icon name={icon} class="shrink-0 text-[16px]" />
					<span class="truncate">{label}</span>
				</span>
				{#if active}
					<Icon name="check" class="shrink-0 text-[15px]" />
				{/if}
			</button>
		{/each}
	</div>
</div>

<section class="px-3 py-4 sm:px-4 lg:px-0">
	{#if isOnlyLabs}
		<form
			class="card mb-6 max-w-3xl space-y-3"
			method="POST"
			action="?/orderLab"
			use:enhance={() => {
				orderingLab = true;
				return async ({ update }) => {
					orderingLab = false;
					await update();
				};
			}}
		>
			<h2 class="display text-base font-semibold text-ink">Order a laboratory panel</h2>
			{#if form?.message}
				<p class="rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-sm text-danger-fg" role="alert">{form.message}</p>
			{/if}
			<label class="block text-sm font-semibold text-ink" for="lab-panel-name">
				Panel name <span class="text-danger-fg" aria-hidden="true">*</span>
				<input class="field mt-1" id="lab-panel-name" name="name" placeholder="e.g. Complete metabolic panel" required />
			</label>
			<label class="block text-sm font-semibold text-ink" for="lab-panel-facility">
				Facility
				<span class="font-normal text-muted">optional</span>
				<input class="field mt-1" id="lab-panel-facility" name="facility" placeholder="e.g. Quest Diagnostics" />
			</label>
			<button class="btn" type="submit" disabled={orderingLab}>
				{orderingLab ? 'Saving order…' : 'Save order'}
			</button>
		</form>
	{:else if isOnlyTasks && displayMode === 'timeline'}
		<p class="mb-3 max-w-2xl text-sm text-muted">Tests, vaccinations, and monitoring plans ordered during a consultation (plus visible self-started tracking plans). Open tracking data to compare progress across check-ins.</p>
	{/if}
	{#await data.chart}
		<Skeleton count={4} />
	{:then loaded}
		{#if displayMode === 'calendar'}
			<div class="max-w-3xl">
				<CareCalendar events={calendarEventsFor(loaded)} today={data.today} />
			</div>
		{:else if isOnlyTasks}
			{#if loaded.monitoringPlans.length}
				<div class="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-brand-tint bg-brand-wash px-4 py-3">
					<div>
						<p class="text-xs font-semibold text-brand">Patient monitoring</p>
						<p class="text-sm font-semibold text-ink">
							{loaded.monitoringPlans.length} {loaded.monitoringPlans.length === 1 ? 'tracking plan' : 'tracking plans'} · {loaded.monitoringEntries.length} logged {loaded.monitoringEntries.length === 1 ? 'reading' : 'readings'}
						</p>
					</div>
					<a class="btn-sm" href="/doctor/patients/{data.patient.pid}/monitoring">
						<Icon name="stacked_line_chart" class="text-[16px]" />
						View data
					</a>
				</div>
			{/if}
			<div class="mb-6 max-w-3xl space-y-3">
				<div>
					<h2 class="display text-lg font-semibold text-ink">Vaccination card</h2>
					<p class="mt-1 text-sm text-muted">Vaccinations given in clinic, recorded after an order, or added by the patient.</p>
				</div>
				<VaxxList shots={loaded.vaccinations} viewer="doctor" />
			</div>
			<div class="span-2">
				<TaskChecklist
					tasks={loaded.tasks}
					plans={loaded.monitoringPlans}
					entries={loaded.monitoringEntries}
					today={data.today}
					monitorBaseHref="/doctor/patients/{data.patient.pid}/monitoring"
				/>
			</div>
		{:else}
			<Timeline events={chartEventsFor(loaded)} today={data.today} emptyHref={!isAll ? '?tab=timeline' : ''} />
		{/if}
	{:catch}
		<div class="card flex flex-wrap items-center justify-between gap-3 text-sm text-muted" role="alert">
			<p>The chart could not be loaded.</p>
			<button class="btn-sm-line" type="button" onclick={() => void invalidateAll()}>Try again</button>
		</div>
	{/await}
	{#if includesPrescriptions}
		<a class="btn mt-2 max-w-3xl" href="/doctor/patients/{data.patient.pid}/consult/orders">Create prescription order</a>
	{/if}
</section>

<ConfirmDialog
	bind:open={cancelDialogOpen}
	title="Cancel consultation?"
	description="Cancel the consultation with {data.patient.first_name} {data.patient.last_name}? Notes from this session will be discarded."
	confirmLabel="Cancel consultation"
	cancelLabel="Keep session"
	tone="danger"
	onconfirm={confirmCancelConsult}
	oncancel={() => (pendingCancelForm = null)}
/>
