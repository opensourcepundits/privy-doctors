<script lang="ts">
	import { browser } from '$app/environment';
	import { enhance, type SubmitFunction } from '$app/forms';
	import type { Snippet } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';
	import DatePicker from '#lib/components/ui/DatePicker.svelte';
	import { formatDate, isoDate, liveDay } from '#lib/format';
	import {
		entryIsoDate,
		findMissingSessions,
		formatDateRange,
		formatEntrySummary,
		isMedicinePlan,
		targetLabel,
		type MonitoringEntryRecord,
		type MonitoringPlanRecord
	} from '#lib/monitoring';
	import { addDays } from '#lib/schedule';

	let {
		plan,
		entries,
		today,
		action = '?/logMonitoring',
		compact = false,
		secondaryActions
	}: {
		plan: MonitoringPlanRecord;
		entries: MonitoringEntryRecord[];
		today: string;
		action?: string;
		compact?: boolean;
		secondaryActions?: Snippet;
	} = $props();

	const uid = $props.id();

	let formOpen = $state(false);
	let chosenSlotId = $state<string>('');
	let customSlotLabel = $state('');
	let recordedDate = $state('');
	let recordedTime = $state('');
	let chosenMetricKeys = $state<string[]>([]);
	let scaleValues = $state<Record<string, number>>({});
	let boolValues = $state<Record<string, 'yes' | 'no' | ''>>({});
	let saving = $state(false);
	let formError = $state('');
	let justSaved = $state('');

	function localClockNow() {
		const now = new Date();
		const pad = (n: number) => String(n).padStart(2, '0');
		return `${pad(now.getHours())}:${pad(now.getMinutes())}`;
	}

	const activeToday = $derived(browser ? liveDay() : today || liveDay());
	const planStart = $derived(isoDate(plan.starts_on));
	const planEnd = $derived(isoDate(plan.ends_on));
	const planRangeLabel = $derived(formatDateRange(plan.starts_on, plan.ends_on));
	const isMedicine = $derived(isMedicinePlan(plan.formula));
	const isEveningNow = $derived(browser ? new Date().getHours() >= 18 : false);
	const isBeforeStart = $derived(Boolean(planStart && activeToday < planStart));
	const isAfterEnd = $derived(Boolean(planEnd && activeToday > planEnd));
	const isTodayInRange = $derived(!isBeforeStart && !isAfterEnd);
	const maxLogDate = $derived(
		isBeforeStart
			? planEnd || planStart
			: planEnd && planEnd < activeToday
				? planEnd
				: activeToday
	);
	const defaultLogDate = $derived(
		isBeforeStart ? planStart : isAfterEnd && planEnd ? planEnd : activeToday
	);
	const todayEntries = $derived(entries.filter((entry) => entryIsoDate(entry) === activeToday));
	const yesterday = $derived(addDays(activeToday, -1));

	const missingRecent = $derived(
		plan.status === 'active'
			? findMissingSessions(plan, entries, [yesterday, activeToday], activeToday, { includeToday: isEveningNow })
			: []
	);

	function entryForSlot(slotId: string) {
		return todayEntries.filter((entry) => entry.slot_id === slotId).at(-1) ?? null;
	}

	function pillSummary(entry: MonitoringEntryRecord) {
		if (isMedicine && typeof entry.readings.taken === 'boolean') {
			return entry.readings.taken ? 'Taken today' : 'Skipped today';
		}
		return formatEntrySummary(plan.formula, entry.readings);
	}

	function isSkippedDose(entry: MonitoringEntryRecord) {
		return isMedicine && entry.readings.taken === false;
	}

	function seedFormState(slotId: string, dateOverride?: string) {
		formError = '';
		justSaved = '';
		chosenSlotId = slotId;
		recordedDate = dateOverride || defaultLogDate;
		recordedTime = dateOverride && dateOverride !== activeToday ? '19:00' : localClockNow();
		chosenMetricKeys = plan.formula.metrics.map((metric) => metric.key);
		scaleValues = {};
		boolValues = {};
		for (const metric of plan.formula.metrics) {
			if (metric.kind === 'boolean') boolValues[metric.key] = 'yes';
		}
	}

	function openForNewReading() {
		if (formOpen) {
			formOpen = false;
			return;
		}
		const firstUnlogged = plan.formula.slots.find((slot) => !entryForSlot(slot.id));
		seedFormState(firstUnlogged?.id ?? (plan.formula.slots[0]?.id ?? '_custom'));
		formOpen = true;
	}

	function openForSlot(slotId: string, dateOverride?: string) {
		if (formOpen && chosenSlotId === slotId && recordedDate === (dateOverride || defaultLogDate)) {
			formOpen = false;
			return;
		}
		seedFormState(slotId, dateOverride);
		formOpen = true;
	}

	function toggleMetricInput(key: string) {
		if (chosenMetricKeys.includes(key)) {
			if (chosenMetricKeys.length <= 1) return;
			chosenMetricKeys = chosenMetricKeys.filter((item) => item !== key);
		} else {
			chosenMetricKeys = [...chosenMetricKeys, key];
		}
	}

	const activeSlot = $derived(
		chosenSlotId && chosenSlotId !== '_custom'
			? plan.formula.slots.find((slot) => slot.id === chosenSlotId) ?? null
			: null
	);

	const visibleMetrics = $derived(
		plan.formula.metrics.filter((metric) =>
			chosenMetricKeys.length ? chosenMetricKeys.includes(metric.key) : true
		)
	);

	const submitEntry: SubmitFunction = () => {
		formError = '';
		justSaved = '';
		saving = true;
		return async ({ result, update }) => {
			saving = false;
			if (result.type === 'failure') {
				const data = result.data as { message?: string } | undefined;
				formError = data?.message ?? 'Could not save reading.';
				await update({ reset: false });
				return;
			}
			if (result.type === 'success') {
				const data = result.data as { message?: string } | undefined;
				if (data?.message) {
					formError = data.message;
					await update({ reset: false });
					return;
				}
				justSaved = activeSlot
					? `${activeSlot.label} ${isMedicine ? 'dose' : 'reading'} logged`
					: isMedicine
						? 'Dose logged'
						: 'Reading logged';
				formOpen = false;
				customSlotLabel = '';
			}
			await update();
		};
	};
