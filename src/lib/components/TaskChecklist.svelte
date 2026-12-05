<script lang="ts">
	import { browser } from '$app/environment';
	import { enhance, type SubmitFunction } from '$app/forms';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Mention from '#lib/components/Mention.svelte';
	import MonitoringChartStack from '#lib/components/MonitoringChartStack.svelte';
	import MonitoringCheckIn from '#lib/components/MonitoringCheckIn.svelte';
	import MonitoringPlanBuilder from '#lib/components/MonitoringPlanBuilder.svelte';
	import DatePicker from '#lib/components/ui/DatePicker.svelte';
	import { formatDate, liveDay } from '#lib/format';
	import {
		describeMonitoringPlan,
		formatEntrySummary,
		isMedicinePlan,
		type MonitoringEntryRecord,
		type MonitoringPlanRecord
	} from '#lib/monitoring';
	import { priorityClass, priorityOf } from '#lib/priority';

	type Task = {
		id: number;
		consultation_id: number | null;
		consultation_code: string | null;
		consultation_uid?: string | null;
		uid?: string | null;
		order_uid?: string | null;
		order_kind?: string | null;
		vaccination_id?: number | null;
		has_proof?: boolean | null;
		monitoring_plan_id?: number | null;
		monitoring_status?: string | null;
		monitoring_source?: string | null;
		doctor_name: string | null;
		started_at: Date | string | null;
		title: string;
		detail: string | null;
		note: string | null;
		status: string;
		stored_name: string | null;
		file_name: string | null;
	};

	let {
		tasks,
		plans = [],
		entries = [],
		today = '',
		monitorBaseHref = '',
		upload = false,
		vaccinate = false,
		canLogMonitoring = false,
		canToggleMonitoring = false,
		canEditMonitoring = false,
		message = ''
	}: {
		tasks: Task[];
		plans?: MonitoringPlanRecord[];
		entries?: MonitoringEntryRecord[];
		today?: string;
		monitorBaseHref?: string;
		upload?: boolean;
		vaccinate?: boolean;
		canLogMonitoring?: boolean;
		canToggleMonitoring?: boolean;
		canEditMonitoring?: boolean;
		message?: string;
	} = $props();

	let chosen = $state<Record<number, string>>({});
	let sending = $state<number | null>(null);
	let expandedCharts = $state<Record<number, boolean>>({});
	let editingPlanId = $state<number | null>(null);
	let deleteDialogOpen = $state(false);
	let deletingPlan = $state(false);
	let pendingDeletePlan = $state<{ id: number; title: string } | null>(null);
	let deletePlanForm = $state<HTMLFormElement | null>(null);

	function askDeletePlan(plan: { id: number; title: string }) {
		pendingDeletePlan = plan;
		deleteDialogOpen = true;
	}

	function confirmDeletePlan() {
		if (!pendingDeletePlan) return;
		deletePlanForm?.requestSubmit();
	}

	const activeToday = $derived(browser ? liveDay() : today || liveDay());

	function remember(id: number, input: HTMLInputElement) {
		chosen[id] = input.files?.[0]?.name ?? '';
	}

	function uploaded(id: number): SubmitFunction {
		return () => {
			sending = id;
			return async ({ result, update }) => {
				sending = null;
				if (result.type === 'success') delete chosen[id];
				await update();
			};
		};
	}

	function toggleChart(planId: number) {
		expandedCharts = { ...expandedCharts, [planId]: !expandedCharts[planId] };
	}

	function planFor(task: Task) {
		if (!task.monitoring_plan_id) return null;
		return plans.find((plan) => plan.id === task.monitoring_plan_id) ?? null;
	}

	function entriesFor(planId: number) {
		return entries.filter((entry) => entry.plan_id === planId);
	}

	const groups = $derived.by(() => {
		const rows: {
			key: string;
			consultation_id: number | null;
			code: string | null;
			uid: string | null;
			doctor_name: string | null;
			started_at: Date | string | null;
			tasks: Task[];
		}[] = [];
		for (const task of tasks) {
			const key = task.consultation_id != null ? `c-${task.consultation_id}` : 'self';
			const existing = rows.find((item) => item.key === key);
			if (existing) existing.tasks.push(task);
			else {
				rows.push({
					key,
					consultation_id: task.consultation_id,
					code: task.consultation_code,
					uid: task.consultation_uid ?? null,
					doctor_name: task.doctor_name,
					started_at: task.started_at,
					tasks: [task]
				});
			}
		}
		return rows;
	});
