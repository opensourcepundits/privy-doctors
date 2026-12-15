<script lang="ts">
	import { browser } from '$app/environment';
	import { enhance, type SubmitFunction } from '$app/forms';
	import { DropdownMenu as BitsDropdownMenu } from 'bits-ui';
	import Badge from '#lib/components/Badge.svelte';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Mention from '#lib/components/Mention.svelte';
	import MonitoringChartStack from '#lib/components/MonitoringChartStack.svelte';
	import MonitoringCheckIn from '#lib/components/MonitoringCheckIn.svelte';
	import MonitoringPlanBuilder from '#lib/components/MonitoringPlanBuilder.svelte';
	import ShareEventButton from '#lib/components/ShareEventButton.svelte';
	import DatePicker from '#lib/components/ui/DatePicker.svelte';
	import DropdownMenu from '#lib/components/ui/DropdownMenu.svelte';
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
		canShareMonitoring = false,
		sharePid = '',
		fileBase = '/files',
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
		canShareMonitoring?: boolean;
		sharePid?: string;
		fileBase?: string;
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
	let toggleStatusForm = $state<HTMLFormElement | null>(null);
	let togglePlanIdInput = $state<HTMLInputElement | null>(null);
	let toggleStatusInput = $state<HTMLInputElement | null>(null);
	let togglingPlanId = $state<number | null>(null);

	function askDeletePlan(plan: { id: number; title: string }) {
		pendingDeletePlan = plan;
		deleteDialogOpen = true;
	}

	function confirmDeletePlan() {
		if (!pendingDeletePlan) return;
		deletePlanForm?.requestSubmit();
	}

	function submitToggleStatus(planId: number, status: 'active' | 'completed') {
		if (!toggleStatusForm || !togglePlanIdInput || !toggleStatusInput || togglingPlanId !== null) return;
		togglingPlanId = planId;
		togglePlanIdInput.value = String(planId);
		toggleStatusInput.value = status;
		toggleStatusForm.requestSubmit();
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
					<p class="mt-1 text-sm text-muted">
						{#if group.doctor_name}<Mention text={group.doctor_name} />{/if}
						{#if group.doctor_name && group.started_at} · {/if}
						{#if group.started_at}{formatDate(group.started_at)}{/if}
					</p>
				{:else}
					<p class="kicker">Self-started tracking</p>
					<p class="mt-1 text-sm text-muted">Personal monitoring plans on your to-do list</p>
				{/if}

				<ul class="mt-3 divide-y divide-line">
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
						{#if monitoring && plan}
							{@const latest = planEntries.at(-1)}
							{@const planSummary = describeMonitoringPlan(plan.formula, plan.starts_on, plan.ends_on)}
							{@const showNote = Boolean(task.note && !planSummary.toLowerCase().includes(task.note.trim().toLowerCase()))}
							{@const canManagePlan = canEditMonitoring || canToggleMonitoring}
							{@const canLogNow = canLogMonitoring && !done && plan.status !== 'paused'}
							<li class="space-y-3 py-3 first:pt-0 last:pb-0">
								<div class="flex items-start justify-between gap-2">
									<div class="flex min-w-0 flex-1 items-start gap-2.5">
										<span
											class={[
												'mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border',
												done
													? 'border-success bg-success text-surface'
													: 'border-brand-tint bg-brand-soft text-brand'
											]}
											aria-hidden="true"
										>
											{#if done}
												<Icon name="check" class="text-[15px]" />
											{:else if isMedicine}
												<Icon name="medication" class="text-[15px]" />
											{:else}
												<Icon name="monitoring" class="text-[15px]" />
											{/if}
										</span>
										<div class="min-w-0 flex-1">
											<div class="flex flex-wrap items-center gap-x-2 gap-y-1">
												<p class="font-semibold text-ink">{task.title}</p>
												<Badge
													tone={done ? 'success' : plan.status === 'paused' ? 'muted' : 'brand'}
												>
													{done ? 'Completed' : plan.status === 'paused' ? 'Paused' : 'Active tracking'}
												</Badge>
											</div>
											{#if task.uid || task.order_uid}
												<p class="nums mt-0.5 text-xs text-muted">
													{task.uid ? `Task ${task.uid}` : ''}{task.uid && task.order_uid ? ' · ' : ''}{task.order_uid ? `Order ${task.order_uid}` : ''}
												</p>
											{/if}
										</div>
									</div>

									{#if canShareMonitoring || canManagePlan}
										<div class="flex shrink-0 items-center gap-1">
											{#if canShareMonitoring}
												<ShareEventButton kind="monitoring" id={plan.id} pid={sharePid} title={plan.title} />
											{/if}
											{#if canManagePlan}
												<DropdownMenu
													align="end"
													side="bottom"
													sideOffset={6}
													contentClass="min-w-[13rem] p-1.5"
												>
													{#snippet trigger({ props })}
														<button
															{...props}
															class="btn-icon -mt-1 -mr-1"
															type="button"
															aria-label="Plan options for {task.title}"
														>
															<Icon name="more_horiz" class="text-[20px]" />
														</button>
													{/snippet}

													{#if canEditMonitoring}
														<BitsDropdownMenu.Item
															textValue={editingPlanId === plan.id ? 'Close edit' : 'Edit plan'}
															onSelect={() => (editingPlanId = editingPlanId === plan.id ? null : plan.id)}
															class="flex min-h-10 w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm font-medium text-ink outline-none transition-colors data-[highlighted]:bg-brand-wash motion-reduce:transition-none"
														>
															<Icon name={editingPlanId === plan.id ? 'close' : 'edit'} class="text-[18px] text-muted" />
															<span>{editingPlanId === plan.id ? 'Close edit' : 'Edit plan'}</span>
														</BitsDropdownMenu.Item>
													{/if}

													{#if canToggleMonitoring}
														<BitsDropdownMenu.Item
															textValue={done ? 'Reopen plan' : 'Mark complete'}
															disabled={togglingPlanId === plan.id}
															onSelect={() => submitToggleStatus(plan.id, done ? 'active' : 'completed')}
															class="flex min-h-10 w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm font-medium text-ink outline-none transition-colors data-[highlighted]:bg-brand-wash data-[disabled]:opacity-50 motion-reduce:transition-none"
														>
															<Icon name={done ? 'replay' : 'check_circle'} class="text-[18px] text-muted" />
															<span>{togglingPlanId === plan.id ? 'Updating…' : done ? 'Reopen plan' : 'Mark complete'}</span>
														</BitsDropdownMenu.Item>
													{/if}

													{#if canEditMonitoring && plan.source === 'self'}
														<BitsDropdownMenu.Separator class="my-1.5 h-px bg-line" />
														<BitsDropdownMenu.Item
															textValue="Remove from chart"
															onSelect={() => askDeletePlan({ id: plan.id, title: plan.title })}
															class="flex min-h-10 w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm font-medium text-danger-fg outline-none transition-colors data-[highlighted]:bg-danger-soft motion-reduce:transition-none"
														>
															<Icon name="delete_outline" class="text-[18px]" />
															<span>Remove from chart</span>
														</BitsDropdownMenu.Item>
													{/if}
												</DropdownMenu>
											{/if}
										</div>
									{/if}
								</div>

								<div class="space-y-1">
									<p class="text-sm text-brand">{planSummary}</p>
									{#if showNote}
										<p class="text-sm text-muted">{task.note}</p>
									{/if}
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
								</div>

								{#if canLogNow}
									<MonitoringCheckIn {plan} entries={planEntries} today={activeToday} compact>
										{#snippet secondaryActions()}
											<div class={[monitorBaseHref ? 'grid grid-cols-2 gap-2 sm:contents' : '']}>
												<button
													class="btn-sm-line w-full sm:w-auto"
													type="button"
													aria-expanded={Boolean(expandedCharts[plan.id])}
													onclick={() => toggleChart(plan.id)}
												>
													<Icon name={expandedCharts[plan.id] ? 'expand_less' : 'show_chart'} class="text-[17px]" />
													{expandedCharts[plan.id] ? 'Hide graphs' : 'Preview graphs'}
												</button>
												{#if monitorBaseHref}
													<a class="btn-sm-line w-full sm:w-auto" href="{monitorBaseHref}?plan={plan.id}">
														<Icon name="stacked_line_chart" class="text-[17px]" />
														View data
													</a>
												{/if}
											</div>
										{/snippet}
									</MonitoringCheckIn>
								{:else}
									<div class={[monitorBaseHref ? 'grid grid-cols-2 gap-2 border-t border-line pt-3 sm:flex sm:flex-wrap sm:items-center' : 'border-t border-line pt-3']}>
										{#if monitorBaseHref}
											<a class="btn-sm w-full sm:w-auto" href="{monitorBaseHref}?plan={plan.id}">
												<Icon name="stacked_line_chart" class="text-[17px]" />
												View data
											</a>
										{/if}
										<button
											class="btn-sm-line w-full sm:w-auto"
											type="button"
											aria-expanded={Boolean(expandedCharts[plan.id])}
											onclick={() => toggleChart(plan.id)}
										>
											<Icon name={expandedCharts[plan.id] ? 'expand_less' : 'show_chart'} class="text-[17px]" />
											{expandedCharts[plan.id] ? 'Hide graphs' : 'Preview graphs'}
										</button>
									</div>
								{/if}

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
							</li>
						{:else}
						<li class="flex gap-3 py-3 first:pt-0 last:pb-0">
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
								</div>
								{#if task.uid || task.order_uid}
									<p class="text-xs text-muted">{task.uid ? `Task ${task.uid}` : ''}{task.uid && task.order_uid ? ' · ' : ''}{task.order_uid ? `Order ${task.order_uid}` : ''}</p>
								{/if}
								{#if priorityOf(task.detail)}
									<span class="mt-1 inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold {priorityClass(task.detail)}">{priorityOf(task.detail)}</span>
								{:else if task.detail}
									<p class="text-sm text-brand">{task.detail}</p>
								{/if}
								{#if task.note}<p class="text-sm text-muted">{task.note}</p>{/if}

								{#if monitoring}
									<p class="mt-1 text-sm text-muted">Monitoring plan details unavailable.</p>
								{:else if vaccine && done}
									<p class="mt-1 text-sm text-success-fg">Recorded on the vaccination card</p>
									{#if task.has_proof && task.vaccination_id}
										<a class="mt-2 block overflow-hidden rounded-lg border border-line" href="{fileBase}/vaccinations/{task.vaccination_id}" target="_blank" rel="noreferrer">
											<img class="max-h-64 w-full bg-surface object-contain" src="{fileBase}/vaccinations/{task.vaccination_id}" alt="Proof for {task.title}" loading="lazy" decoding="async" />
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
									<p class="mt-1 text-sm text-muted">
										{fileBase === '/files' ? 'Waiting for the patient to record this vaccination.' : 'Vaccination ordered — not yet recorded.'}
									</p>
								{:else if task.stored_name}
									<p class="mt-1 text-sm text-success-fg">Result received{task.file_name ? ` · ${task.file_name}` : ''}</p>
									<iframe class="mt-2 h-72 w-full rounded-lg border border-line bg-surface" title="{task.title} result" src="{fileBase}/tasks/{task.id}" loading="lazy"></iframe>
									<div class="action-row mt-3">
										<a class="btn" href="{fileBase}/tasks/{task.id}" target="_blank" rel="noreferrer">Open PDF</a>
										<a class="btn-line" href="{fileBase}/tasks/{task.id}?download" download data-sveltekit-preload-data="off">Download PDF</a>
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
									<p class="mt-1 text-sm text-muted">
										{fileBase === '/files' ? 'Waiting for the patient to upload the PDF.' : 'Ordered — awaiting result.'}
									</p>
								{/if}
							</div>
						</li>
						{/if}
					{/each}
				</ul>
			</article>
		{/each}
	</div>
{:else}
	<p class="card text-sm text-muted">
		{fileBase === '/files'
			? 'No tests, vaccinations, or monitoring plans are on this checklist yet.'
			: 'No tests or vaccinations are on this checklist yet.'}
	</p>
{/if}

<form
	bind:this={toggleStatusForm}
	class="hidden"
	method="POST"
	action="?/toggleMonitoringStatus"
	use:enhance={() => {
		return async ({ update }) => {
			try {
				await update();
			} finally {
				togglingPlanId = null;
			}
		};
	}}
>
	<input bind:this={togglePlanIdInput} type="hidden" name="plan_id" value="" />
	<input bind:this={toggleStatusInput} type="hidden" name="status" value="" />
</form>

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
