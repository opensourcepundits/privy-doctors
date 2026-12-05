<script lang="ts">
	import { browser } from '$app/environment';
	import { enhance, type SubmitFunction } from '$app/forms';
	import DatePicker from '#lib/components/ui/DatePicker.svelte';
	import { isoDate, liveDay } from '#lib/format';
	import { addDays } from '#lib/schedule';
	import {
		buildMedicineSchedule,
		cloneFormula,
		describeMonitoringPlan,
		DURATION_PRESETS,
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
		type MonitoringMetricKind,
		type MonitoringPlanRecord
	} from '#lib/monitoring';

	let {
		action,
		today,
		submitLabel = 'Save monitoring plan',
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

	const initialPreset = MONITORING_PRESETS[0];
	function seedState() {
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
				durationDays: end ? -1 : null,
				formula: cloneFormula(initialPlan.formula)
			};
		}
		return {
			editing: false,
			presetId: initialPreset.id,
			title: initialPreset.defaultTitle,
			instructions: '',
			startsOn: localToday,
			endsOn: initialPreset.defaultDays ? addDays(localToday, initialPreset.defaultDays - 1) : '',
			durationDays: initialPreset.defaultDays,
			formula: cloneFormula(initialPreset.formula)
		};
	}
	const seed = seedState();
	const isEditing = seed.editing;
	let presetId = $state(seed.presetId);
	let title = $state(seed.title);
	let instructions = $state(seed.instructions);
	let startsOn = $state(seed.startsOn);
	let endsOn = $state(seed.endsOn);
	let durationDays = $state<number | null>(seed.durationDays);
	let formula = $state<MonitoringFormula>(seed.formula);
	let customSlotName = $state('');
	let showMetricEditor = $state(false);
	let submitting = $state(false);
	let localError = $state('');

	const activeToday = $derived(browser ? liveDay() : today);
	const activePreset = $derived(presetById(presetId));
	const medicineMode = $derived(isMedicinePlan(formula));

	function selectPreset(id: string) {
		const preset = presetById(id);
		presetId = preset.id;
		title = preset.defaultTitle;
		formula = cloneFormula(preset.formula);
		durationDays = preset.defaultDays;
		endsOn = preset.defaultDays ? addDays(startsOn || activeToday, preset.defaultDays - 1) : '';
		showMetricEditor = preset.id === 'custom';
		localError = '';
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
	}

	function toggleMedicineMeal(label: string) {
		const current = formula.medicine?.mealTiming ?? '';
		patchMedicine({ mealTiming: current === label ? '' : label }, true);
	}

	function pickDuration(days: number | null) {
		durationDays = days;
		const base = startsOn || activeToday;
		endsOn = days ? addDays(base, days - 1) : '';
	}

	function handleStartDateChange(nextStart: string) {
		startsOn = nextStart;
		if (!nextStart) return;
		if (durationDays != null && durationDays > 0) {
			endsOn = addDays(nextStart, durationDays - 1);
		} else if (endsOn && endsOn < nextStart) {
			endsOn = nextStart;
		}
	}

	function setCadence(next: MonitoringCadence) {
		formula = {
			...formula,
			cadence: next,
			targetPerWeek: next === 'weekly' ? (formula.targetPerWeek ?? 3) : undefined
		};
	}

	function toggleSuggestedSlot(suggestion: (typeof SUGGESTED_SLOTS)[number]) {
		const exists = formula.slots.some((slot) => slot.id === suggestion.id || slot.label.toLowerCase() === suggestion.label.toLowerCase());
		if (exists) {
			formula = {
				...formula,
				slots: formula.slots.filter((slot) => slot.id !== suggestion.id && slot.label.toLowerCase() !== suggestion.label.toLowerCase())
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
	}

	function removeSlot(id: string) {
		formula = {
			...formula,
			slots: formula.slots.filter((slot) => slot.id !== id)
		};
	}

	function addMetric(kind: MonitoringMetricKind) {
		if (formula.metrics.length >= 6) return;
		const index = formula.metrics.length + 1;
		let next: MonitoringMetric;
		if (kind === 'bp') {
			next = {
				key: `bp_${index}`,
				label: 'Blood pressure',
				kind: 'bp',
				unit: 'mmHg',
				targetSysMin: 90,
				targetSysMax: 125,
				targetDiaMin: 60,
				targetDiaMax: 80
			};
		} else if (kind === 'scale') {
			next = {
				key: `scale_${index}`,
				label: 'Symptom rating',
				kind: 'scale',
				min: 0,
				max: 10,
				lowLabel: 'None',
				highLabel: 'Severe',
				targetMax: 3
			};
		} else if (kind === 'boolean') {
			next = {
				key: `check_${index}`,
				label: 'Completed step',
				kind: 'boolean',
				yesLabel: 'Done',
				noLabel: 'Skipped'
			};
		} else {
			next = {
				key: `metric_${index}`,
				label: 'Measurement',
				kind: 'number',
				unit: '',
				step: 1,
				targetMin: null,
				targetMax: null
			};
		}
		formula = { ...formula, metrics: [...formula.metrics, next] };
		showMetricEditor = true;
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

	function parseOptionalNum(value: string) {
		const trimmed = value.trim();
		if (!trimmed) return null;
		const num = Number(trimmed);
		return Number.isFinite(num) ? num : null;
	}

	const serializedFormula = $derived(JSON.stringify(formula));
	const formulaSummary = $derived(describeMonitoringPlan(formula, startsOn || today, endsOn || null));

	const handleEnhance: SubmitFunction = () => {
		localError = '';
		submitting = true;
		return async ({ result, update }) => {
			submitting = false;
			if (result.type === 'failure') {
				const data = result.data as { message?: string } | undefined;
				localError = data?.message ?? 'Could not save this monitoring plan.';
				await update({ reset: false });
				return;
			}
			if (result.type === 'success') {
				const data = result.data as { message?: string } | undefined;
				if (data?.message) {
					localError = data.message;
					await update({ reset: false });
					return;
				}
				onsaved?.();
			}
			await update({ reset: false });
		};
	};
</script>

<form class="space-y-4 rounded-xl border border-dashed border-[#CBD5E1] bg-white p-3.5" method="POST" {action} use:enhance={handleEnhance}>
	<input type="hidden" name="formula_json" value={serializedFormula} />
	{#if initialPlan}
		<input type="hidden" name="plan_id" value={initialPlan.id} />
	{/if}

	{#if localError || message}
		<p class="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{localError || message}</p>
	{/if}

	{#if !isEditing}
		<div>
			<p class="text-sm font-semibold text-ink">1 · Situation preset</p>
			<p class="mt-0.5 text-xs text-[#64748B]">
				{role === 'doctor'
					? 'Pick a clinical template or build a custom monitoring formula. Every field below is editable.'
					: 'Choose what you are tracking, or choose Custom to set up your own.'}
			</p>
			<div class="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
				{#each MONITORING_PRESETS as preset (preset.id)}
					<button
						class="flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-left text-xs font-semibold transition {presetId === preset.id
							? 'border-brand bg-brand-soft text-brand'
							: 'border-line bg-[#F8FAFC] text-ink hover:border-line-strong'}"
						type="button"
						onclick={() => selectPreset(preset.id)}
					>
						<span class="material-symbols-outlined shrink-0 text-[18px]">{preset.icon}</span>
						<span class="min-w-0 truncate">{preset.short}</span>
					</button>
				{/each}
			</div>
		</div>
	{:else}
		<div>
			<p class="text-sm font-semibold text-ink">Edit monitoring plan</p>
			<p class="mt-0.5 text-xs text-[#64748B]">Update the date range, frequency, check-in situations, measurements, or instructions. Existing readings are preserved.</p>
		</div>
	{/if}

	<div class="grid gap-3 sm:grid-cols-2">
		<label class="block text-sm font-semibold sm:col-span-2">
			{medicineMode ? 'Medicine name' : 'Plan title'}
			<input
				class="field mt-1"
				name="title"
				required
				maxlength="120"
				autocomplete="off"
				bind:value={title}
				placeholder={medicineMode ? 'e.g. Amoxicillin 500 mg, Omeprazole 20 mg' : 'e.g. Monitor blood pressure & heart rate'}
			/>
		</label>

		{#if medicineMode}
			<div class="space-y-3 rounded-xl border border-brand-tint/70 bg-brand-wash/40 p-3 sm:col-span-2">
				<div>
					<p class="text-sm font-semibold text-ink">Medicine dosage &amp; timing</p>
					<p class="mt-0.5 text-xs text-[#64748B]">Set how much to take, how often, and whether to take it before or after food (e.g. “1 tab 3 times a day before food”).</p>
				</div>
				<div class="grid gap-2.5 sm:grid-cols-2">
					<label class="block text-xs font-semibold">
						Dose per intake
						<input
							class="field mt-1 !h-10 text-sm"
							maxlength="60"
							value={formula.medicine?.dose ?? ''}
							placeholder="e.g. 1 tab, 2 caps, 5 ml"
							oninput={(event) => patchMedicine({ dose: event.currentTarget.value }, true)}
						/>
					</label>
					<label class="block text-xs font-semibold">
						Full dosing summary
						<input
							class="field mt-1 !h-10 text-sm"
							maxlength="160"
							value={formula.medicine?.schedule ?? ''}
							placeholder="e.g. 1 tab 3 times a day before food"
							oninput={(event) => patchMedicine({ schedule: event.currentTarget.value }, false)}
						/>
					</label>
				</div>
				<div>
					<p class="text-xs font-semibold text-[#64748B]">How often</p>
					<div class="mt-1.5 flex flex-wrap gap-1.5">
						{#each MEDICINE_FREQUENCY_OPTIONS as option (option.label)}
							{@const active = formula.medicine?.frequency === option.label}
							<button
								class="rounded-md border px-2.5 py-1 text-xs font-semibold transition {active
									? 'border-brand bg-brand text-white'
									: 'border-line bg-white text-[#64748B] hover:border-line-strong'}"
								type="button"
								onclick={() => pickMedicineFrequency(option)}
							>
								{option.label}
							</button>
						{/each}
					</div>
				</div>
				<div>
					<p class="text-xs font-semibold text-[#64748B]">Food timing <span class="font-normal">optional</span></p>
					<div class="mt-1.5 flex flex-wrap gap-1.5">
						{#each MEDICINE_MEAL_OPTIONS as meal (meal)}
							{@const active = formula.medicine?.mealTiming === meal}
							<button
								class="rounded-full border px-2.5 py-1 text-xs font-medium transition {active
									? 'border-brand-tint bg-brand-soft text-brand'
									: 'border-line bg-white text-[#64748B] hover:border-line-strong'}"
								type="button"
								onclick={() => toggleMedicineMeal(meal)}
							>
								{active ? '✓' : '+'} {meal}
							</button>
						{/each}
					</div>
				</div>
			</div>
		{/if}

		<div class="sm:col-span-2">
			<p class="text-sm font-semibold text-ink">2 · When &amp; how often</p>
			<div class="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="Tracking cadence">
				{#each [['daily', 'Daily check-ins'], ['weekly', 'Weekly target'], ['as_needed', 'As needed']] as [value, label] (value)}
					<button
						class="rounded-md border px-3 py-1.5 text-xs font-semibold {formula.cadence === value
							? 'border-brand bg-brand text-white'
							: 'border-line bg-white text-[#64748B] hover:border-line-strong'}"
						type="button"
						onclick={() => setCadence(value as MonitoringCadence)}
					>
						{label}
					</button>
				{/each}
			</div>

			{#if formula.cadence === 'weekly'}
				<label class="mt-2 flex items-center gap-2 text-xs font-semibold text-[#64748B]">
					Target check-ins per week
					<input
						class="field !h-9 !w-20 text-sm"
						type="number"
						min="1"
						max="7"
						value={formula.targetPerWeek ?? 3}
						oninput={(event) => {
							const n = Math.max(1, Math.min(7, Number(event.currentTarget.value) || 1));
							formula = { ...formula, targetPerWeek: n };
						}}
					/>
				</label>
			{/if}

			<div class="mt-2.5">
				<p class="text-xs font-semibold text-[#64748B]">
					Check-in times / situations <span class="font-normal">({formula.slots.length} selected)</span>
				</p>
				{#if formula.slots.length}
					<div class="mt-1.5 flex flex-wrap gap-1.5">
						{#each formula.slots as slot (slot.id)}
							<span class="inline-flex items-center gap-1.5 rounded-full border border-line bg-white py-1 pr-1.5 pl-2.5 text-xs font-semibold">
								<span class="h-2.5 w-2.5 rounded-full" style:background={slot.color}></span>
								{slot.label}
								<button
									class="grid h-4 w-4 place-items-center rounded-full text-[#64748B] hover:bg-red-50 hover:text-red-600"
									type="button"
									aria-label="Remove {slot.label}"
									onclick={() => removeSlot(slot.id)}
								>
									<span class="material-symbols-outlined text-[13px]">close</span>
								</button>
							</span>
						{/each}
					</div>
				{/if}

				<div class="mt-2 flex flex-wrap gap-1">
					{#each SUGGESTED_SLOTS as suggestion (suggestion.id)}
						{@const active = formula.slots.some((s) => s.id === suggestion.id || s.label.toLowerCase() === suggestion.label.toLowerCase())}
						<button
							class="rounded-full border px-2 py-0.5 text-xs font-medium transition {active
								? 'border-brand-tint bg-brand-soft text-brand'
								: 'border-line bg-[#F8FAFC] text-[#64748B] hover:border-line-strong'}"
							type="button"
							onclick={() => toggleSuggestedSlot(suggestion)}
						>
							{active ? '✓' : '+'} {suggestion.label}
						</button>
					{/each}
				</div>

				<div class="mt-2 flex gap-1.5">
					<input
						class="field !h-9 flex-1 text-sm"
						maxlength="40"
						bind:value={customSlotName}
						placeholder="Add custom situation, e.g. Before medication"
						onkeydown={(event) => {
							if (event.key === 'Enter') {
								event.preventDefault();
								addCustomSlot();
							}
						}}
					/>
					<button class="btn-sm-line shrink-0" type="button" onclick={addCustomSlot} disabled={!customSlotName.trim() || formula.slots.length >= 6}>
						Add slot
					</button>
				</div>
			</div>
		</div>

		<div class="sm:col-span-2">
			<div class="flex items-center justify-between gap-2">
				<p class="text-sm font-semibold text-ink">3 · Measurements &amp; targets ({formula.metrics.length})</p>
				<button
					class="text-xs font-semibold text-brand hover:underline"
					type="button"
					onclick={() => (showMetricEditor = !showMetricEditor)}
				>
					{showMetricEditor ? 'Collapse editor' : 'Customize measurements'}
				</button>
			</div>

			{#if !showMetricEditor}
				<div class="mt-1.5 flex flex-wrap gap-1.5">
					{#each formula.metrics as metric (metric.key)}
						<span class="inline-flex items-center gap-1 rounded-md border border-line bg-[#F8FAFC] px-2.5 py-1 text-xs font-medium">
							<span class="font-semibold">{metric.label}</span>
							{#if metric.kind === 'bp'}
								<span class="text-[#64748B]">mmHg</span>
							{:else if metric.kind === 'number' && metric.unit}
								<span class="text-[#64748B]">{metric.unit}</span>
							{:else if metric.kind === 'scale'}
								<span class="text-[#64748B]">{metric.min ?? 0}–{metric.max ?? 10}</span>
							{:else if metric.kind === 'boolean'}
								<span class="text-[#64748B]">{metric.yesLabel ?? 'Done'} / {metric.noLabel ?? 'Skipped'}</span>
							{/if}
						</span>
					{/each}
				</div>
			{:else}
				<div class="mt-2 space-y-2">
					{#each formula.metrics as metric, index (metric.key)}
						<div class="rounded-lg border border-line bg-[#F8FAFC] p-2.5">
							<div class="flex items-center justify-between gap-2">
								<span class="text-xs font-semibold text-[#64748B]">{metric.kind === 'bp' ? 'Blood pressure pair' : metric.kind === 'scale' ? 'Rating scale' : metric.kind === 'boolean' ? 'Yes / No check' : 'Numeric value'}</span>
								{#if formula.metrics.length > 1}
									<button
										class="text-xs font-semibold text-red-600 hover:underline"
										type="button"
										onclick={() => removeMetric(index)}
									>
										Remove
									</button>
								{/if}
							</div>
							<div class="mt-2 grid gap-2 sm:grid-cols-2">
								<label class="block text-xs font-semibold">
									Label
									<input
										class="field mt-1 !h-9 text-sm"
										maxlength="60"
										value={metric.label}
										oninput={(event) => updateMetric(index, { label: event.currentTarget.value })}
									/>
								</label>
								{#if metric.kind === 'number'}
									<label class="block text-xs font-semibold">
										Unit <span class="font-normal text-muted">optional</span>
										<input
											class="field mt-1 !h-9 text-sm"
											maxlength="20"
											placeholder="bpm, mg/dL, °C, kg"
											value={metric.unit ?? ''}
											oninput={(event) => updateMetric(index, { unit: event.currentTarget.value })}
										/>
									</label>
									<label class="block text-xs font-semibold">
										Target low <span class="font-normal text-muted">optional</span>
										<input
											class="field mt-1 !h-9 text-sm"
											type="number"
											step="any"
											value={metric.targetMin ?? ''}
											oninput={(event) => updateMetric(index, { targetMin: parseOptionalNum(event.currentTarget.value) })}
										/>
									</label>
									<label class="block text-xs font-semibold">
										Target high <span class="font-normal text-muted">optional</span>
										<input
											class="field mt-1 !h-9 text-sm"
											type="number"
											step="any"
											value={metric.targetMax ?? ''}
											oninput={(event) => updateMetric(index, { targetMax: parseOptionalNum(event.currentTarget.value) })}
										/>
									</label>
								{:else if metric.kind === 'bp'}
									<div class="grid grid-cols-2 gap-1.5">
										<label class="block text-xs font-semibold">
											Sys target min
											<input
												class="field mt-1 !h-9 text-sm"
												type="number"
												value={metric.targetSysMin ?? ''}
												oninput={(event) => updateMetric(index, { targetSysMin: parseOptionalNum(event.currentTarget.value) })}
											/>
										</label>
										<label class="block text-xs font-semibold">
											Sys target max
											<input
												class="field mt-1 !h-9 text-sm"
												type="number"
												value={metric.targetSysMax ?? ''}
												oninput={(event) => updateMetric(index, { targetSysMax: parseOptionalNum(event.currentTarget.value) })}
											/>
										</label>
									</div>
									<div class="grid grid-cols-2 gap-1.5 sm:col-span-2">
										<label class="block text-xs font-semibold">
											Dia target min
											<input
												class="field mt-1 !h-9 text-sm"
												type="number"
												value={metric.targetDiaMin ?? ''}
												oninput={(event) => updateMetric(index, { targetDiaMin: parseOptionalNum(event.currentTarget.value) })}
											/>
										</label>
										<label class="block text-xs font-semibold">
											Dia target max
											<input
												class="field mt-1 !h-9 text-sm"
												type="number"
												value={metric.targetDiaMax ?? ''}
												oninput={(event) => updateMetric(index, { targetDiaMax: parseOptionalNum(event.currentTarget.value) })}
											/>
										</label>
									</div>
								{:else if metric.kind === 'scale'}
									<label class="block text-xs font-semibold">
										Target at or below
										<input
											class="field mt-1 !h-9 text-sm"
											type="number"
											min="0"
											max="10"
											value={metric.targetMax ?? ''}
											oninput={(event) => updateMetric(index, { targetMax: parseOptionalNum(event.currentTarget.value) })}
										/>
									</label>
									<label class="block text-xs font-semibold">
										Low label
										<input
											class="field mt-1 !h-9 text-sm"
											maxlength="24"
											value={metric.lowLabel ?? 'None'}
											oninput={(event) => updateMetric(index, { lowLabel: event.currentTarget.value })}
										/>
									</label>
									<label class="block text-xs font-semibold">
										High label
										<input
											class="field mt-1 !h-9 text-sm"
											maxlength="24"
											value={metric.highLabel ?? 'Severe'}
											oninput={(event) => updateMetric(index, { highLabel: event.currentTarget.value })}
										/>
									</label>
								{:else if metric.kind === 'boolean'}
									<label class="block text-xs font-semibold">
										Completed label
										<input
											class="field mt-1 !h-9 text-sm"
											maxlength="24"
											value={metric.yesLabel ?? 'Done'}
											oninput={(event) => updateMetric(index, { yesLabel: event.currentTarget.value })}
										/>
									</label>
									<label class="block text-xs font-semibold">
										Not done label
										<input
											class="field mt-1 !h-9 text-sm"
											maxlength="24"
											value={metric.noLabel ?? 'Skipped'}
											oninput={(event) => updateMetric(index, { noLabel: event.currentTarget.value })}
										/>
									</label>
								{/if}
							</div>
						</div>
					{/each}

					{#if formula.metrics.length < 6}
						<div class="flex flex-wrap gap-1.5 pt-1">
							<button class="btn-sm-line" type="button" onclick={() => addMetric('number')}>+ Numeric</button>
							<button class="btn-sm-line" type="button" onclick={() => addMetric('bp')}>+ Blood pressure</button>
							<button class="btn-sm-line" type="button" onclick={() => addMetric('scale')}>+ 0–10 Scale</button>
							<button class="btn-sm-line" type="button" onclick={() => addMetric('boolean')}>+ Yes / No</button>
						</div>
					{/if}
				</div>
			{/if}
		</div>

		<div class="sm:col-span-2">
			<p class="text-sm font-semibold text-ink">4 · Date range</p>
			{#if medicineMode}
				<p class="mt-0.5 text-xs text-[#64748B]">This medicine and its date range will appear on your home screen while active.</p>
			{/if}
			<div class="mt-1.5 flex flex-wrap gap-1.5">
				{#each DURATION_PRESETS as option (option.label)}
					<button
						class="rounded-md border px-2.5 py-1 text-xs font-semibold {durationDays === option.days
							? 'border-brand bg-brand-soft text-brand'
							: 'border-line bg-white text-[#64748B] hover:border-line-strong'}"
						type="button"
						onclick={() => pickDuration(option.days)}
					>
						{option.label}
					</button>
				{/each}
			</div>
			<div class="mt-2 grid grid-cols-2 gap-2">
				<div class="min-w-0">
					<label class="block text-xs font-semibold" for="{uid}-starts-on">Start date</label>
					<DatePicker
						id="{uid}-starts-on"
						class="mt-1"
						triggerClass="!min-h-10 py-1.5 text-sm pointer-coarse:!min-h-11"
						name="starts_on"
						required
						value={startsOn}
						onchange={(next) => handleStartDateChange(next)}
					/>
				</div>
				<div class="min-w-0">
					<label class="block text-xs font-semibold" for="{uid}-ends-on">
						End date <span class="font-normal text-muted">optional</span>
					</label>
					<DatePicker
						id="{uid}-ends-on"
						class="mt-1"
						triggerClass="!min-h-10 py-1.5 text-sm pointer-coarse:!min-h-11"
						name="ends_on"
						min={startsOn}
						bind:value={endsOn}
						onchange={() => (durationDays = -1)}
					/>
				</div>
			</div>
		</div>

		<label class="block text-sm font-semibold sm:col-span-2">
			Instructions <span class="font-normal text-[#64748B]">optional</span>
			<textarea
				class="field mt-1 !min-h-20 text-sm"
				name="instructions"
				maxlength="500"
				bind:value={instructions}
				placeholder={activePreset.defaultInstructions || 'What the patient should keep in mind before or after each reading'}
			></textarea>
		</label>
	</div>

	<div class="rounded-lg border border-brand-tint bg-brand-wash px-3 py-2.5">
		<p class="text-xs font-semibold text-brand">Plan formula preview</p>
		<p class="mt-0.5 text-sm font-semibold text-ink">{title.trim() || 'Untitled plan'}</p>
		<p class="text-xs text-[#64748B]">{formulaSummary}</p>
	</div>

	<div class="flex flex-wrap gap-2 [&>button]:w-auto">
		<button class="btn" type="submit" disabled={submitting}>
			<span class="material-symbols-outlined text-lg">add_task</span>
			{submitting ? 'Saving…' : submitLabel}
		</button>
		{#if oncancel}
			<button class="btn-line" type="button" onclick={oncancel}>Cancel</button>
		{/if}
	</div>
</form>
