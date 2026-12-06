<script lang="ts">
	import { browser } from '$app/environment';
	import { enhance, type SubmitFunction } from '$app/forms';
	import { tick } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';
	import DatePicker from '#lib/components/ui/DatePicker.svelte';
	import { isoDate, liveDay } from '#lib/format';
	import {
		buildMedicineSchedule,
		cloneFormula,
		describeMonitoringPlan,
		isMedicinePlan,
		MEDICINE_FREQUENCY_OPTIONS,
		MEDICINE_MEAL_OPTIONS,
		MONITORING_PRESETS,
		presetById,
		slotColorAt,
		slugifyKey,
		SUGGESTED_SLOTS,
		type MonitoringCadence,
		type MonitoringFormula,
		type MonitoringMedicineMeta,
		type MonitoringMetric,
		type MonitoringPlanRecord,
		type MonitoringPreset
	} from '#lib/monitoring';

	let {
		action,
		today,
		submitLabel = 'Start tracking task',
		role = 'doctor',
		message = '',
		initialPlan = null,
		oncancel,
		onsaved
	}: {
		action: string;
		today: string;
		submitLabel?: string;
		role?: 'doctor' | 'patient';
		message?: string;
		initialPlan?: MonitoringPlanRecord | null;
		oncancel?: () => void;
		onsaved?: () => void;
	} = $props();

	const uid = $props.id();

	function freshFormulaFromPreset(preset: MonitoringPreset): MonitoringFormula {
		const next = cloneFormula(preset.formula);
		next.slots = [];
		if (preset.id === 'medicine') {
			next.medicine = {
				...(next.medicine ?? {}),
				frequency: '',
				schedule: ''
			};
		}
		return next;
	}

	function makeInitialState() {
		const localToday = browser ? liveDay() : today;
		if (initialPlan) {
			const start = isoDate(initialPlan.starts_on) || localToday;
			const end = isoDate(initialPlan.ends_on);
			return {
				editing: true,
				presetId: initialPlan.formula.templateId || 'custom',
				title: initialPlan.title,
				instructions: initialPlan.instructions ?? '',
				startsOn: start,
				endsOn: end,
				endMode: (end ? 'date' : 'ongoing') as 'ongoing' | 'date',
				formula: cloneFormula(initialPlan.formula)
			};
		}
		const first = MONITORING_PRESETS[0];
		return {
			editing: false,
			presetId: first.id,
			title: first.defaultTitle,
			instructions: '',
			startsOn: localToday,
			endsOn: '',
			endMode: 'ongoing' as 'ongoing' | 'date',
			formula: freshFormulaFromPreset(first)
		};
	}

	const initial = makeInitialState();
	const isEditing = initial.editing;

	let stepOverride = $state<1 | 2 | null>(null);
	let presetId = $state(initial.presetId);
	let title = $state(initial.title);
	let titleEdited = $state(initial.editing);
	let instructions = $state(initial.instructions);
	let startsOn = $state(initial.startsOn);
	let endsOn = $state(initial.endsOn);
	let endMode = $state<'ongoing' | 'date'>(initial.endMode);
	let formula = $state<MonitoringFormula>(initial.formula);
	let customSlotName = $state('');

	let showMetricEditor = $state(initial.presetId === 'custom');
	let instructionsOverride = $state<boolean | null>(null);
	let showMedicineAdvanced = $state(false);

	let submitting = $state(false);
	let localError = $state('');
	let errorEl = $state<HTMLParagraphElement | null>(null);
	let titleInputEl = $state<HTMLInputElement | null>(null);

	const step = $derived<1 | 2>(stepOverride ?? (isEditing || Boolean(message) ? 2 : 1));
	const showInstructions = $derived(
		instructionsOverride ?? (Boolean(initial.instructions) || role === 'doctor')
	);

	const activeToday = $derived(browser ? liveDay() : today);
	const activePreset = $derived(presetById(presetId));
	const medicineMode = $derived(isMedicinePlan(formula));
	const isCustomPreset = $derived(presetId === 'custom');
	const displayError = $derived(localError || message);

	const activeSlotIds = $derived(new Set(formula.slots.map((slot) => slot.id)));
	const activeSlotLabels = $derived(new Set(formula.slots.map((slot) => slot.label.toLowerCase())));

	const serializedFormula = $derived(JSON.stringify(formula));
	const effectiveEndDate = $derived(endMode === 'date' ? endsOn || null : null);
	const formulaSummary = $derived(describeMonitoringPlan(formula, startsOn || activeToday, effectiveEndDate));

	function presetSubtitle(preset: MonitoringPreset): string {
		if (preset.id === 'medicine') return 'Dose, frequency & food timing';
		if (preset.id === 'custom') return 'Set your own measurement and schedule';
		return preset.formula.metrics
			.map((metric) => {
				if (metric.kind === 'bp') return `${metric.label} (mmHg)`;
				if (metric.kind === 'number' && metric.unit) return `${metric.label} (${metric.unit})`;
				if (metric.kind === 'scale') return `${metric.label} (${metric.min ?? 0}–${metric.max ?? 10})`;
				return metric.label;
			})
			.join(' · ');
	}

	async function selectPreset(id: string, advance = true) {
		const preset = presetById(id);
		const prevPreset = presetById(presetId);
		presetId = preset.id;
		if (!titleEdited || title.trim() === '' || title.trim() === prevPreset.defaultTitle) {
			title = preset.defaultTitle;
			titleEdited = false;
		}
		formula = freshFormulaFromPreset(preset);
		showMetricEditor = preset.id === 'custom';
		showMedicineAdvanced = false;
		localError = '';
		if (advance) {
			stepOverride = 2;
			await tick();
			if (!title.trim()) {
				titleInputEl?.focus();
			}
		}
	}

	function patchMedicine(patch: Partial<MonitoringMedicineMeta>, syncSchedule = true) {
		const current = formula.medicine ?? {};
		const next: MonitoringMedicineMeta = { ...current, ...patch };
		if (syncSchedule) {
			next.schedule = buildMedicineSchedule(next);
		}
		formula = { ...formula, medicine: next };
	}

	function pickMedicineFrequency(option: (typeof MEDICINE_FREQUENCY_OPTIONS)[number]) {
		const nextSlots = option.slots.map((slot, index) => ({
			id: slot.id,
			label: slot.label,
			hint: slot.hint,
			color: slotColorAt(index)
		}));
		const nextMed: MonitoringMedicineMeta = {
			...(formula.medicine ?? {}),
			frequency: option.label
		};
		nextMed.schedule = buildMedicineSchedule(nextMed);
		formula = {
			...formula,
			cadence: 'daily',
			targetPerWeek: undefined,
			slots: nextSlots,
			medicine: nextMed
		};
		localError = '';
	}

	function toggleMedicineMeal(label: string) {
		const current = formula.medicine?.mealTiming ?? '';
		patchMedicine({ mealTiming: current === label ? '' : label }, true);
	}

	function setEndMode(next: 'ongoing' | 'date') {
		endMode = next;
		if (next === 'ongoing') {
			endsOn = '';
		}
		localError = '';
	}

	function handleStartDateChange(nextStart: string) {
		startsOn = nextStart;
		if (!nextStart) return;
		if (endsOn && endsOn < nextStart) {
			endsOn = nextStart;
		}
	}

	function setCadence(next: MonitoringCadence) {
		formula = {
			...formula,
			cadence: next,
			targetPerWeek: next === 'weekly' ? (formula.targetPerWeek ?? 3) : undefined
		};
		if (next !== 'daily') localError = '';
	}

	function isSuggestedSlotActive(suggestion: (typeof SUGGESTED_SLOTS)[number]) {
		return activeSlotIds.has(suggestion.id) || activeSlotLabels.has(suggestion.label.toLowerCase());
	}

	function toggleSuggestedSlot(suggestion: (typeof SUGGESTED_SLOTS)[number]) {
		if (isSuggestedSlotActive(suggestion)) {
			formula = {
				...formula,
				slots: formula.slots.filter(
					(slot) => slot.id !== suggestion.id && slot.label.toLowerCase() !== suggestion.label.toLowerCase()
				)
			};
			return;
		}
		if (formula.slots.length >= 6) return;
		formula = {
			...formula,
			slots: [
				...formula.slots,
				{
					id: suggestion.id,
					label: suggestion.label,
					hint: suggestion.hint,
					color: slotColorAt(formula.slots.length)
				}
			]
		};
		localError = '';
	}

	function addCustomSlot() {
		const label = customSlotName.trim().slice(0, 40);
		if (!label || formula.slots.length >= 6) return;
		let id = slugifyKey(label, `slot_${formula.slots.length + 1}`);
		while (formula.slots.some((slot) => slot.id === id)) id = `${id}_${formula.slots.length + 1}`;
		formula = {
			...formula,
			slots: [...formula.slots, { id, label, color: slotColorAt(formula.slots.length) }]
		};
		customSlotName = '';
		localError = '';
	}

	function removeSlot(id: string) {
		formula = {
			...formula,
			slots: formula.slots.filter((slot) => slot.id !== id)
		};
	}

	function updateMetric(index: number, patch: Partial<MonitoringMetric>) {
		formula = {
			...formula,
			metrics: formula.metrics.map((item, i) => (i === index ? { ...item, ...patch } : item))
		};
	}

	function removeMetric(index: number) {
		if (formula.metrics.length <= 1) return;
		formula = {
			...formula,
			metrics: formula.metrics.filter((_, i) => i !== index)
		};
	}

	async function focusError() {
		await tick();
		errorEl?.focus();
		errorEl?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
	}

	const handleEnhance: SubmitFunction = ({ cancel }) => {
		localError = '';
		if (!title.trim()) {
			localError = medicineMode ? 'Enter the medicine name.' : 'Give this tracking task a clear name.';
			cancel();
			void tick().then(() => titleInputEl?.focus());
			return;
		}
		if (formula.cadence === 'daily' && formula.slots.length === 0) {
			localError = medicineMode
				? 'Choose how often you take this medicine, or add a dose time.'
				: 'Choose at least one check-in time, or switch frequency to As needed.';
			cancel();
			void focusError();
			return;
		}
		if (endMode === 'date' && !endsOn) {
			localError = 'Choose an end date, or select Ongoing (until stopped).';
			cancel();
			void focusError();
			return;
		}
		submitting = true;
		return async ({ result, update }) => {
			submitting = false;
			if (result.type === 'failure') {
				const data = result.data as { message?: string } | undefined;
				localError = data?.message ?? 'Could not save this tracking task.';
				await update({ reset: false });
				await focusError();
				return;
			}
			if (result.type === 'success') {
				const data = result.data as { message?: string } | undefined;
				if (data?.message) {
					localError = data.message;
					await update({ reset: false });
					await focusError();
					return;
				}
				onsaved?.();
			}
			await update({ reset: false });
		};
	};
