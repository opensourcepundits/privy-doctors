<script lang="ts">
	import { browser } from '$app/environment';
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import Badge from '#lib/components/Badge.svelte';
	import CareCalendar from '#lib/components/CareCalendar.svelte';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import EyesOnly from '#lib/components/EyesOnly.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import MedGraphs from '#lib/components/MedGraphs.svelte';
	import Mention from '#lib/components/Mention.svelte';
	import MonitoringChartStack from '#lib/components/MonitoringChartStack.svelte';
	import MonitoringCheckIn from '#lib/components/MonitoringCheckIn.svelte';
	import MonitoringPlanBuilder from '#lib/components/MonitoringPlanBuilder.svelte';
	import SegmentedControl from '#lib/components/SegmentedControl.svelte';
	import { formatDate, liveDay } from '#lib/format';
	import { describeMonitoringPlan } from '#lib/monitoring';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let builderOverride = $state<boolean | null>(null);
	let editingPlanId = $state<number | null>(null);
	let tabOverride = $state<'tracking' | 'meds' | 'calendar' | null>(null);
	let expandedOverrides = $state<Record<number, boolean>>({});

	let pendingDelete = $state<{ id: number; title: string } | null>(null);
	let deleteOpen = $state(false);
	let deleting = $state(false);
	let deleteForm = $state<HTMLFormElement | null>(null);

	const activeTab = $derived(tabOverride ?? data.initialView);
	const activeToday = $derived(browser ? liveDay() : data.today);
	const builderOpen = $derived(
		builderOverride ?? Boolean(form && 'monitoringBuilder' in form && form.monitoringBuilder)
	);
	const requestedPlanId = $derived.by(() => {
		const raw = Number(page.url.searchParams.get('plan'));
		return Number.isInteger(raw) && raw > 0 ? raw : null;
	});

	const activeCount = $derived(data.plans.filter((plan) => plan.status === 'active').length);
	const pausedCount = $derived(data.plans.filter((plan) => plan.status === 'paused').length);
	const completedCount = $derived(data.plans.filter((plan) => plan.status === 'completed').length);

	const orderedPlans = $derived.by(() => {
		const rank = (status: string) => (status === 'active' ? 0 : status === 'paused' ? 1 : 2);
		return [...data.plans].sort((a, b) => rank(a.status) - rank(b.status));
	});

	const viewOptions = [
		{ value: 'tracking', label: 'Tracking', icon: 'stacked_line_chart' },
		{ value: 'meds', label: 'Med graphs', icon: 'medication' },
		{ value: 'calendar', label: 'Calendar', icon: 'calendar_month' }
	] as const;

	function isPlanExpanded(planId: number) {
		if (planId in expandedOverrides) return expandedOverrides[planId];
		return requestedPlanId === planId;
	}

	function togglePlan(planId: number) {
		const next = !isPlanExpanded(planId);
		expandedOverrides = { ...expandedOverrides, [planId]: next };
		if (!next && editingPlanId === planId) editingPlanId = null;
	}

	function askDelete(plan: { id: number; title: string }) {
		pendingDelete = plan;
		deleteOpen = true;
	}

	function confirmDelete() {
		if (!pendingDelete || !deleteForm) return;
		deleteForm.requestSubmit();
	}
</script>

