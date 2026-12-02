<script lang="ts">
	import Mention from '#lib/components/Mention.svelte';
	import MonitoringChartStack from '#lib/components/MonitoringChartStack.svelte';
	import MonitoringPlanBuilder from '#lib/components/MonitoringPlanBuilder.svelte';
	import { formatDate } from '#lib/format';
	import { describeMonitoringPlan } from '#lib/monitoring';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let editingPlanId = $state<number | null>(null);
</script>

<header class="px-4 pt-5 lg:px-0">
	<a class="inline-flex items-center gap-1 text-sm font-semibold text-brand" href="/doctor/patients/{data.patient.pid}?tab=tasks">
		<span class="material-symbols-outlined text-base">arrow_back</span> Back to tasks
	</a>
	<div class="mt-2 flex flex-wrap items-end justify-between gap-3">
		<div>
			<p class="kicker">Clinical monitoring · {data.patient.pid}</p>
			<h1 class="display text-2xl font-bold">{data.patient.first_name} {data.patient.last_name}</h1>
			<p class="mt-0.5 text-sm text-muted">
				Synchronized stackable graphs across ordered and shared self-tracking plans.
			</p>
		</div>
		<a class="btn-sm" href="/doctor/patients/{data.patient.pid}/consult/orders">
			<span class="material-symbols-outlined text-[16px]">add_task</span>
			Order in consultation
		</a>
	</div>
</header>

<section class="space-y-4 px-4 py-4 pb-8 lg:px-0">
	{#if data.plans.length}
		<div class="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
			{#each data.plans as plan (plan.id)}
				{@const count = data.entries.filter((entry) => entry.plan_id === plan.id).length}
				<article class="card space-y-2 {editingPlanId === plan.id ? 'sm:col-span-2 lg:col-span-3' : ''}">
					<div class="flex items-start justify-between gap-2">
						<p class="text-xs font-semibold text-[#64748B]">{plan.source === 'ordered' ? 'Ordered plan' : 'Patient self-tracking'}</p>
						<div class="flex items-center gap-1.5">
							<button
								class="btn-sm-line"
								type="button"
								onclick={() => (editingPlanId = editingPlanId === plan.id ? null : plan.id)}
							>
								<span class="material-symbols-outlined text-[14px]">{editingPlanId === plan.id ? 'close' : 'edit'}</span>
								{editingPlanId === plan.id ? 'Close' : 'Edit'}
							</button>
							<span
								class="rounded-full border px-2 py-0.5 text-[10px] font-semibold {plan.status === 'completed'
									? 'border-emerald-200 bg-emerald-50 text-emerald-800'
									: plan.status === 'paused'
										? 'border-slate-200 bg-slate-100 text-slate-700'
										: 'border-brand-tint bg-brand-soft text-brand'}"
							>
								{plan.status}
							</span>
						</div>
					</div>
					<div>
						<h2 class="text-sm font-semibold text-ink">{plan.title}</h2>
						<p class="mt-0.5 text-xs text-brand">{describeMonitoringPlan(plan.formula, plan.starts_on, plan.ends_on)}</p>
						{#if plan.instructions}
							<p class="mt-1 text-xs text-muted">{plan.instructions}</p>
						{/if}
						<p class="mt-2 text-xs text-muted">
							<strong class="nums text-ink">{count}</strong> {count === 1 ? 'reading' : 'readings'}
							{#if plan.doctor_name} · <Mention text={plan.doctor_name} />{/if}
							· Started {formatDate(plan.starts_on)}
						</p>
					</div>
					{#if editingPlanId === plan.id}
						<div class="pt-1">
							<MonitoringPlanBuilder
								action="?/updateMonitoring"
								today={data.today}
								role="doctor"
								initialPlan={plan}
								submitLabel="Save plan changes"
								oncancel={() => (editingPlanId = null)}
								onsaved={() => (editingPlanId = null)}
							/>
						</div>
					{/if}
				</article>
			{/each}
		</div>

		<MonitoringChartStack
			plans={data.plans}
			entries={data.entries}
			today={data.today}
			initialPlanIds={data.initialPlanIds}
		/>
	{:else}
		<article class="card space-y-2 text-sm text-muted">
			<p>No monitoring plans are on file for this patient yet.</p>
			<a class="btn-sm" href="/doctor/patients/{data.patient.pid}/consult/orders">Order a monitoring plan during consultation</a>
		</article>
	{/if}
</section>
