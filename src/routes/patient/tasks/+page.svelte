<script lang="ts">
	import { browser } from '$app/environment';
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import BookingActions from '#lib/components/BookingActions.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Mention from '#lib/components/Mention.svelte';
	import MonitoringPlanBuilder from '#lib/components/MonitoringPlanBuilder.svelte';
	import TaskChecklist from '#lib/components/TaskChecklist.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { dayRelation, formatLongDate, formatTime, liveDay } from '#lib/format';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let builderOverride = $state<boolean | null>(null);
	const activeToday = $derived(browser ? liveDay() : data.today);
	const builderOpen = $derived(
		builderOverride ??
			(Boolean(form && 'monitoringBuilder' in form && form.monitoringBuilder) ||
				page.url.searchParams.get('new') === 'monitoring')
	);
</script>

<header class="flex flex-col gap-3 px-4 pt-5 lg:flex-row lg:items-end lg:justify-between lg:px-0">
	<div>
		<p class="kicker">From your consultations &amp; care routines</p>
		<h1 class="display text-2xl font-bold text-ink">To do</h1>
		<p class="mt-1 max-w-2xl text-sm text-muted">
			Upcoming visits, diagnostic tests, vaccinations, and daily tracking plans live here. Log check-ins by situation and open My tracking to review progress.
		</p>
	</div>
	<div class="flex flex-wrap gap-2">
		{#if !data.preview}
			<button
				class="btn-sm"
				type="button"
				onclick={() => (builderOverride = !builderOpen)}
			>
				<Icon name={builderOpen ? 'close' : 'add_task'} class="text-[16px]" />
				{builderOpen ? 'Close builder' : 'Add tracking plan'}
			</button>
		{/if}
		<a class="btn-sm-line" href="/patient/monitoring">
			<Icon name="stacked_line_chart" class="text-[16px]" />
			View data
		</a>
	</div>
</header>

{#if builderOpen && !data.preview}
	<section class="px-4 pt-4 lg:px-0">
		<MonitoringPlanBuilder
			action="?/createMonitoring"
			today={activeToday}
			role="patient"
			submitLabel="Add tracking plan to my to-do list"
			message={form && 'monitoringBuilder' in form && form.monitoringBuilder && form.message ? form.message : ''}
			oncancel={() => (builderOverride = false)}
			onsaved={() => (builderOverride = false)}
		/>
	</section>
{/if}

<section id="visits" class="px-4 pt-4 lg:px-0">
	<h2 class="display text-lg font-semibold text-ink">Upcoming consultations</h2>
	{#await data.visits}
		<div class="pt-3"><Skeleton count={2} /></div>
	{:then visits}
		{#if form?.message && !('monitoringBuilder' in form)}
			<p class="mt-3 rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-sm text-danger-fg" role="alert">
				{form.message}
			</p>
		{/if}
		<div class="mt-3 grid gap-3 lg:grid-cols-2">
			{#each visits as visit (visit.id)}
				<article class="card">
					<p class="kicker">{dayRelation(visit.starts_at)} · {visit.title}</p>
					<p class="mt-1 font-semibold text-ink">{formatLongDate(visit.starts_at)} · {formatTime(visit.starts_at)}</p>
					<p class="text-sm text-ink-secondary">{visit.duration_min} min · <Mention text={visit.doctor_name} />{#if visit.credentials}, {visit.credentials}{/if}</p>
					{#if visit.location}<p class="text-sm text-muted">{visit.location}</p>{/if}
					{#if visit.reason}<p class="mt-1 text-sm text-ink-secondary">{visit.reason}</p>{/if}
					<BookingActions id={visit.id} status={visit.status} note={visit.response_note} slots={visit.slots} mode="patient" />
				</article>
			{:else}
				<p class="text-sm text-muted">No upcoming consultations.</p>
			{/each}
		</div>
	{:catch}
		<article class="card mt-3 flex flex-wrap items-center justify-between gap-3">
			<p class="text-sm text-muted">Visits could not be loaded.</p>
			<button class="btn-sm-line" type="button" onclick={() => void invalidateAll()}>Try again</button>
		</article>
	{/await}
</section>

{#await Promise.all([data.tasks, data.monitoring])}
	<div class="px-4 py-4 lg:px-0"><Skeleton count={3} /></div>
{:then [tasks, monitoring]}
	{@const done = tasks.filter((task) => (task.order_kind === 'vaccine' || task.order_kind === 'monitoring' ? task.status === 'received' : Boolean(task.stored_name))).length}
	<p class="nums px-4 pt-4 text-sm font-semibold text-ink lg:px-0">{done} of {tasks.length} complete</p>
	<section class="px-4 py-4 lg:px-0">
		<TaskChecklist
			{tasks}
			plans={monitoring.plans}
			entries={monitoring.entries}
			today={activeToday}
			monitorBaseHref="/patient/monitoring"
			upload
			vaccinate={!data.preview}
			canLogMonitoring={!data.preview}
			canToggleMonitoring={!data.preview}
			canEditMonitoring={!data.preview}
			message={form && 'message' in form && !('monitoringBuilder' in form) ? form.message : ''}
		/>
	</section>
{:catch}
	<div class="px-4 py-4 lg:px-0">
		<article class="card flex flex-wrap items-center justify-between gap-3">
			<p class="text-sm text-muted">The checklist could not be loaded.</p>
			<button class="btn-sm-line" type="button" onclick={() => void invalidateAll()}>Try again</button>
		</article>
	</div>
{/await}
