<script lang="ts">
	import { browser } from '$app/environment';
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import CareCalendar from '#lib/components/CareCalendar.svelte';
	import EyesOnly from '#lib/components/EyesOnly.svelte';
	import MedGraphs from '#lib/components/MedGraphs.svelte';
	import Mention from '#lib/components/Mention.svelte';
	import MonitoringChartStack from '#lib/components/MonitoringChartStack.svelte';
	import MonitoringCheckIn from '#lib/components/MonitoringCheckIn.svelte';
	import MonitoringPlanBuilder from '#lib/components/MonitoringPlanBuilder.svelte';
	import { formatDate, liveDay } from '#lib/format';
	import { describeMonitoringPlan } from '#lib/monitoring';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let builderOverride = $state<boolean | null>(null);
	let pickedCheckInPlanId = $state<number | null>(null);
	let editingPlanId = $state<number | null>(null);
	let tabOverride = $state<'tracking' | 'meds' | 'calendar' | null>(null);

	const activeTab = $derived(tabOverride ?? data.initialView);
	const activeToday = $derived(browser ? liveDay() : data.today);
	const builderOpen = $derived(
		builderOverride ?? Boolean(form && 'monitoringBuilder' in form && form.monitoringBuilder)
	);
	const activePlans = $derived(data.plans.filter((plan) => plan.status === 'active'));
	const selectedCheckInPlan = $derived(
		activePlans.find((plan) => plan.id === (pickedCheckInPlanId ?? data.initialPlanIds[0])) ?? activePlans[0] ?? null
	);
</script>

