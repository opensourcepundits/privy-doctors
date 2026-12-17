<script lang="ts">
	import { browser } from '$app/environment';
	import { invalidateAll } from '$app/navigation';
	import Badge from '#lib/components/Badge.svelte';
	import BookingActions from '#lib/components/BookingActions.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Mention from '#lib/components/Mention.svelte';
	import TaskChecklist from '#lib/components/TaskChecklist.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { appointmentStatus, dayRelation, formatLongDate, formatTime, liveDay } from '#lib/format';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const activeToday = $derived(browser ? liveDay() : data.today);
	const canLogMonitoring = $derived(
		data.circle ? data.circle.view_chart && data.circle.add_records : !data.preview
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
		{#if !data.readOnly}
			<a class="btn-sm" href="/patient/tasks/new">
				<Icon name="add_task" class="text-[16px]" />
				Start tracking task
			</a>
		{/if}
		<a class="btn-sm-line" href="/patient/monitoring">
			<Icon name="stacked_line_chart" class="text-[16px]" />
			View data
		</a>
	</div>
</header>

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
				{@const marker = appointmentStatus(visit.status)}
				<article class={['card', visit.status === 'cancelled' && 'bg-surface-subtle/60']}>
					<div class="flex items-start justify-between gap-2">
						<p class="kicker">{dayRelation(visit.starts_at)} · {visit.title}</p>
						<Badge tone={marker.tone}>{marker.label}</Badge>
					</div>
					<p class="mt-1 font-semibold text-ink">{formatLongDate(visit.starts_at)} · {formatTime(visit.starts_at)}</p>
					<p class="text-sm text-ink-secondary">{visit.duration_min} min · <Mention text={visit.doctor_name} />{#if visit.credentials}, {visit.credentials}{/if}</p>
					{#if visit.location}<p class="text-sm text-muted">{visit.location}</p>{/if}
					{#if visit.location_pin_url && visit.location !== 'At home'}
						<a
							class="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
							href={visit.location_pin_url}
							target="_blank"
							rel="noopener noreferrer"
						>
							<Icon name="location_on" class="text-[15px]" />
							Open practice in Google Maps
						</a>
					{/if}
					{#if visit.reason}<p class="mt-1 text-sm text-ink-secondary">{visit.reason}</p>{/if}
					{#if !data.circle}
						<BookingActions id={visit.id} status={visit.status} note={visit.response_note} slots={visit.slots} mode="patient" />
					{:else if visit.response_note}
						<p class="mt-2 text-sm text-muted">{visit.response_note}</p>
					{/if}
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
			upload={!data.circle}
			vaccinate={!data.readOnly}
			{canLogMonitoring}
			canToggleMonitoring={!data.readOnly}
			canEditMonitoring={!data.readOnly}
			canShareMonitoring={!data.readOnly}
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