</script>

<form
	class="card space-y-5"
	method="POST"
	{action}
	use:enhance={handleEnhance}
>
	<input type="hidden" name="formula_json" value={serializedFormula} />
	{#if initialPlan}
		<input type="hidden" name="plan_id" value={initialPlan.id} />
	{/if}
	{#if endMode === 'ongoing'}
		<input type="hidden" name="ends_on" value="" />
	{/if}
	{#if !showInstructions && instructions}
		<input type="hidden" name="instructions" value={instructions} />
	{/if}

	{#if !isEditing}
		<nav aria-label="Tracking setup steps" class="space-y-2.5 border-b border-line pb-4">
			<div class="flex items-center justify-between gap-2 text-xs font-semibold">
				<span class="text-brand">Step {step} of 2</span>
				<span class="text-muted">
					{step === 1 ? 'Choose what to track' : 'Set schedule & dates'}
				</span>
			</div>
			<div class="grid grid-cols-2 gap-1.5" aria-hidden="true">
				<span class="h-1.5 rounded-full bg-brand"></span>
				<span class={['h-1.5 rounded-full transition-colors motion-reduce:transition-none', step === 2 ? 'bg-brand' : 'bg-surface-muted']}></span>
			</div>
		</nav>
	{:else}
		<div class="border-b border-line pb-3">
			<h2 class="display text-base font-semibold text-ink">Edit tracking plan</h2>
			<p class="mt-0.5 text-xs text-muted">
				Update the name, schedule, dates, or reminders. Readings already logged stay on your record.
			</p>
		</div>
	{/if}

	{#if displayError}
		<p
			bind:this={errorEl}
			tabindex="-1"
			role="alert"
			class="rounded-lg border border-danger-border bg-danger-soft px-3.5 py-2.5 text-sm font-medium text-danger-fg outline-none"
		>
			{displayError}
		</p>
	{/if}

	{#if !isEditing && step === 1}
		<fieldset class="space-y-3">
			<legend class="display text-lg font-semibold text-ink">
				{role === 'doctor' ? 'Choose a tracking template' : 'What are you tracking?'}
			</legend>
			<p class="text-sm text-muted">
				{role === 'doctor'
					? 'Select a clinical preset or choose Custom to set up your own.'
					: 'Select one option below. You will choose your check-in times and dates on the next step.'}
			</p>

			<div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
				{#each MONITORING_PRESETS as preset (preset.id)}
					{@const selected = presetId === preset.id}
					<button
						type="button"
						aria-pressed={selected}
						onclick={() => void selectPreset(preset.id, true)}
						class={[
							'flex min-h-14 w-full items-center gap-3 rounded-lg border px-3.5 py-2.5 text-left transition-colors motion-reduce:transition-none',
							selected
								? 'border-brand bg-brand-wash text-ink'
								: 'border-line-strong bg-surface text-ink hover:border-brand hover:bg-surface-subtle'
						]}
					>
						<span
							class={[
								'grid h-9 w-9 shrink-0 place-items-center rounded-md',
								selected ? 'bg-brand text-surface' : 'bg-brand-soft text-brand'
							]}
						>
							<Icon name={preset.icon} class="text-[20px]" />
						</span>
						<span class="min-w-0 flex-1">
							<span class="block text-sm font-semibold text-ink">{preset.name}</span>
							<span class="block text-xs text-muted">{presetSubtitle(preset)}</span>
						</span>
						<Icon name="chevron_right" class="shrink-0 text-[18px] text-muted" />
					</button>
				{/each}
			</div>

			{#if oncancel}
				<div class="pt-2">
					<button class="btn-line" type="button" onclick={oncancel}>Cancel</button>
				</div>
			{/if}
		</fieldset>
	{:else}
		<!-- Step 2 (or Edit mode): focused, mode-aware setup -->
		{#if !isEditing}
			<div class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand-tint bg-brand-wash px-3.5 py-2.5">
				<div class="flex min-w-0 items-center gap-2.5">
					<span class="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-brand text-surface">
						<Icon name={activePreset.icon} class="text-[18px]" />
					</span>
					<div class="min-w-0">
						<p class="truncate text-sm font-semibold text-ink">{activePreset.name}</p>
						<p class="text-xs text-ink-secondary">{presetSubtitle(activePreset)}</p>
					</div>
				</div>
				<button
					class="btn-sm-line shrink-0"
					type="button"
					onclick={() => {
						stepOverride = 1;
						localError = '';
					}}
				>
					Change
				</button>
			</div>
		{/if}

		<!-- Name -->
		<div>
			<label class="block text-sm font-semibold text-ink" for="{uid}-title">
				{medicineMode ? 'Medicine name' : 'Task name'}
				<span class="font-normal text-danger-fg" aria-hidden="true">*</span>
			</label>
			<input
				bind:this={titleInputEl}
				id="{uid}-title"
				class="field mt-1.5"
				name="title"
				required
				maxlength="120"
				autocomplete="off"
				aria-invalid={Boolean(displayError && !title.trim())}
				value={title}
				oninput={(event) => {
					title = event.currentTarget.value;
					titleEdited = true;
					if (localError) localError = '';
				}}
				placeholder={medicineMode
					? 'e.g. Amoxicillin 500 mg, Omeprazole 20 mg'
					: 'e.g. Monitor blood pressure & heart rate'}
			/>
		</div>

		<!-- Mode-specific schedule -->
		{#if medicineMode}
			<div class="space-y-4 border-t border-line pt-4">
				<div>
					<label class="block text-sm font-semibold text-ink" for="{uid}-dose">
						Dose each time
					</label>
					<input
						id="{uid}-dose"
						class="field mt-1.5"
						maxlength="60"
						value={formula.medicine?.dose ?? ''}
						placeholder="e.g. 1 tab, 2 caps, 5 ml"
						oninput={(event) => patchMedicine({ dose: event.currentTarget.value }, true)}
					/>
				</div>

				<fieldset class="space-y-2">
					<legend class="text-sm font-semibold text-ink">
						How often <span class="font-normal text-danger-fg" aria-hidden="true">*</span>
					</legend>
					<div class="flex flex-wrap gap-2">
						{#each MEDICINE_FREQUENCY_OPTIONS as option (option.label)}
							{@const active = formula.medicine?.frequency === option.label}
							<button
								type="button"
								aria-pressed={active}
								onclick={() => pickMedicineFrequency(option)}
								class={[
									'inline-flex min-h-10 items-center rounded-md border px-3 py-2 text-sm font-semibold transition-colors motion-reduce:transition-none pointer-coarse:min-h-11',
									active
										? 'border-brand bg-brand text-surface'
										: 'border-field-border bg-surface text-ink hover:border-brand hover:bg-brand-wash'
								]}
							>
								{option.label}
							</button>
						{/each}
					</div>
				</fieldset>

				<fieldset class="space-y-2">
					<legend class="text-sm font-semibold text-ink">
						Food timing <span class="font-normal text-muted">optional</span>
					</legend>
					<div class="flex flex-wrap gap-2">
						{#each MEDICINE_MEAL_OPTIONS as meal (meal)}
							{@const active = formula.medicine?.mealTiming === meal}
							<button
								type="button"
								aria-pressed={active}
								onclick={() => toggleMedicineMeal(meal)}
								class={[
									'inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors motion-reduce:transition-none pointer-coarse:min-h-11',
									active
										? 'border-brand bg-brand-soft text-brand-strong'
										: 'border-line-strong bg-surface text-ink-secondary hover:border-brand'
								]}
							>
								<Icon name={active ? 'check' : 'add'} class="text-[15px]" />
								<span>{meal}</span>
							</button>
						{/each}
					</div>
				</fieldset>

				<div>
					<button
						type="button"
						class="inline-flex min-h-9 items-center gap-1.5 rounded-md px-1 text-xs font-semibold text-brand hover:underline pointer-coarse:min-h-11"
						aria-expanded={showMedicineAdvanced}
						aria-controls="{uid}-med-advanced"
						onclick={() => (showMedicineAdvanced = !showMedicineAdvanced)}
					>
						<Icon name={showMedicineAdvanced ? 'expand_less' : 'tune'} class="text-[17px]" />
						{showMedicineAdvanced ? 'Hide custom times & label' : 'Customize check-in times or dosing note'}
					</button>

					{#if showMedicineAdvanced}
						<div id="{uid}-med-advanced" class="mt-3 space-y-3 border-t border-line pt-3">
							<div>
								<label class="block text-xs font-semibold text-ink" for="{uid}-med-schedule">
									Dosing summary shown on home screen
								</label>
								<input
									id="{uid}-med-schedule"
									class="field mt-1"
									maxlength="160"
									value={formula.medicine?.schedule ?? ''}
									placeholder="e.g. 1 tab 3 times a day before food"
									oninput={(event) => patchMedicine({ schedule: event.currentTarget.value }, false)}
								/>
							</div>

							<div class="space-y-2">
								<p class="text-xs font-semibold text-ink">
									Daily dose times <span class="font-normal text-muted">({formula.slots.length} selected)</span>
								</p>
								{#if formula.slots.length}
									<div class="flex flex-wrap gap-2">
										{#each formula.slots as slot (slot.id)}
											<span class="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line-strong bg-surface py-1 pr-1.5 pl-3 text-xs font-semibold text-ink">
												<span class="h-2.5 w-2.5 shrink-0 rounded-full" style:background={slot.color} aria-hidden="true"></span>
												<span>{slot.label}</span>
												<button
													class="grid h-7 w-7 place-items-center rounded-full text-muted hover:bg-danger-soft hover:text-danger-fg pointer-coarse:h-9 pointer-coarse:w-9"
													type="button"
													aria-label="Remove {slot.label}"
													onclick={() => removeSlot(slot.id)}
												>
													<Icon name="close" class="text-[15px]" />
												</button>
											</span>
										{/each}
									</div>
								{/if}

								<div class="flex flex-col gap-2 sm:flex-row">
									<label class="sr-only" for="{uid}-med-custom-slot">Add a custom dose time</label>
									<input
										id="{uid}-med-custom-slot"
										class="field flex-1"
										maxlength="40"
										bind:value={customSlotName}
										placeholder="Add custom dose time, e.g. Before breakfast"
										onkeydown={(event) => {
											if (event.key === 'Enter') {
												event.preventDefault();
												addCustomSlot();
											}
										}}
									/>
									<button
										class="btn-sm-line shrink-0"
										type="button"
										onclick={addCustomSlot}
										disabled={!customSlotName.trim() || formula.slots.length >= 6}
									>
										Add time
									</button>
								</div>
							</div>
						</div>
					{/if}
				</div>
			</div>
		{:else}
			<!-- Non-medicine check-in schedule (no auto-selected times) -->
			<div class="space-y-4 border-t border-line pt-4">
				<fieldset class="space-y-2">
					<legend class="text-sm font-semibold text-ink">How often</legend>
					<div class="flex flex-wrap gap-2">
						{#each [['daily', 'Daily check-ins'], ['weekly', 'Weekly target'], ['as_needed', 'As needed']] as [value, label] (value)}
							{@const active = formula.cadence === value}
							<button
								type="button"
								aria-pressed={active}
								onclick={() => setCadence(value as MonitoringCadence)}
								class={[
									'inline-flex min-h-10 items-center rounded-md border px-3 py-2 text-sm font-semibold transition-colors motion-reduce:transition-none pointer-coarse:min-h-11',
									active
										? 'border-brand bg-brand text-surface'
										: 'border-field-border bg-surface text-ink hover:border-brand hover:bg-brand-wash'
								]}
							>
								{label}
							</button>
						{/each}
					</div>
				</fieldset>

				{#if formula.cadence === 'weekly'}
					<div class="flex flex-wrap items-center gap-2">
						<label class="text-sm font-semibold text-ink" for="{uid}-target-week">
							Target check-ins per week
						</label>
						<input
							id="{uid}-target-week"
							class="field w-24"
							type="number"
							min="1"
							max="7"
							value={formula.targetPerWeek ?? 3}
							oninput={(event) => {
								const n = Math.max(1, Math.min(7, Number(event.currentTarget.value) || 1));
								formula = { ...formula, targetPerWeek: n };
							}}
						/>
					</div>
				{/if}

				<div class="space-y-2.5">
					<div>
						<p class="text-sm font-semibold text-ink">
							Check-in times
							{#if formula.cadence === 'daily'}
								<span class="font-normal text-danger-fg" aria-hidden="true">*</span>
							{/if}
							<span class="font-normal text-muted">({formula.slots.length} selected)</span>
						</p>
						<p class="mt-0.5 text-xs text-muted">
							{#if formula.cadence === 'daily'}
								Choose the times or situations you want to log each day (up to 6).
							{:else}
								Optionally choose specific times or situations for your check-ins.
							{/if}
						</p>
					</div>

					{#if formula.slots.length}
						<div class="flex flex-wrap gap-2">
							{#each formula.slots as slot (slot.id)}
								<span class="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line-strong bg-surface py-1 pr-1.5 pl-3 text-xs font-semibold text-ink">
									<span class="h-2.5 w-2.5 shrink-0 rounded-full" style:background={slot.color} aria-hidden="true"></span>
									<span>{slot.label}</span>
									<button
										class="grid h-7 w-7 place-items-center rounded-full text-muted hover:bg-danger-soft hover:text-danger-fg pointer-coarse:h-9 pointer-coarse:w-9"
										type="button"
										aria-label="Remove {slot.label}"
										onclick={() => removeSlot(slot.id)}
									>
										<Icon name="close" class="text-[15px]" />
									</button>
								</span>
							{/each}
						</div>
					{/if}

					<fieldset class="space-y-1.5">
						<legend class="sr-only">Suggested check-in times</legend>
						<div class="flex flex-wrap gap-1.5">
							{#each SUGGESTED_SLOTS as suggestion (suggestion.id)}
								{@const active = isSuggestedSlotActive(suggestion)}
								<button
									type="button"
									aria-pressed={active}
									onclick={() => toggleSuggestedSlot(suggestion)}
									class={[
										'inline-flex min-h-9 items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors motion-reduce:transition-none pointer-coarse:min-h-11',
										active
											? 'border-brand bg-brand-soft text-brand-strong'
											: 'border-line-strong bg-surface text-ink-secondary hover:border-brand'
									]}
								>
									<Icon name={active ? 'check' : 'add'} class="text-[15px]" />
									<span>{suggestion.label}</span>
								</button>
							{/each}
						</div>
					</fieldset>

					<div class="flex flex-col gap-2 pt-1 sm:flex-row">
						<label class="sr-only" for="{uid}-custom-slot">Add a custom check-in time</label>
						<input
							id="{uid}-custom-slot"
							class="field flex-1"
							maxlength="40"
							bind:value={customSlotName}
							placeholder="Add custom time, e.g. Before medication"
							onkeydown={(event) => {
								if (event.key === 'Enter') {
									event.preventDefault();
									addCustomSlot();
								}
							}}
						/>
						<button
							class="btn-sm-line shrink-0"
							type="button"
							onclick={addCustomSlot}
							disabled={!customSlotName.trim() || formula.slots.length >= 6}
						>
							Add time
						</button>
					</div>
				</div>

				<!-- Measurements (labels/units only; no clinical target thresholds or add-metric buttons) -->
				<div class="border-t border-line pt-3">
					<div class="flex flex-wrap items-start justify-between gap-2">
						<div class="min-w-0">
							<h3 class="text-sm font-semibold text-ink">
								What you will record <span class="font-normal text-muted">({formula.metrics.length})</span>
							</h3>
							{#if !showMetricEditor}
								<p class="mt-0.5 text-xs text-muted">
									{formula.metrics
										.map((m) =>
											m.kind === 'bp'
												? `${m.label} (mmHg)`
												: m.kind === 'number' && m.unit
													? `${m.label} (${m.unit})`
													: m.kind === 'scale'
														? `${m.label} (${m.min ?? 0}–${m.max ?? 10})`
														: m.label
										)
										.join(' · ')}
								</p>
							{/if}
						</div>
						<button
							type="button"
							class="inline-flex min-h-9 items-center gap-1 rounded-md px-2 text-xs font-semibold text-brand hover:bg-brand-wash pointer-coarse:min-h-11"
							aria-expanded={showMetricEditor}
							aria-controls="{uid}-metric-editor"
							onclick={() => (showMetricEditor = !showMetricEditor)}
						>
							<Icon name={showMetricEditor ? 'expand_less' : 'edit'} class="text-[16px]" />
							{showMetricEditor ? 'Done' : isCustomPreset ? 'Edit' : 'Customize'}
						</button>
					</div>

					{#if showMetricEditor}
						<div id="{uid}-metric-editor" class="mt-3 space-y-2.5">
							{#each formula.metrics as metric, index (metric.key)}
								<div class="rounded-lg border border-line bg-surface-subtle p-3">
									<div class="flex items-center justify-between gap-2">
										<span class="text-xs font-semibold text-muted">
											{metric.kind === 'bp'
												? 'Blood pressure pair'
												: metric.kind === 'scale'
													? 'Rating scale'
													: metric.kind === 'boolean'
														? 'Yes / No check'
														: 'Numeric value'}
										</span>
										{#if formula.metrics.length > 1}
											<button
												class="inline-flex min-h-8 items-center rounded-md px-2 text-xs font-semibold text-danger-fg hover:bg-danger-soft pointer-coarse:min-h-11"
												type="button"
												onclick={() => removeMetric(index)}
											>
												Remove
											</button>
										{/if}
									</div>
									<div class="mt-2 grid gap-2.5 sm:grid-cols-2">
										<label class="block text-xs font-semibold text-ink">
											Label
											<input
												class="field mt-1"
												maxlength="60"
												value={metric.label}
												oninput={(event) => updateMetric(index, { label: event.currentTarget.value })}
											/>
										</label>
										{#if metric.kind === 'number'}
											<label class="block text-xs font-semibold text-ink">
												Unit <span class="font-normal text-muted">optional</span>
												<input
													class="field mt-1"
													maxlength="20"
													placeholder="bpm, mg/dL, °C, kg"
													value={metric.unit ?? ''}
													oninput={(event) => updateMetric(index, { unit: event.currentTarget.value })}
												/>
											</label>
										{:else if metric.kind === 'scale'}
											<label class="block text-xs font-semibold text-ink">
												Low label
												<input
													class="field mt-1"
													maxlength="24"
													value={metric.lowLabel ?? 'None'}
													oninput={(event) => updateMetric(index, { lowLabel: event.currentTarget.value })}
												/>
											</label>
											<label class="block text-xs font-semibold text-ink">
												High label
												<input
													class="field mt-1"
													maxlength="24"
													value={metric.highLabel ?? 'Severe'}
													oninput={(event) => updateMetric(index, { highLabel: event.currentTarget.value })}
												/>
											</label>
										{:else if metric.kind === 'boolean'}
											<label class="block text-xs font-semibold text-ink">
												Completed label
												<input
													class="field mt-1"
													maxlength="24"
													value={metric.yesLabel ?? 'Done'}
													oninput={(event) => updateMetric(index, { yesLabel: event.currentTarget.value })}
												/>
											</label>
											<label class="block text-xs font-semibold text-ink">
												Not done label
												<input
													class="field mt-1"
													maxlength="24"
													value={metric.noLabel ?? 'Skipped'}
													oninput={(event) => updateMetric(index, { noLabel: event.currentTarget.value })}
												/>
											</label>
										{/if}
									</div>
								</div>
							{/each}
						</div>
					{/if}
				</div>
			</div>
		{/if}

		<!-- Dates: Start date + Ongoing (until stopped) vs Set an end date -->
		<div class="space-y-3 border-t border-line pt-4">
			<div>
				<h3 class="text-sm font-semibold text-ink">Dates</h3>
				{#if medicineMode}
					<p class="mt-0.5 text-xs text-muted">This medicine will appear on your home screen while active.</p>
				{/if}
			</div>

			<div class="min-w-0 sm:max-w-xs">
				<label class="block text-xs font-semibold text-ink" for="{uid}-starts-on">
					Start date <span class="font-normal text-danger-fg" aria-hidden="true">*</span>
				</label>
				<DatePicker
					id="{uid}-starts-on"
					class="mt-1"
					name="starts_on"
					required
					value={startsOn}
					onchange={(next) => handleStartDateChange(next)}
				/>
			</div>

			<fieldset class="space-y-2">
				<legend class="text-xs font-semibold text-ink">When should tracking end?</legend>
				<div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
					<button
						type="button"
						aria-pressed={endMode === 'ongoing'}
						onclick={() => setEndMode('ongoing')}
						class={[
							'flex min-h-12 flex-col items-start justify-center rounded-lg border px-3.5 py-2 text-left transition-colors motion-reduce:transition-none pointer-coarse:min-h-14',
							endMode === 'ongoing'
								? 'border-brand bg-brand-soft text-brand-strong'
								: 'border-field-border bg-surface text-ink hover:border-brand hover:bg-brand-wash'
						]}
					>
						<span class="text-sm font-semibold">Ongoing (until stopped)</span>
						<span class={['text-xs', endMode === 'ongoing' ? 'text-brand-strong' : 'text-muted']}>
							Active until you pause or finish it
						</span>
					</button>
					<button
						type="button"
						aria-pressed={endMode === 'date'}
						onclick={() => setEndMode('date')}
						class={[
							'flex min-h-12 flex-col items-start justify-center rounded-lg border px-3.5 py-2 text-left transition-colors motion-reduce:transition-none pointer-coarse:min-h-14',
							endMode === 'date'
								? 'border-brand bg-brand-soft text-brand-strong'
								: 'border-field-border bg-surface text-ink hover:border-brand hover:bg-brand-wash'
						]}
					>
						<span class="text-sm font-semibold">Set an end date</span>
						<span class={['text-xs', endMode === 'date' ? 'text-brand-strong' : 'text-muted']}>
							Choose the last day to track
						</span>
					</button>
				</div>
			</fieldset>

			{#if endMode === 'date'}
				<div class="min-w-0 sm:max-w-xs">
					<label class="block text-xs font-semibold text-ink" for="{uid}-ends-on">
						End date <span class="font-normal text-danger-fg" aria-hidden="true">*</span>
					</label>
					<DatePicker
						id="{uid}-ends-on"
						class="mt-1"
						name="ends_on"
						required
						min={startsOn}
						bind:value={endsOn}
					/>
				</div>
			{/if}
		</div>

		<!-- Optional instructions / reminder note -->
		<div class="border-t border-line pt-3">
			{#if !showInstructions}
				<button
					type="button"
					class="inline-flex min-h-9 items-center gap-1.5 rounded-md px-1 text-xs font-semibold text-brand hover:underline pointer-coarse:min-h-11"
					aria-expanded={showInstructions}
					aria-controls="{uid}-instructions-box"
					onclick={() => (instructionsOverride = true)}
				>
					<Icon name="add" class="text-[16px]" />
					Add reminder note (optional)
				</button>
			{:else}
				<div id="{uid}-instructions-box">
					<label class="block text-sm font-semibold text-ink" for="{uid}-instructions">
						Reminder note <span class="font-normal text-muted">optional</span>
					</label>
					<textarea
						id="{uid}-instructions"
						class="field mt-1.5"
						name="instructions"
						maxlength="500"
						bind:value={instructions}
						placeholder={activePreset.defaultInstructions ||
							(role === 'patient'
								? 'e.g. Sit quietly for 5 minutes before checking'
								: 'What the patient should keep in mind before or after each reading')}
					></textarea>
				</div>
			{/if}
		</div>

		<!-- Calm summary -->
		<div class="rounded-lg border border-brand-tint bg-brand-wash px-3.5 py-3">
			<p class="text-xs font-semibold text-brand-strong">Summary</p>
			<p class="mt-0.5 text-sm font-semibold text-ink">{title.trim() || 'Untitled tracking task'}</p>
			<p class="mt-0.5 text-xs text-ink-secondary">{formulaSummary}</p>
		</div>

		<!-- Actions -->
		<div class="action-row">
			<button class="btn" type="submit" disabled={submitting}>
				<Icon name="add_task" class="text-lg" />
				{submitting ? 'Saving…' : submitLabel}
			</button>
			{#if !isEditing}
				<button
					class="btn-line"
					type="button"
					onclick={() => {
						stepOverride = 1;
						localError = '';
					}}
				>
					Back
				</button>
			{:else if oncancel}
				<button class="btn-line" type="button" onclick={oncancel}>Cancel</button>
			{/if}
		</div>
	{/if}
</form>