<header class="flex flex-col gap-3 px-4 pt-5 lg:flex-row lg:items-end lg:justify-between lg:px-0">
	<div>
		<a class="inline-flex items-center gap-1 text-sm font-semibold text-brand" href="/patient/tasks">
			<span class="material-symbols-outlined text-base">arrow_back</span> Back to To do
		</a>
		<p class="kicker mt-2">Tracking &amp; progress</p>
		<h1 class="display text-2xl font-bold">My tracking</h1>
		<p class="mt-0.5 max-w-2xl text-sm text-muted">
			Review treatments, medicines, and monitoring plans over time. Compare metrics or multiple plans on one timeline, or by time of day.
		</p>
	</div>
	<div class="flex flex-wrap items-center gap-2">
		<button
			class={activeTab === 'meds' ? 'btn-sm' : 'btn-sm-line'}
			type="button"
			aria-pressed={activeTab === 'meds'}
			onclick={() => (tabOverride = activeTab === 'meds' ? 'tracking' : 'meds')}
		>
			<span class="material-symbols-outlined text-[16px]">medication</span>
			Med graphs
		</button>
		<button
			class={activeTab === 'calendar' ? 'btn-sm' : 'btn-sm-line'}
			type="button"
			aria-pressed={activeTab === 'calendar'}
			onclick={() => (tabOverride = activeTab === 'calendar' ? 'tracking' : 'calendar')}
		>
			<span class="material-symbols-outlined text-[16px]">calendar_month</span>
			Calendar
		</button>
		{#if !data.preview}
			<button class="btn-sm shrink-0" type="button" onclick={() => (builderOverride = !builderOpen)}>
				<span class="material-symbols-outlined text-[16px]">{builderOpen ? 'close' : 'add_task'}</span>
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
			title="Care calendar"
			subtitle="All medicines, treatments, tracking plans, visits, labs, scans, vaccinations, and certificates."
		/>
	{:else}

	{#if !data.preview && selectedCheckInPlan}
		<article class="card space-y-3">
			<div class="flex flex-wrap items-center justify-between gap-2">
				<div>
					<p class="text-xs font-semibold text-[#64748B]">Quick check-in · Today ({formatDate(activeToday)})</p>
					<h2 class="display text-base font-semibold text-ink">{selectedCheckInPlan.title}</h2>
				</div>
				{#if activePlans.length > 1}
					<div class="flex flex-wrap gap-1">
						{#each activePlans as plan (plan.id)}
							<button
								class="rounded-md border px-2.5 py-1 text-xs font-semibold {selectedCheckInPlan.id === plan.id
									? 'border-brand bg-brand text-white'
									: 'border-line bg-white text-muted'}"
								type="button"
								onclick={() => (pickedCheckInPlanId = plan.id)}
							>
								{plan.title}
							</button>
						{/each}
					</div>
				{/if}
			</div>
			<MonitoringCheckIn
				plan={selectedCheckInPlan}
				entries={data.entries.filter((entry) => entry.plan_id === selectedCheckInPlan.id)}
				today={activeToday}
			/>
		</article>
	{/if}

	{#if data.plans.length}
		<MonitoringChartStack
			plans={data.plans}
			entries={data.entries}
			today={activeToday}
			initialPlanIds={data.initialPlanIds}
			allowDeleteEntry={!data.preview}
		/>

		<div class="space-y-2 pt-2">
			<h2 class="display text-base font-semibold text-ink">Your monitoring plans</h2>
			<div class="grid gap-3 sm:grid-cols-2">
				{#each data.plans as plan (plan.id)}
					{@const count = data.entries.filter((entry) => entry.plan_id === plan.id).length}
					<article class="card space-y-2">
						<div class="flex items-start justify-between gap-2">
							<div class="min-w-0">
								<p class="text-xs font-semibold text-[#64748B]">{plan.source === 'ordered' ? 'Ordered by clinician' : 'Self-started'}</p>
								<h3 class="mt-0.5 font-semibold text-ink">{plan.title}</h3>
							</div>
							<div class="flex shrink-0 items-center gap-1.5">
								{#if !data.preview && plan.source === 'self'}
									<EyesOnly
										kind="monitoring"
										id={plan.id}
										on={Boolean(plan.eyes_only)}
										back={page.url.pathname + page.url.search}
									/>
								{/if}
								<span
									class="rounded-full border px-2 py-0.5 text-[11px] font-semibold {plan.status === 'completed'
										? 'border-emerald-200 bg-emerald-50 text-emerald-800'
										: plan.status === 'paused'
											? 'border-slate-200 bg-slate-100 text-slate-700'
											: 'border-brand-tint bg-brand-soft text-brand'}"
								>
									{plan.status}
								</span>
							</div>
						</div>
						<p class="text-xs text-brand">{describeMonitoringPlan(plan.formula, plan.starts_on, plan.ends_on)}</p>
						{#if plan.instructions}
							<p class="text-xs text-muted">{plan.instructions}</p>
						{/if}
						<p class="text-xs text-muted">
							<strong class="nums text-ink">{count}</strong> {count === 1 ? 'reading' : 'readings'}
							{#if plan.doctor_name} · <Mention text={plan.doctor_name} />{/if}
							· Started {formatDate(plan.starts_on)}
						</p>
						{#if !data.preview}
							<div class="flex flex-wrap gap-1.5 pt-1">
								<button
									class="btn-sm-line"
									type="button"
									onclick={() => (editingPlanId = editingPlanId === plan.id ? null : plan.id)}
								>
									<span class="material-symbols-outlined text-[15px]">{editingPlanId === plan.id ? 'close' : 'edit'}</span>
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
									<form
										method="POST"
										action="?/deletePlan"
										onsubmit={(event) => {
											if (!confirm(`Remove "${plan.title}" and all its logged readings from your chart?`)) event.preventDefault();
										}}
									>
										<input type="hidden" name="plan_id" value={plan.id} />
										<button class="btn-sm-danger" type="submit">
											<span class="material-symbols-outlined text-[15px]">delete_outline</span>
											Remove from chart
										</button>
									</form>
								{/if}
							</div>
							{#if editingPlanId === plan.id}
								<div class="pt-2">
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
						{/if}
					</article>
				{/each}
			</div>
		</div>
	{:else}
		<article class="card space-y-3 text-sm text-muted">
			<p>You don’t have any monitoring plans yet. Start one for blood pressure &amp; heart rate, blood glucose, temperature, pain, weight, rehab exercises, or any custom routine.</p>
			{#if !data.preview}
				<button class="btn" type="button" onclick={() => (builderOverride = true)}>
					<span class="material-symbols-outlined text-lg">add_task</span>
					Start a monitoring plan
				</button>
			{/if}
		</article>
	{/if}
	{/if}
</section>