<header class="flex flex-col gap-3 px-4 pt-5 lg:flex-row lg:items-end lg:justify-between lg:px-0">
	<div>
		<a class="inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-brand hover:underline pointer-coarse:min-h-11" href="/patient/tasks">
			<Icon name="arrow_back" class="text-[18px]" />
			Back to To do
		</a>
		<p class="kicker mt-1">Tracking &amp; progress</p>
		<h1 class="display text-2xl font-bold text-ink">My tracking</h1>
		<p class="mt-0.5 max-w-2xl text-sm text-muted">
			Review treatments, medicines, and monitoring plans over time. Open any tracked item to log a check-in, adjust plan controls, or inspect its graphs.
		</p>
	</div>
	<div class="flex flex-wrap items-center gap-2">
		<SegmentedControl
			mode="group"
			tone="brand"
			size="sm"
			ariaLabel="Tracking display view"
			options={viewOptions}
			value={activeTab}
			onchange={(next) => (tabOverride = next)}
		/>
		{#if !data.preview}
			<button class="btn-sm shrink-0" type="button" onclick={() => (builderOverride = !builderOpen)}>
				<Icon name={builderOpen ? 'close' : 'add_task'} class="text-[16px]" />
				{builderOpen ? 'Close builder' : 'New tracking plan'}
			</button>
		{/if}
	</div>
</header>

<section class="space-y-4 px-4 py-4 pb-8 lg:px-0">
	{#if builderOpen && !data.preview}
		<MonitoringPlanBuilder
			action="?/createMonitoring"
			today={activeToday}
			role="patient"
			submitLabel="Create tracking plan"
			message={form && 'monitoringBuilder' in form && form.monitoringBuilder && form.message ? form.message : ''}
			oncancel={() => (builderOverride = false)}
			onsaved={() => (builderOverride = false)}
		/>
	{/if}

	{#if activeTab === 'meds'}
		<MedGraphs
			series={data.medGraphs.series}
			points={data.medGraphs.points}
			today={activeToday}
		/>
	{:else if activeTab === 'calendar'}
		<CareCalendar
			events={data.calendarEvents}
			today={activeToday}
			showFilters
		/>
	{:else}
		<!-- Plan count summary -->
		<div
			class={[
				'grid gap-2.5',
				completedCount > 0 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'
			]}
			aria-label="Tracking plan counts"
		>
			<div class="card px-3.5 py-3">
				<p class="kicker">Plans</p>
				<p class="display nums mt-1 text-2xl font-bold text-ink">{data.plans.length}</p>
			</div>
			<div class="card px-3.5 py-3">
				<p class="kicker">Active</p>
				<p class="display nums mt-1 text-2xl font-bold text-brand">{activeCount}</p>
			</div>
			<div class="card px-3.5 py-3">
				<p class="kicker">Paused</p>
				<p class="display nums mt-1 text-2xl font-bold text-muted">{pausedCount}</p>
			</div>
			{#if completedCount > 0}
				<div class="card px-3.5 py-3">
					<p class="kicker">Completed</p>
					<p class="display nums mt-1 text-2xl font-bold text-success-fg">{completedCount}</p>
				</div>
			{/if}
		</div>

		{#if orderedPlans.length}
			<div class="space-y-3">
				{#each orderedPlans as plan (plan.id)}
					{@const planEntries = data.entries.filter((entry) => entry.plan_id === plan.id)}
					{@const open = isPlanExpanded(plan.id)}
					<article class="card overflow-hidden p-0">
						<button
							class="flex w-full items-start justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-surface-subtle motion-reduce:transition-none"
							type="button"
							aria-expanded={open}
							onclick={() => togglePlan(plan.id)}
						>
							<div class="min-w-0 flex-1">
								<p class="kicker">{plan.source === 'ordered' ? 'Ordered by clinician' : 'Self-started'}</p>
								<h2 class="mt-0.5 text-base font-semibold text-ink">{plan.title}</h2>
								<p class="mt-0.5 text-xs text-brand">{describeMonitoringPlan(plan.formula, plan.starts_on, plan.ends_on)}</p>
								<p class="mt-1 text-xs text-muted">
									<strong class="nums text-ink">{planEntries.length}</strong> {planEntries.length === 1 ? 'reading' : 'readings'}
									{#if plan.doctor_name} · <Mention text={plan.doctor_name} />{/if}
									· Started {formatDate(plan.starts_on)}
								</p>
							</div>
							<div class="flex shrink-0 items-center gap-2 pt-0.5">
								<Badge
									tone={plan.status === 'completed'
										? 'success'
										: plan.status === 'paused'
											? 'muted'
											: 'brand'}
								>
									{plan.status}
								</Badge>
								<span class="grid h-8 w-8 place-items-center rounded-md text-muted" aria-hidden="true">
									<Icon
										name="expand_more"
										class={['text-[20px] transition-transform duration-150 motion-reduce:transition-none', open && 'rotate-180']}
									/>
								</span>
							</div>
						</button>

						{#if open}
							<div class="space-y-4 border-t border-line px-4 py-4">
								{#if plan.instructions}
									<p class="text-sm text-ink-secondary">{plan.instructions}</p>
								{/if}

								{#if !data.preview}
									<div class="flex flex-wrap items-center gap-2">
										<button
											class="btn-sm-line"
											type="button"
											onclick={() => (editingPlanId = editingPlanId === plan.id ? null : plan.id)}
										>
											<Icon name={editingPlanId === plan.id ? 'close' : 'edit'} class="text-[15px]" />
											{editingPlanId === plan.id ? 'Close edit' : 'Edit plan'}
										</button>
										{#if plan.status === 'active'}
											<form method="POST" action="?/toggleMonitoringStatus" use:enhance>
												<input type="hidden" name="plan_id" value={plan.id} />
												<input type="hidden" name="status" value="paused" />
												<button class="btn-sm-line" type="submit">Pause</button>
											</form>
											<form method="POST" action="?/toggleMonitoringStatus" use:enhance>
												<input type="hidden" name="plan_id" value={plan.id} />
												<input type="hidden" name="status" value="completed" />
												<button class="btn-sm-line" type="submit">Mark complete</button>
											</form>
										{:else}
											<form method="POST" action="?/toggleMonitoringStatus" use:enhance>
												<input type="hidden" name="plan_id" value={plan.id} />
												<input type="hidden" name="status" value="active" />
												<button class="btn-sm-line" type="submit">Resume</button>
											</form>
										{/if}
										{#if plan.source === 'self'}
											<EyesOnly
												kind="monitoring"
												id={plan.id}
												on={Boolean(plan.eyes_only)}
												back={page.url.pathname + page.url.search}
											/>
											<button
												class="btn-icon-danger"
												type="button"
												aria-label="Remove from chart"
												title="Remove from chart"
												onclick={() => askDelete({ id: plan.id, title: plan.title })}
											>
												<Icon name="delete_outline" class="text-[18px]" />
											</button>
										{/if}
									</div>

									{#if editingPlanId === plan.id}
										<div class="pt-1">
											<MonitoringPlanBuilder
												action="?/updateMonitoring"
												today={activeToday}
												role="patient"
												initialPlan={plan}
												submitLabel="Save plan changes"
												oncancel={() => (editingPlanId = null)}
												onsaved={() => (editingPlanId = null)}
											/>
										</div>
									{/if}

									{#if plan.status === 'active'}
										<div class="space-y-2 border-t border-line pt-3">
											<p class="text-xs font-semibold text-muted">
												Quick check-in · Today ({formatDate(activeToday)})
											</p>
											<MonitoringCheckIn
												{plan}
												entries={planEntries}
												today={activeToday}
											/>
										</div>
									{/if}
								{/if}

								<MonitoringChartStack
									plans={[plan]}
									entries={planEntries}
									today={activeToday}
									initialPlanIds={[plan.id]}
									allowDeleteEntry={!data.preview}
									embedded
								/>
							</div>
						{/if}
					</article>
				{/each}
			</div>
		{:else}
			<article class="card space-y-3 text-sm text-muted">
				<p>You don’t have any monitoring plans yet. Start one for blood pressure &amp; heart rate, blood glucose, temperature, pain, weight, rehab exercises, or any custom routine.</p>
				{#if !data.preview}
					<button class="btn" type="button" onclick={() => (builderOverride = true)}>
						<Icon name="add_task" class="text-lg" />
						Start a monitoring plan
					</button>
				{/if}
			</article>
		{/if}
	{/if}
</section>

<form
	bind:this={deleteForm}
	class="hidden"
	method="POST"
	action="?/deletePlan"
	use:enhance={() => {
		deleting = true;
		return async ({ update }) => {
			try {
				await update();
			} finally {
				deleting = false;
				deleteOpen = false;
				pendingDelete = null;
			}
		};
	}}
>
	<input type="hidden" name="plan_id" value={pendingDelete?.id ?? ''} />
</form>

<ConfirmDialog
	bind:open={deleteOpen}
	title={pendingDelete ? `Remove "${pendingDelete.title}"?` : 'Remove monitoring plan?'}
	description={pendingDelete
		? `Remove "${pendingDelete.title}" and all of its logged readings from your chart? This cannot be undone.`
		: ''}
	confirmLabel="Remove from chart"
	tone="danger"
	busy={deleting}
	onconfirm={confirmDelete}
	oncancel={() => {
		pendingDelete = null;
	}}
/>