</script>

<div class="space-y-2.5">
	{#if plan.formula.slots.length}
		<div class="space-y-2">
			<p class="text-xs font-semibold text-muted">
				{#if isTodayInRange}
					Today · <span class="nums">{formatDate(activeToday)}</span>
				{:else if isBeforeStart}
					Scheduled to start <span class="nums">{formatDate(planStart)}</span>
				{:else if planEnd}
					Prescribed window ended <span class="nums">{formatDate(planEnd)}</span>
				{/if}
			</p>
			<div class="flex flex-wrap items-center gap-2">
				{#each plan.formula.slots as slot (slot.id)}
					{@const logged = entryForSlot(slot.id)}
					{@const skipped = logged ? isSkippedDose(logged) : false}
					{@const isOpen = formOpen && chosenSlotId === slot.id && recordedDate === defaultLogDate}
					{@const missedEvening = isTodayInRange && isEveningNow && !logged && plan.status === 'active'}
					<button
						class="inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors motion-reduce:transition-none pointer-coarse:min-h-11 {isOpen
							? 'border-brand bg-brand text-surface'
							: logged && !skipped
								? 'border-success-border bg-success-soft text-success-fg hover:border-success'
								: logged && skipped
									? 'border-line-strong bg-surface-muted text-ink-secondary hover:border-field-border'
									: missedEvening
										? 'border-warning-border bg-warning-soft text-warning-fg hover:border-warning-fg'
										: 'border-line-strong bg-surface text-ink hover:border-brand hover:bg-brand-wash'}"
						type="button"
						aria-pressed={isOpen}
						onclick={() => openForSlot(slot.id)}
					>
						<span
							class="h-2 w-2 shrink-0 rounded-full"
							aria-hidden="true"
							style:background={isOpen ? 'white' : logged && !skipped ? 'var(--color-success)' : logged && skipped ? 'var(--color-muted)' : missedEvening ? 'var(--color-warning-fg)' : slot.color}
						></span>
						<span>{slot.label}</span>
						{#if logged}
							<span class="nums font-normal opacity-85">· {pillSummary(logged)}</span>
							<Icon name={skipped ? 'do_not_disturb_on' : 'check_circle'} class="text-[16px]" />
						{:else if missedEvening}
							<span class="font-normal">· Not recorded</span>
						{:else}
							<Icon name="add_circle" class="text-[16px] opacity-65" />
						{/if}
					</button>
				{/each}
			</div>
		</div>
	{/if}

	<div class={[secondaryActions ? 'flex flex-col gap-2 border-t border-line pt-3 sm:flex-row sm:flex-wrap sm:items-center' : '']}>
		<button
			class={[formOpen ? 'btn-sm-line' : 'btn-sm', secondaryActions ? 'w-full sm:w-auto' : '']}
			type="button"
			aria-expanded={formOpen}
			onclick={openForNewReading}
		>
			<Icon name={formOpen ? 'close' : 'add'} class="text-[17px]" />
			{formOpen ? 'Close entry' : isMedicine ? 'Log dose' : 'Log new reading'}
		</button>
		{#if secondaryActions}
			{@render secondaryActions()}
		{/if}
	</div>

	{#if missingRecent.length && !formOpen}
		<div class="rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-950">
			<div class="flex flex-wrap items-center gap-x-2 gap-y-1">
				<span class="inline-flex items-center gap-1 font-semibold">
					<span class="material-symbols-outlined text-[15px] text-amber-700">schedule</span>
					Missing check-ins:
				</span>
				{#each missingRecent as item (item.day)}
					<span class="inline-flex flex-wrap items-center gap-1">
						<span class="font-semibold">{item.day === activeToday ? 'Today' : item.day === yesterday ? 'Yesterday' : formatDate(item.day)}:</span>
						{#each item.missingSlots as slot (slot.id)}
							<button
								class="rounded-full border border-amber-300 bg-white px-2 py-0.5 font-semibold text-amber-900 hover:bg-amber-100"
								type="button"
								onclick={() => openForSlot(slot.id, item.day)}
							>
								Log {slot.label}
							</button>
						{/each}
					</span>
				{/each}
			</div>
		</div>
	{/if}

	{#if justSaved}
		<p class="text-xs font-semibold text-emerald-700" role="status">{justSaved}</p>
	{/if}

	{#if formOpen}
		<form
			class="space-y-3 rounded-xl border border-brand-tint bg-brand-wash/60 p-3"
			method="POST"
			{action}
			use:enhance={submitEntry}
		>
			<input type="hidden" name="plan_id" value={plan.id} />
			<input type="hidden" name="slot_id" value={chosenSlotId === '_custom' ? '' : chosenSlotId} />

			<div class="flex items-center justify-between gap-2">
				<div>
					<p class="text-sm font-semibold text-ink">
						{activeSlot ? `Log ${activeSlot.label}` : 'Log new reading'}
					</p>
					{#if activeSlot?.hint}
						<p class="text-xs text-[#64748B]">{activeSlot.hint}</p>
					{/if}
				</div>
				<button
					class="text-xs font-semibold text-[#64748B] hover:text-ink"
					type="button"
					onclick={() => (formOpen = false)}
				>
					Close
				</button>
			</div>

			{#if formError}
				<p class="rounded-lg bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700">{formError}</p>
			{/if}

			<!-- Session / situation chooser -->
			<div>
				<p class="text-xs font-semibold text-[#64748B]">Which session is this for?</p>
				<div class="mt-1.5 flex flex-wrap gap-1.5">
					{#each plan.formula.slots as slot (slot.id)}
						<button
							class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition {chosenSlotId === slot.id
								? 'border-brand bg-brand text-white'
								: 'border-line bg-white text-ink hover:border-line-strong'}"
							type="button"
							onclick={() => (chosenSlotId = slot.id)}
						>
							<span class="h-2 w-2 rounded-full" style:background={chosenSlotId === slot.id ? 'white' : slot.color}></span>
							{slot.label}
						</button>
					{/each}
					<button
						class="rounded-full border px-2.5 py-1 text-xs font-semibold transition {chosenSlotId === '_custom'
							? 'border-brand bg-brand text-white'
							: 'border-dashed border-line-strong bg-white text-[#64748B] hover:border-brand hover:text-brand'}"
						type="button"
						onclick={() => (chosenSlotId = '_custom')}
					>
						Other / custom
					</button>
				</div>
			</div>

			{#if chosenSlotId === '_custom'}
				<label class="block text-xs font-semibold">
					Situation label <span class="font-normal text-[#64748B]">optional</span>
					<input
						class="field mt-1 !h-10 text-sm"
						name="slot_label"
						maxlength="40"
						bind:value={customSlotLabel}
						placeholder="e.g. Felt dizzy, After walk"
					/>
				</label>
			{/if}

			<!-- Metric input chooser when plan tracks multiple measurements -->
			{#if plan.formula.metrics.length > 1}
				<div>
					<p class="text-xs font-semibold text-[#64748B]">What are you recording?</p>
					<div class="mt-1.5 flex flex-wrap gap-1.5">
						{#each plan.formula.metrics as metric (metric.key)}
							{@const included = chosenMetricKeys.includes(metric.key)}
							<button
								class="rounded-md border px-2.5 py-1 text-xs font-semibold transition {included
									? 'border-brand bg-brand-soft text-brand'
									: 'border-line bg-white text-[#64748B] opacity-70 hover:opacity-100'}"
								type="button"
								onclick={() => toggleMetricInput(metric.key)}
							>
								{included ? '✓' : '+'} {metric.label}
							</button>
						{/each}
					</div>
				</div>
			{/if}

			<div class="grid gap-2.5 {compact ? '' : 'sm:grid-cols-2'}">
				{#each visibleMetrics as metric (metric.key)}
					{@const target = targetLabel(metric)}
					{#if metric.kind === 'bp'}
						<div class="{compact ? '' : 'sm:col-span-2'}">
							<div class="flex items-baseline justify-between gap-2">
								<p class="text-xs font-semibold">{metric.label} <span class="font-normal text-[#64748B]">mmHg</span></p>
								{#if target}<span class="nums text-[11px] text-emerald-700">{target}</span>{/if}
							</div>
							<div class="mt-1 grid grid-cols-2 gap-2">
								<input
									class="field !h-10 text-sm"
									name="metric_{metric.key}_sys"
									type="number"
									inputmode="numeric"
									min="40"
									max="300"
									placeholder="Systolic (e.g. 120)"
									aria-label="{metric.label} systolic"
								/>
								<input
									class="field !h-10 text-sm"
									name="metric_{metric.key}_dia"
									type="number"
									inputmode="numeric"
									min="20"
									max="200"
									placeholder="Diastolic (e.g. 78)"
									aria-label="{metric.label} diastolic"
								/>
							</div>
						</div>
					{:else if metric.kind === 'number'}
						<label class="block">
							<span class="flex items-baseline justify-between gap-2 text-xs font-semibold">
								<span>{metric.label}{#if metric.unit} <span class="font-normal text-[#64748B]">{metric.unit}</span>{/if}</span>
								{#if target}<span class="nums text-[11px] font-normal text-emerald-700">{target}</span>{/if}
							</span>
							<input
								class="field mt-1 !h-10 text-sm"
								name="metric_{metric.key}"
								type="number"
								inputmode="decimal"
								step={metric.step ?? 'any'}
								min={metric.min ?? undefined}
								max={metric.max ?? undefined}
								placeholder={metric.unit ? `Enter ${metric.unit}` : 'Enter value'}
							/>
						</label>
					{:else if metric.kind === 'scale'}
						{@const lo = metric.min ?? 0}
						{@const hi = metric.max ?? 10}
						{@const chosen = scaleValues[metric.key]}
						<div class="{compact ? '' : 'sm:col-span-2'}">
							<input type="hidden" name="metric_{metric.key}" value={chosen ?? ''} />
							<div class="flex items-baseline justify-between gap-2">
								<p class="text-xs font-semibold">{metric.label} <span class="nums font-normal text-[#64748B]">{lo}–{hi}</span></p>
								{#if target}<span class="nums text-[11px] text-emerald-700">{target}</span>{/if}
							</div>
							<div class="mt-1.5 flex flex-wrap gap-1">
								{#each Array.from({ length: hi - lo + 1 }, (_, i) => lo + i) as score (score)}
									<button
										class="nums h-8 min-w-8 flex-1 rounded-md border text-xs font-semibold transition {chosen === score
											? 'border-brand bg-brand text-white'
											: 'border-line bg-white text-ink hover:border-brand'}"
										type="button"
										onclick={() => (scaleValues = { ...scaleValues, [metric.key]: score })}
									>
										{score}
									</button>
								{/each}
							</div>
							<div class="mt-0.5 flex justify-between text-[11px] text-[#64748B]">
								<span>{metric.lowLabel ?? 'Low'}</span>
								<span>{metric.highLabel ?? 'High'}</span>
							</div>
						</div>
					{:else if metric.kind === 'boolean'}
						{@const picked = boolValues[metric.key] ?? ''}
						<div>
							<input type="hidden" name="metric_{metric.key}" value={picked} />
							<p class="text-xs font-semibold">{metric.label}</p>
							<div class="mt-1 grid grid-cols-2 gap-1.5">
								<button
									class="h-10 rounded-md border text-xs font-semibold transition {picked === 'yes'
										? 'border-emerald-700 bg-emerald-600 text-white'
										: 'border-line bg-white text-ink'}"
									type="button"
									onclick={() => (boolValues = { ...boolValues, [metric.key]: 'yes' })}
								>
									{metric.yesLabel ?? 'Done'}
								</button>
								<button
									class="h-10 rounded-md border text-xs font-semibold transition {picked === 'no'
										? 'border-slate-700 bg-slate-700 text-white'
										: 'border-line bg-white text-ink'}"
									type="button"
									onclick={() => (boolValues = { ...boolValues, [metric.key]: 'no' })}
								>
									{metric.noLabel ?? 'Skipped'}
								</button>
							</div>
						</div>
					{/if}
				{/each}
			</div>

			<!-- Split Date & Time inputs -->
			<div class="space-y-1">
				<div class="grid grid-cols-2 gap-2">
					<div class="min-w-0">
						<label class="block text-xs font-semibold" for="{uid}-recorded-date">Date</label>
						<DatePicker
							id="{uid}-recorded-date"
							class="mt-1"
							triggerClass="!min-h-10 py-1.5 text-sm pointer-coarse:!min-h-11"
							name="recorded_date"
							required
							min={planStart || ''}
							max={maxLogDate || ''}
							bind:value={recordedDate}
						/>
					</div>
					<label class="block text-xs font-semibold">
						Time
						<input class="field mt-1 !h-10 text-sm" name="recorded_time" type="time" required bind:value={recordedTime} />
					</label>
				</div>
				{#if planRangeLabel}
					<p class="nums text-[11px] text-[#64748B]">Prescribed range: {planRangeLabel}</p>
				{/if}
			</div>

			<label class="block text-xs font-semibold">
				Quick note <span class="font-normal text-[#64748B]">optional</span>
				<input class="field mt-1 !h-10 text-sm" name="note" maxlength="400" placeholder="e.g. After 20 min brisk walk" />
			</label>

			<div class="flex flex-wrap items-center gap-2">
				<button class="btn-sm" type="submit" disabled={saving}>
					<span class="material-symbols-outlined text-base">check</span>
					{saving ? 'Saving…' : isMedicine ? 'Save dose' : 'Save reading'}
				</button>
				<button class="btn-sm-line" type="button" onclick={() => (formOpen = false)}>Cancel</button>
			</div>
		</form>
	{/if}
</div>
