<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import {
		entryIsoDate,
		formatEntrySummary,
		targetLabel,
		type MonitoringEntryRecord,
		type MonitoringPlanRecord
	} from '#lib/monitoring';

	let {
		plan,
		entries,
		today,
		action = '?/logMonitoring',
		compact = false
	}: {
		plan: MonitoringPlanRecord;
		entries: MonitoringEntryRecord[];
		today: string;
		action?: string;
		compact?: boolean;
	} = $props();

	let openSlotId = $state<string | null>(null);
	let customSlotLabel = $state('');
	let recordedAt = $state('');
	let scaleValues = $state<Record<string, number>>({});
	let boolValues = $state<Record<string, 'yes' | 'no' | ''>>({});
	let saving = $state(false);
	let formError = $state('');
	let justSaved = $state('');

	function localNowInput() {
		const now = new Date();
		const pad = (n: number) => String(n).padStart(2, '0');
		return `${today}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
	}

	const todayEntries = $derived(entries.filter((entry) => entryIsoDate(entry) === today));

	function entryForSlot(slotId: string) {
		return todayEntries.filter((entry) => entry.slot_id === slotId).at(-1) ?? null;
	}

	function openSlot(slotId: string) {
		formError = '';
		justSaved = '';
		if (openSlotId === slotId) {
			openSlotId = null;
			return;
		}
		openSlotId = slotId;
		recordedAt = localNowInput();
		scaleValues = {};
		boolValues = {};
		for (const metric of plan.formula.metrics) {
			if (metric.kind === 'boolean') boolValues[metric.key] = 'yes';
		}
	}

	const activeSlot = $derived(
		openSlotId && openSlotId !== '_extra'
			? plan.formula.slots.find((slot) => slot.id === openSlotId) ?? null
			: null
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
				justSaved = activeSlot ? `${activeSlot.label} reading logged` : 'Reading logged';
				openSlotId = null;
				customSlotLabel = '';
			}
			await update();
		};
	};
</script>

<div class="space-y-2.5">
	<div class="flex flex-wrap items-center gap-1.5">
		{#each plan.formula.slots as slot (slot.id)}
			{@const logged = entryForSlot(slot.id)}
			{@const isOpen = openSlotId === slot.id}
			<button
				class="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition {isOpen
					? 'border-brand bg-brand text-white'
					: logged
						? 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:border-emerald-400'
						: 'border-line bg-white text-ink hover:border-brand'}"
				type="button"
				onclick={() => openSlot(slot.id)}
			>
				<span
					class="h-2 w-2 shrink-0 rounded-full"
					style:background={isOpen ? 'white' : logged ? '#059669' : slot.color}
				></span>
				<span>{slot.label}</span>
				{#if logged}
					<span class="nums font-normal opacity-80">· {formatEntrySummary(plan.formula, logged.readings)}</span>
					<span class="material-symbols-outlined text-[15px]">check_circle</span>
				{:else}
					<span class="material-symbols-outlined text-[15px] opacity-60">add_circle</span>
				{/if}
			</button>
		{/each}

		<button
			class="inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-xs font-semibold transition {openSlotId === '_extra'
				? 'border-brand bg-brand text-white'
				: 'border-dashed border-line-strong bg-[#F8FAFC] text-muted hover:border-brand hover:text-brand'}"
			type="button"
			onclick={() => openSlot('_extra')}
		>
			<span class="material-symbols-outlined text-[15px]">add</span>
			{plan.formula.slots.length ? 'Log extra / earlier' : 'Log reading'}
		</button>
	</div>

	{#if justSaved}
		<p class="text-xs font-semibold text-emerald-700" role="status">{justSaved}</p>
	{/if}

	{#if openSlotId}
		<form
			class="space-y-3 rounded-xl border border-brand-tint bg-brand-wash/60 p-3"
			method="POST"
			{action}
			use:enhance={submitEntry}
		>
			<input type="hidden" name="plan_id" value={plan.id} />
			<input type="hidden" name="slot_id" value={openSlotId === '_extra' ? '' : openSlotId} />

			<div class="flex items-center justify-between gap-2">
				<div>
					<p class="text-sm font-semibold text-ink">
						{activeSlot ? `Log ${activeSlot.label}` : 'Log a reading'}
					</p>
					{#if activeSlot?.hint}
						<p class="text-xs text-muted">{activeSlot.hint}</p>
					{/if}
				</div>
				<button
					class="text-xs font-semibold text-muted hover:text-ink"
					type="button"
					onclick={() => (openSlotId = null)}
				>
					Close
				</button>
			</div>

			{#if formError}
				<p class="rounded-lg bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700">{formError}</p>
			{/if}

			{#if openSlotId === '_extra'}
				<label class="block text-xs font-semibold">
					Situation / label <span class="font-normal text-muted">optional</span>
					<input
						class="field mt-1 !h-10 text-sm"
						name="slot_label"
						maxlength="40"
						bind:value={customSlotLabel}
						placeholder="e.g. Felt dizzy, After walk"
					/>
				</label>
			{/if}

			<div class="grid gap-2.5 {compact ? '' : 'sm:grid-cols-2'}">
				{#each plan.formula.metrics as metric (metric.key)}
					{@const target = targetLabel(metric)}
					{#if metric.kind === 'bp'}
						<div class="{compact ? '' : 'sm:col-span-2'}">
							<div class="flex items-baseline justify-between gap-2">
								<p class="text-xs font-semibold">{metric.label} <span class="font-normal text-muted">mmHg</span></p>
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
								<span>{metric.label}{#if metric.unit} <span class="font-normal text-muted">{metric.unit}</span>{/if}</span>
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
								<p class="text-xs font-semibold">{metric.label} <span class="nums font-normal text-muted">{lo}–{hi}</span></p>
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
							<div class="mt-0.5 flex justify-between text-[11px] text-muted">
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

			<div class="grid gap-2 sm:grid-cols-2">
				<label class="block text-xs font-semibold">
					Date &amp; time
					<input class="field mt-1 !h-10 text-sm" name="recorded_at" type="datetime-local" bind:value={recordedAt} />
				</label>
				<label class="block text-xs font-semibold">
					Quick note <span class="font-normal text-muted">optional</span>
					<input class="field mt-1 !h-10 text-sm" name="note" maxlength="400" placeholder="e.g. After 20 min brisk walk" />
				</label>
			</div>

			<div class="flex flex-wrap items-center gap-2">
				<button class="btn-sm" type="submit" disabled={saving}>
					<span class="material-symbols-outlined text-base">check</span>
					{saving ? 'Saving…' : 'Save reading'}
				</button>
				<button class="btn-sm-line" type="button" onclick={() => (openSlotId = null)}>Cancel</button>
			</div>
		</form>
	{/if}
</div>