</script>

{#if message}
	<p class="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{message}</p>
{/if}

{#if groups.length}
	<div class="space-y-3">
		{#each groups as group (group.key)}
			<article class="card">
				{#if group.consultation_id != null}
					<p class="kicker">Consultation {group.uid ?? group.code}</p>
					<p class="mt-1 text-sm text-[#64748B]">
						{#if group.doctor_name}<Mention text={group.doctor_name} />{/if}
						{#if group.doctor_name && group.started_at} · {/if}
						{#if group.started_at}{formatDate(group.started_at)}{/if}
					</p>
				{:else}
					<p class="kicker">Self-started tracking</p>
					<p class="mt-1 text-sm text-[#64748B]">Personal monitoring plans on your to-do list</p>
				{/if}

				<ul class="mt-3 space-y-4">
					{#each group.tasks as task (task.id)}
						{@const vaccine = task.order_kind === 'vaccine'}
						{@const monitoring = task.order_kind === 'monitoring'}
						{@const plan = monitoring ? planFor(task) : null}
						{@const isMedicine = Boolean(plan && isMedicinePlan(plan.formula))}
						{@const planEntries = plan ? entriesFor(plan.id) : []}
						{@const done = vaccine
							? task.status === 'received'
							: monitoring
								? task.status === 'received' || plan?.status === 'completed'
								: Boolean(task.stored_name)}
						<li class="flex gap-3">
							<span
								class="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border {done
									? 'border-emerald-600 bg-emerald-600 text-white'
									: monitoring
										? 'border-brand bg-brand-soft text-brand'
										: 'border-[#CBD5E1]'}"
								aria-hidden="true"
							>
								{#if done}
									<span class="material-symbols-outlined text-[14px]">check</span>
								{:else if isMedicine}
									<span class="material-symbols-outlined text-[13px]">medication</span>
								{:else if monitoring}
									<span class="material-symbols-outlined text-[13px]">monitoring</span>
								{/if}
							</span>
							<div class="min-w-0 flex-1">
								<div class="flex flex-wrap items-center gap-2">
									<p class="font-semibold">{task.title}</p>
									{#if monitoring}
										<span
											class="rounded-full border px-2 py-0.5 text-[11px] font-semibold {done
												? 'border-emerald-200 bg-emerald-50 text-emerald-800'
												: plan?.status === 'paused'
													? 'border-slate-200 bg-slate-100 text-slate-700'
													: 'border-brand-tint bg-brand-soft text-brand'}"
										>
											{done ? 'Completed' : plan?.status === 'paused' ? 'Paused' : 'Active tracking'}
										</span>
									{/if}
								</div>
								{#if task.uid || task.order_uid}
									<p class="text-xs text-[#64748B]">{task.uid ? `Task ${task.uid}` : ''}{task.uid && task.order_uid ? ' · ' : ''}{task.order_uid ? `Order ${task.order_uid}` : ''}</p>
								{/if}
								{#if monitoring && plan}
									<p class="mt-0.5 text-sm text-brand">{describeMonitoringPlan(plan.formula, plan.starts_on, plan.ends_on)}</p>
								{:else if priorityOf(task.detail)}
									<span class="mt-1 inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold {priorityClass(task.detail)}">{priorityOf(task.detail)}</span>
								{:else if task.detail}
									<p class="text-sm text-brand">{task.detail}</p>
								{/if}
								{#if task.note}<p class="text-sm text-[#64748B]">{task.note}</p>{/if}

								{#if monitoring && plan}
									{@const latest = planEntries.at(-1)}
									<div class="mt-2.5 space-y-2.5">
										<p class="text-xs text-muted">
											<strong class="nums text-ink">{planEntries.length}</strong>
											{isMedicine
												? planEntries.length === 1 ? 'dose' : 'doses'
												: planEntries.length === 1 ? 'reading' : 'readings'} logged
											{#if latest}
												· Latest <strong class="nums text-ink">{formatEntrySummary(plan.formula, latest.readings)}</strong>
												({formatDate(latest.recorded_at)})
											{/if}
										</p>

										{#if canLogMonitoring && !done && plan.status !== 'paused'}
											<MonitoringCheckIn {plan} entries={planEntries} today={activeToday} compact />
										{/if}

										<div class="flex flex-wrap items-center gap-2">
											{#if monitorBaseHref}
												<a class="btn-sm" href="{monitorBaseHref}?plan={plan.id}">
													<span class="material-symbols-outlined text-[16px]">stacked_line_chart</span>
													View data
												</a>
											{/if}
											<button
												class="btn-sm-line"
												type="button"
												onclick={() => toggleChart(plan.id)}
											>
												<span class="material-symbols-outlined text-[16px]">
													{expandedCharts[plan.id] ? 'expand_less' : 'show_chart'}
												</span>
												{expandedCharts[plan.id] ? 'Hide preview' : 'Preview graphs'}
											</button>
											{#if canEditMonitoring}
												<button
													class="btn-sm-line"
													type="button"
													onclick={() => (editingPlanId = editingPlanId === plan.id ? null : plan.id)}
												>
													<Icon name={editingPlanId === plan.id ? 'close' : 'edit'} class="text-[16px]" />
													{editingPlanId === plan.id ? 'Close edit' : 'Edit plan'}
												</button>
											{/if}
											{#if canToggleMonitoring}
												<form method="POST" action="?/toggleMonitoringStatus" use:enhance>
													<input type="hidden" name="plan_id" value={plan.id} />
													<input type="hidden" name="status" value={done ? 'active' : 'completed'} />
													<button class="btn-sm-line" type="submit">
														{done ? 'Reopen plan' : 'Mark complete'}
													</button>
												</form>
											{/if}
											{#if canEditMonitoring && plan.source === 'self'}
												<button
													class="btn-icon-danger"
													type="button"
													aria-label="Remove from chart"
													title="Remove from chart"
													onclick={() => askDeletePlan({ id: plan.id, title: plan.title })}
												>
													<Icon name="delete_outline" class="text-[18px]" />
												</button>
											{/if}
										</div>

										{#if editingPlanId === plan.id && canEditMonitoring}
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

										{#if expandedCharts[plan.id]}
											<div class="pt-1">
												<MonitoringChartStack
													plans={[plan]}
													entries={planEntries}
													today={activeToday}
													initialPlanIds={[plan.id]}
													compact
												/>
											</div>
										{/if}
									</div>
								{:else if monitoring}
									<p class="mt-1 text-sm text-muted">Monitoring plan details unavailable.</p>
								{:else if vaccine && done}
									<p class="mt-1 text-sm text-success-fg">Recorded on the vaccination card</p>
									{#if task.has_proof && task.vaccination_id}
										<a class="mt-2 block overflow-hidden rounded-lg border border-line" href="/files/vaccinations/{task.vaccination_id}" target="_blank" rel="noreferrer">
											<img class="max-h-64 w-full bg-surface object-contain" src="/files/vaccinations/{task.vaccination_id}" alt="Proof for {task.title}" loading="lazy" decoding="async" />
										</a>
									{:else}
										<p class="mt-1 text-sm text-muted">No photo was attached.</p>
									{/if}
									{#if vaccinate}
										<a class="btn mt-3" href="/patient/vaccinations">View on your vaccination card</a>
									{/if}
								{:else if vaccine && vaccinate}
									<form class="mt-2 space-y-2" method="POST" action="?/vaccination" enctype="multipart/form-data">
										<input type="hidden" name="task" value={task.id} />
										<div class="block">
											<label class="block text-sm font-semibold text-ink" for="given-{task.id}">Date given</label>
											<DatePicker class="mt-1" id="given-{task.id}" name="given_on" required max={liveDay()} />
										</div>
										<p class="text-sm font-semibold text-ink">
											Photo of the record
											<span class="font-normal text-muted">optional</span>
										</p>
										<label class="btn focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2" for="proof-{task.id}">
											Choose file
											<input
												class="sr-only"
												id="proof-{task.id}"
												name="proof"
												type="file"
												accept="image/jpeg,image/png,image/gif,image/webp"
												onchange={(event) => remember(task.id, event.currentTarget)}
											/>
										</label>
										{#if chosen[task.id]}<p class="text-xs text-muted">{chosen[task.id]}</p>{/if}
										<button class="btn" type="submit">Record on my vaccination card</button>
									</form>
								{:else if vaccine}
									<p class="mt-1 text-sm text-muted">Waiting for the patient to record this vaccination.</p>
								{:else if task.stored_name}
									<p class="mt-1 text-sm text-success-fg">Result received{task.file_name ? ` · ${task.file_name}` : ''}</p>
									<iframe class="mt-2 h-72 w-full rounded-lg border border-line bg-surface" title="{task.title} result" src="/files/tasks/{task.id}" loading="lazy"></iframe>
									<div class="action-row mt-3">
										<a class="btn" href="/files/tasks/{task.id}" target="_blank" rel="noreferrer">Open PDF</a>
										<a class="btn-line" href="/files/tasks/{task.id}?download">Download PDF</a>
									</div>
									{#if upload}
										<form class="mt-3 space-y-2" method="POST" action="?/upload" enctype="multipart/form-data" use:enhance={uploaded(task.id)}>
											<input type="hidden" name="task" value={task.id} />
											<label class="btn-line focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2" for="replace-{task.id}">
												Replace the PDF
												<input class="sr-only" id="replace-{task.id}" name="result" type="file" accept="application/pdf,.pdf" required onchange={(event) => remember(task.id, event.currentTarget)} />
											</label>
											{#if chosen[task.id]}
												<p class="text-xs text-muted">{chosen[task.id]}</p>
												<button class="btn" type="submit" disabled={sending === task.id}>{sending === task.id ? 'Uploading…' : 'Upload replacement'}</button>
											{/if}
										</form>
									{/if}
								{:else if upload}
									<form class="mt-2 space-y-2" method="POST" action="?/upload" enctype="multipart/form-data" use:enhance={uploaded(task.id)}>
										<input type="hidden" name="task" value={task.id} />
										<label class="btn focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2" for="result-{task.id}">
											{chosen[task.id] ? 'Choose a different PDF' : 'Upload the result PDF'}
											<input class="sr-only" id="result-{task.id}" name="result" type="file" accept="application/pdf,.pdf" required onchange={(event) => remember(task.id, event.currentTarget)} />
										</label>
										{#if chosen[task.id]}
											<p class="text-xs text-muted">{chosen[task.id]}</p>
											<button class="btn" type="submit" disabled={sending === task.id}>{sending === task.id ? 'Saving…' : 'Mark done and save PDF'}</button>
										{/if}
									</form>
								{:else}
									<p class="mt-1 text-sm text-muted">Waiting for the patient to upload the PDF.</p>
								{/if}
							</div>
						</li>
					{/each}
				</ul>
			</article>
		{/each}
	</div>
{:else}
	<p class="card text-sm text-muted">No tests, vaccinations, or monitoring plans are on this checklist yet.</p>
{/if}

<form
	bind:this={deletePlanForm}
	class="hidden"
	method="POST"
	action="?/deletePlan"
	use:enhance={() => {
		deletingPlan = true;
		return async ({ update }) => {
			try {
				await update();
			} finally {
				deletingPlan = false;
				deleteDialogOpen = false;
				pendingDeletePlan = null;
			}
		};
	}}
>
	<input type="hidden" name="plan_id" value={pendingDeletePlan?.id ?? ''} />
</form>

<ConfirmDialog
	bind:open={deleteDialogOpen}
	title="Remove monitoring plan?"
	description={pendingDeletePlan ? `Remove "${pendingDeletePlan.title}" and all its logged readings from your chart?` : 'Remove this monitoring plan from your chart?'}
	confirmLabel="Remove from chart"
	cancelLabel="Keep plan"
	tone="danger"
	busy={deletingPlan}
	onconfirm={confirmDeletePlan}
	oncancel={() => (pendingDeletePlan = null)}
/>
