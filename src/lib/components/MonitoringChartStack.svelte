<script lang="ts">
	import { browser } from '$app/environment';
	import { enhance } from '$app/forms';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { formatDate, formatTime, isoDate, liveDay } from '#lib/format';
	import {
		buildDateWindow,
		computeAdherence,
		entryIsoDate,
		entryTimeMs,
		enumerateDays,
		findMissingSessions,
		formatEntrySummary,
		isBpReading,
		isReadingInTarget,
		normalRangeLabel,
		slotColorAt,
		summarizeMetric,
		type MonitoringEntryRecord,
		type MonitoringMetric,
		type MonitoringPlanRecord,
		type TimeRangeKey
	} from '#lib/monitoring';

	let {
		plans,
		entries,
		today,
		initialPlanIds = [],
		allowDeleteEntry = false,
		deleteAction = '?/deleteEntry',
		compact = false,
		embedded = false
	}: {
		plans: MonitoringPlanRecord[];
		entries: MonitoringEntryRecord[];
		today: string;
		initialPlanIds?: number[];
		allowDeleteEntry?: boolean;
		deleteAction?: string;
		compact?: boolean;
		embedded?: boolean;
	} = $props();

	let deleteDialogOpen = $state(false);
	let pendingDeleteForm = $state<HTMLFormElement | null>(null);
	let confirmedDeleteForm: HTMLFormElement | null = null;

	function handleDeleteEntrySubmit(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
		if (confirmedDeleteForm === event.currentTarget) {
			confirmedDeleteForm = null;
			return;
		}
		event.preventDefault();
		pendingDeleteForm = event.currentTarget;
		deleteDialogOpen = true;
	}

	function confirmDeleteEntry() {
		const target = pendingDeleteForm;
		deleteDialogOpen = false;
		if (!target) return;
		confirmedDeleteForm = target;
		target.requestSubmit();
	}

	type StackTrack =
		| {
				id: string;
				kind: 'metric';
				plan: MonitoringPlanRecord;
				metric: MonitoringMetric;
		  }
		| {
				id: string;
				kind: 'adherence';
				plan: MonitoringPlanRecord;
		  };

	let chartWidth = $state(680);
	const isMobile = $derived(chartWidth < 520);
	const VIEW_W = $derived(isMobile ? Math.max(296, chartWidth - 28) : 680);
	const PAD_L = $derived(isMobile ? 36 : 46);
	const PAD_R = $derived(isMobile ? 12 : 16);
	const PAD_T = 14;
	const PAD_B = $derived(isMobile ? 28 : 24);
	const PLOT_W = $derived(Math.max(180, VIEW_W - PAD_L - PAD_R));
	const TRACK_H = $derived(isMobile ? 196 : 164);
	const PLOT_H = $derived(TRACK_H - PAD_T - PAD_B);

	let customPlanIds = $state<number[] | null>(null);
	let range = $state<TimeRangeKey>('plan');
	let viewMode = $state<'trend' | 'slots'>('trend');
	let selectedSlotKeys = $state<string[]>([]);
	let highlightMissing = $state(true);
	let hiddenTrackIds = $state<string[]>([]);
	let trackOrder = $state<string[]>([]);
	let hoverDay = $state<string | null>(null);
	let hoverEntryId = $state<number | null>(null);
	let showLog = $state(false);

	const activeToday = $derived(browser ? liveDay() : today || liveDay());
	const isEveningNow = $derived(browser ? new Date().getHours() >= 18 : false);

	const selectedPlanIds = $derived.by(() => {
		if (customPlanIds && customPlanIds.length) {
			const valid = customPlanIds.filter((id) => plans.some((plan) => plan.id === id));
			if (valid.length) return valid;
		}
		const seeded = initialPlanIds.filter((id) => plans.some((plan) => plan.id === id));
		if (seeded.length) return seeded;
		return plans.length ? [plans[0].id] : [];
	});

	const selectedPlans = $derived(
		plans.filter((plan) => selectedPlanIds.includes(plan.id))
	);

	function togglePlan(planId: number) {
		if (selectedPlanIds.includes(planId)) {
			if (selectedPlanIds.length <= 1) return;
			customPlanIds = selectedPlanIds.filter((id) => id !== planId);
		} else {
			customPlanIds = [...selectedPlanIds, planId];
		}
		selectedSlotKeys = [];
	}

	function toggleSlotKey(key: string) {
		if (selectedSlotKeys.includes(key)) {
			selectedSlotKeys = selectedSlotKeys.filter((item) => item !== key);
		} else {
			selectedSlotKeys = [...selectedSlotKeys, key];
		}
	}

	const allAvailableTracks = $derived.by<StackTrack[]>(() => {
		const list: StackTrack[] = [];
		for (const plan of selectedPlans) {
			for (const metric of plan.formula.metrics) {
				list.push({ id: `${plan.id}:${metric.key}`, kind: 'metric', plan, metric });
			}
			if (plan.formula.cadence === 'daily' && plan.formula.slots.length > 0) {
				list.push({ id: `${plan.id}:_adherence`, kind: 'adherence', plan });
			}
		}
		return list;
	});

	const orderedTracks = $derived.by(() => {
		const rank = new Map(trackOrder.map((id, idx) => [id, idx]));
		return [...allAvailableTracks].sort((a, b) => {
			const ra = rank.get(a.id) ?? 999;
			const rb = rank.get(b.id) ?? 999;
			return ra - rb;
		});
	});

	const visibleTracks = $derived(
		orderedTracks.filter((track) => !hiddenTrackIds.includes(track.id))
	);

	function toggleTrack(id: string) {
		if (hiddenTrackIds.includes(id)) {
			hiddenTrackIds = hiddenTrackIds.filter((item) => item !== id);
		} else if (visibleTracks.length > 1) {
			hiddenTrackIds = [...hiddenTrackIds, id];
		}
	}

	function moveTrack(id: string, delta: -1 | 1) {
		const current = orderedTracks.map((t) => t.id);
		const idx = current.indexOf(id);
		const nextIdx = idx + delta;
		if (idx < 0 || nextIdx < 0 || nextIdx >= current.length) return;
		const copy = [...current];
		const [item] = copy.splice(idx, 1);
		copy.splice(nextIdx, 0, item);
		trackOrder = copy;
	}

	// Collect unique slot labels across selected plans for the context filter bar.
	const availableSlots = $derived.by(() => {
		const seen: Record<string, { key: string; label: string; color: string }> = {};
		const list: { key: string; label: string; color: string }[] = [];
		for (const plan of selectedPlans) {
			for (const [index, slot] of plan.formula.slots.entries()) {
				const key = slot.label.toLowerCase();
				if (!seen[key]) {
					const item = { key, label: slot.label, color: slot.color || slotColorAt(index) };
					seen[key] = item;
					list.push(item);
				}
			}
		}
		return list;
	});

	const selectedEntries = $derived(
		entries.filter((entry) => selectedPlanIds.includes(entry.plan_id))
	);

	function slotForEntry(plan: MonitoringPlanRecord, entry: MonitoringEntryRecord) {
		const byId = entry.slot_id ? plan.formula.slots.find((s) => s.id === entry.slot_id) : undefined;
		if (byId) return byId;
		const lbl = (entry.slot_label ?? '').trim().toLowerCase();
		if (lbl) return plan.formula.slots.find((s) => s.label.trim().toLowerCase() === lbl);
		return undefined;
	}

	function slotCategoryKey(plan: MonitoringPlanRecord, entry: MonitoringEntryRecord) {
		const matched = slotForEntry(plan, entry);
		if (matched) return matched.id;
		const fallback = (entry.slot_label || entry.slot_id || '_unassigned').trim().toLowerCase();
		return fallback || '_unassigned';
	}

	const slotFilteredEntries = $derived.by(() => {
		if (!selectedSlotKeys.length) return selectedEntries;
		return selectedEntries.filter((entry) => {
			const plan = selectedPlans.find((p) => p.id === entry.plan_id);
			const matched = plan ? slotForEntry(plan, entry) : undefined;
			const label = (matched?.label ?? entry.slot_label ?? '').trim().toLowerCase();
			return selectedSlotKeys.includes(label);
		});
	});

	const baseDays = $derived(
		buildDateWindow(
			range,
			slotFilteredEntries.map((entry) => entryIsoDate(entry)),
			activeToday,
			selectedPlans
		)
	);

	const baseStartDay = $derived(baseDays[0] ?? activeToday);
	const baseEndDay = $derived(baseDays.at(-1) ?? activeToday);

	const filteredEntries = $derived.by(() => {
		return slotFilteredEntries
			.filter((entry) => {
				const day = entryIsoDate(entry);
				return day >= baseStartDay && day <= baseEndDay;
			})
			.sort((a, b) => entryTimeMs(a) - entryTimeMs(b));
	});

	const days = $derived.by(() => {
		if (selectedSlotKeys.length && filteredEntries.length) {
			const firstDay = entryIsoDate(filteredEntries[0]);
			const lastDay = entryIsoDate(filteredEntries.at(-1)!);
			if (firstDay && lastDay) {
				return enumerateDays(firstDay, lastDay);
			}
		}
		return baseDays;
	});

	const windowStartDay = $derived(days[0] ?? activeToday);
	const windowEndDay = $derived(days.at(-1) ?? activeToday);
	const windowStartMs = $derived(Date.parse(`${windowStartDay}T00:00:00`));
	const windowEndMs = $derived(Date.parse(`${windowEndDay}T23:59:59`));
	const windowSpanMs = $derived(Math.max(86_400_000, windowEndMs - windowStartMs));

	function missingForPlan(plan: MonitoringPlanRecord) {
		return findMissingSessions(plan, allWindowEntriesForPlan(plan.id), days, activeToday, {
			includeToday: isEveningNow,
			slotKeys: selectedSlotKeys
		});
	}

	function isScheduledDay(plan: MonitoringPlanRecord, day: string) {
		const startIso = isoDate(plan.starts_on);
		const endIso = isoDate(plan.ends_on);
		if (startIso && day < startIso) return false;
		if (endIso && day > endIso) return false;
		if (day > activeToday) return false;
		if (day === activeToday && !isEveningNow) return false;
		return true;
	}

	const totalMissingSummary = $derived.by(() => {
		let count = 0;
		const items: { planTitle: string; day: string; slots: string[] }[] = [];
		for (const plan of selectedPlans) {
			const gaps = missingForPlan(plan);
			for (const gap of gaps) {
				count += gap.missingSlots.length;
				items.push({
					planTitle: plan.title,
					day: gap.day,
					slots: gap.missingSlots.map((slot) => slot.label)
				});
			}
		}
		return { count, items: items.reverse() };
	});

	function entriesForPlan(planId: number) {
		return filteredEntries.filter((entry) => entry.plan_id === planId);
	}

	function allWindowEntriesForPlan(planId: number) {
		return selectedEntries.filter((entry) => {
			if (entry.plan_id !== planId) return false;
			const day = entryIsoDate(entry);
			return day >= windowStartDay && day <= windowEndDay;
		});
	}

	function xForMs(ms: number) {
		const ratio = Math.max(0, Math.min(1, (ms - windowStartMs) / windowSpanMs));
		return PAD_L + ratio * PLOT_W;
	}

	function xForDayCenter(day: string) {
		const idx = days.indexOf(day);
		if (idx < 0) return PAD_L;
		const cellW = PLOT_W / Math.max(1, days.length);
		return PAD_L + (idx + 0.5) * cellW;
	}

	function xForEntry(entry: MonitoringEntryRecord) {
		const ms = entryTimeMs(entry);
		if (ms >= windowStartMs && ms <= windowEndMs) return xForMs(ms);
		return xForDayCenter(entryIsoDate(entry));
	}

	function slotColorFor(plan: MonitoringPlanRecord, entry: MonitoringEntryRecord) {
		const matched = slotForEntry(plan, entry);
		if (matched) {
			const idx = plan.formula.slots.indexOf(matched);
			return matched.color || slotColorAt(Math.max(0, idx));
		}
		return '#475569';
	}

	function slotLabelFor(plan: MonitoringPlanRecord, entry: MonitoringEntryRecord) {
		const matched = slotForEntry(plan, entry);
		return matched?.label ?? entry.slot_label ?? 'Check-in';
	}

	function slotShapeIndex(plan: MonitoringPlanRecord, entry: MonitoringEntryRecord) {
		const matched = slotForEntry(plan, entry);
		const idx = matched ? plan.formula.slots.indexOf(matched) : -1;
		return idx >= 0 ? idx % 4 : 0;
	}

	function groupPointsByCategory<T extends { entry: MonitoringEntryRecord; color: string }>(
		plan: MonitoringPlanRecord,
		points: T[]
	) {
		const lookup: Record<string, { key: string; color: string; points: T[] }> = {};
		const list: { key: string; color: string; points: T[] }[] = [];
		for (const pt of points) {
			const key = slotCategoryKey(plan, pt.entry);
			let group = lookup[key];
			if (!group) {
				group = { key, color: pt.color, points: [] };
				lookup[key] = group;
				list.push(group);
			}
			group.points.push(pt);
		}
		for (const group of list) {
			group.points.sort((a, b) => entryTimeMs(a.entry) - entryTimeMs(b.entry));
		}
		return list;
	}

	function shortDayTick(day: string) {
		const parsed = Date.parse(`${day}T12:00:00`);
		if (Number.isNaN(parsed)) return day.slice(5);
		return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(new Date(parsed));
	}

	const xTicks = $derived.by(() => {
		const count = days.length;
		const limit = isMobile ? 4 : 7;
		if (count <= limit) return days;
		const step = Math.max(1, Math.ceil(count / (limit - 1)));
		const picks: string[] = [];
		for (let i = 0; i < count; i += step) picks.push(days[i]);
		if (picks.at(-1) !== days.at(-1)) picks.push(days.at(-1)!);
		return picks;
	});

	function domainForNumeric(metric: MonitoringMetric, planEntries: MonitoringEntryRecord[]) {
		const nums: number[] = [];
		for (const entry of planEntries) {
			const val = entry.readings[metric.key];
			if (typeof val === 'number' && Number.isFinite(val)) nums.push(val);
		}
		if (!nums.length) {
			if (metric.targetMin != null || metric.targetMax != null) {
				const lo = metric.targetMin ?? Math.max(0, (metric.targetMax ?? 100) - 20);
				const hi = metric.targetMax ?? lo + 20;
				const pad = Math.max(1, (hi - lo) * 0.15);
				return { min: Math.floor(lo - pad), max: Math.ceil(hi + pad) };
			}
			return { min: 0, max: 100 };
		}
		const rawMin = Math.min(...nums);
		const rawMax = Math.max(...nums);
		const isDecimal = metric.step != null && metric.step < 1;
		if (isDecimal) {
			const span = rawMax - rawMin;
			const pad = Math.max((metric.step ?? 0.1) * 2, span * 0.18 || 0.4);
			const min = Math.floor((rawMin - pad) * 10) / 10;
			const max = Math.ceil((rawMax + pad) * 10) / 10;
			return { min, max: max > min ? max : min + 1 };
		}
		const span = rawMax - rawMin;
		const pad = Math.max(2, span * 0.18 || Math.min(5, Math.max(2, Math.abs(rawMax) * 0.05)));
		const min = Math.floor(rawMin - pad);
		const max = Math.ceil(rawMax + pad);
		return { min, max: max > min ? max : min + 4 };
	}

	function domainForBp(metric: MonitoringMetric, planEntries: MonitoringEntryRecord[]) {
		const nums: number[] = [];
		for (const entry of planEntries) {
			const val = entry.readings[metric.key];
			if (isBpReading(val)) {
				nums.push(val.sys, val.dia);
			}
		}
		if (!nums.length) {
			const lo = metric.targetDiaMin ?? 60;
			const hi = metric.targetSysMax ?? 140;
			return { min: Math.max(30, Math.floor((lo - 10) / 10) * 10), max: Math.ceil((hi + 15) / 10) * 10 };
		}
		const rawMin = Math.min(...nums);
		const rawMax = Math.max(...nums);
		const span = rawMax - rawMin;
		const pad = Math.max(4, Math.min(10, span * 0.12));
		const min = Math.max(30, Math.floor((rawMin - pad) / 5) * 5);
		const max = Math.ceil((rawMax + pad) / 5) * 5;
		return { min, max: max > min ? max : min + 10 };
	}

	function domainForScale(metric: MonitoringMetric, planEntries: MonitoringEntryRecord[]) {
		const baseLo = metric.min ?? 0;
		const baseHi = metric.max ?? 10;
		const nums: number[] = [];
		for (const entry of planEntries) {
			const val = entry.readings[metric.key];
			if (typeof val === 'number' && Number.isFinite(val)) nums.push(val);
		}
		if (!nums.length) return { min: baseLo, max: baseHi };
		const rawMin = Math.min(...nums);
		const rawMax = Math.max(...nums);
		const min = Math.max(baseLo, Math.floor(rawMin - 1));
		const max = Math.min(baseHi, Math.ceil(rawMax + 1));
		if (max <= min) {
			return { min: Math.max(baseLo, min - 1), max: Math.min(baseHi, max + 1) };
		}
		return { min, max };
	}

	function normalBandRect(
		bandMin: number | null | undefined,
		bandMax: number | null | undefined,
		dom: { min: number; max: number }
	) {
		if (bandMin == null && bandMax == null) return null;
		const lo = bandMin ?? dom.min;
		const hi = bandMax ?? dom.max;
		if (hi <= dom.min || lo >= dom.max) return null;
		const topVal = Math.min(hi, dom.max);
		const botVal = Math.max(lo, dom.min);
		const yTop = yForVal(topVal, dom.min, dom.max);
		const yBot = yForVal(botVal, dom.min, dom.max);
		return { y: yTop, height: Math.max(1, yBot - yTop) };
	}

	function yForVal(val: number, min: number, max: number) {
		const span = Math.max(1e-6, max - min);
		const clamped = Math.max(min, Math.min(max, val));
		return PAD_T + (1 - (clamped - min) / span) * PLOT_H;
	}

	function yTicks(min: number, max: number, steps = 4) {
		const list: number[] = [];
		for (let i = 0; i <= steps; i += 1) {
			const v = min + ((max - min) * i) / steps;
			const rounded = Math.round(v * 10) / 10;
			if (!list.includes(rounded)) list.push(rounded);
		}
		return list;
	}

	function scaleTicks(min: number, max: number) {
		const list = [min, Math.round((min + max) / 2), max];
		return list.filter((val, idx) => list.indexOf(val) === idx);
	}

	function severityColor(val: number, min: number, max: number) {
		const ratio = (val - min) / Math.max(1, max - min);
		if (ratio <= 0.35) return '#059669';
		if (ratio <= 0.65) return '#d97706';
		return '#be123c';
	}

	function inspectEntry(entry: MonitoringEntryRecord) {
		hoverEntryId = entry.id;
		hoverDay = entryIsoDate(entry);
	}

	function clearHover() {
		hoverEntryId = null;
		hoverDay = null;
	}

	const hoveredEntry = $derived(
		hoverEntryId != null ? filteredEntries.find((entry) => entry.id === hoverEntryId) ?? null : null
	);

	const hoveredIndex = $derived(
		hoveredEntry ? filteredEntries.findIndex((entry) => entry.id === hoveredEntry.id) : -1
	);

	function stepEntry(delta: -1 | 1) {
		if (!filteredEntries.length) return;
		const base = hoveredIndex >= 0 ? hoveredIndex : delta < 0 ? filteredEntries.length : -1;
		const nextIdx = Math.max(0, Math.min(filteredEntries.length - 1, base + delta));
		const target = filteredEntries[nextIdx];
		if (target) inspectEntry(target);
	}

	const crosshairX = $derived.by(() => {
		if (hoveredEntry) return xForEntry(hoveredEntry);
		if (hoverDay) return xForDayCenter(hoverDay);
		return null;
	});

	const daySnapshot = $derived.by(() => {
		const day = hoveredEntry ? entryIsoDate(hoveredEntry) : hoverDay;
		if (!day) return null;
		const matching = filteredEntries.filter((entry) => entryIsoDate(entry) === day);
		const missingLabels: string[] = [];
		for (const plan of selectedPlans) {
			const gap = missingForPlan(plan).find((item) => item.day === day);
			if (gap) {
				for (const slot of gap.missingSlots) missingLabels.push(slot.label);
			}
		}
		return { day, entries: matching, missingLabels };
	});

	const reverseEntries = $derived([...filteredEntries].reverse());

	function planById(id: number) {
		return plans.find((plan) => plan.id === id);
	}
</script>

{#if !plans.length}
	<div class="card text-sm text-muted">No monitoring plans have been created yet.</div>
{:else}
	<div class="space-y-3" bind:clientWidth={chartWidth}>
		<!-- Top control bar -->
		<div class={embedded ? 'space-y-3 border-t border-line pt-3' : 'card space-y-3'}>
			<div class="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
				<div class="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible sm:pb-0" role="group" aria-label="Time range">
					{#each [['plan', 'Task range'], ['7d', '7 days'], ['14d', '14 days'], ['30d', '30 days'], ['all', 'All']] as [key, label] (key)}
						<button
							class="shrink-0 rounded-md border px-2.5 py-1.5 text-xs font-semibold transition {range === key
								? 'border-brand bg-brand text-white'
								: 'border-line bg-white text-muted hover:border-line-strong'}"
							type="button"
							onclick={() => (range = key as TimeRangeKey)}
						>
							{label}
						</button>
					{/each}
				</div>

				<div class="grid grid-cols-2 gap-0.5 rounded-md border border-line-strong bg-white p-0.5 text-xs font-semibold sm:flex sm:w-fit" role="group" aria-label="Visual mode">
					<button
						class="inline-flex items-center justify-center gap-1 rounded px-2.5 py-1.5 {viewMode === 'trend' ? 'bg-ink text-white' : 'text-muted'}"
						type="button"
						onclick={() => (viewMode = 'trend')}
					>
						<span class="material-symbols-outlined text-[15px]">stacked_line_chart</span>
						<span class="truncate">Timeline</span>
					</button>
					<button
						class="inline-flex items-center justify-center gap-1 rounded px-2.5 py-1.5 {viewMode === 'slots' ? 'bg-ink text-white' : 'text-muted'}"
						type="button"
						onclick={() => (viewMode = 'slots')}
					>
						<span class="material-symbols-outlined text-[15px]">bar_chart</span>
						<span class="truncate">By time</span>
					</button>
				</div>
			</div>

			{#if plans.length > 1 && !compact}
				<div class="border-t border-line pt-2.5">
					<p class="text-xs font-semibold text-[#64748B]">Stack plans on the same timeline</p>
					<div class="mt-1.5 flex flex-wrap gap-1.5">
						{#each plans as plan (plan.id)}
							{@const active = selectedPlanIds.includes(plan.id)}
							<button
								class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition {active
									? 'border-brand bg-brand-soft text-brand'
									: 'border-line bg-[#F8FAFC] text-muted hover:border-line-strong'}"
								type="button"
								onclick={() => togglePlan(plan.id)}
							>
								<span class="material-symbols-outlined text-[14px]">{active ? 'layers' : 'add'}</span>
								{plan.title}
							</button>
						{/each}
					</div>
				</div>
			{/if}

			{#if availableSlots.length > 1}
				<div class="space-y-1.5 border-t border-line pt-2.5">
					<div class="flex flex-wrap items-center gap-1.5">
						<span class="mr-1 text-xs font-semibold text-[#64748B]">Filter situations</span>
						<button
							class="rounded-full border px-2.5 py-0.5 text-xs font-semibold {!selectedSlotKeys.length
								? 'border-ink bg-ink text-white'
								: 'border-line bg-white text-muted hover:border-line-strong'}"
							type="button"
							onclick={() => (selectedSlotKeys = [])}
						>
							All
						</button>
						{#each availableSlots as slot (slot.key)}
							{@const active = selectedSlotKeys.includes(slot.key)}
							<button
								class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold transition {active
									? 'border-brand bg-brand text-white'
									: 'border-line bg-white text-ink hover:border-line-strong'}"
								type="button"
								aria-pressed={active}
								onclick={() => toggleSlotKey(slot.key)}
							>
								<span class="h-2 w-2 rounded-full" style:background={active ? 'white' : slot.color}></span>
								{slot.label}
							</button>
						{/each}
						{#if selectedSlotKeys.length}
							<button
								class="ml-1 text-xs font-semibold text-brand hover:underline"
								type="button"
								onclick={() => (selectedSlotKeys = [])}
							>
								Reset
							</button>
						{/if}
					</div>
					{#if selectedSlotKeys.length}
						<p class="text-xs text-[#64748B]">
							Showing combination:
							<strong class="text-ink">
								{availableSlots
									.filter((slot) => selectedSlotKeys.includes(slot.key))
									.map((slot) => slot.label)
									.join(' + ')}
							</strong>
							· Click more pills to combine.
						</p>
					{:else}
						<p class="text-xs text-[#64748B]">Pick one situation or combine several (e.g. Morning + After exercise).</p>
					{/if}
				</div>
			{/if}

			{#if allAvailableTracks.length > 1 && !compact}
				<div class="flex flex-wrap items-center gap-1.5 border-t border-line pt-2.5">
					<span class="mr-1 text-xs font-semibold text-[#64748B]">Visible tracks</span>
					{#each orderedTracks as track (track.id)}
						{@const shown = !hiddenTrackIds.includes(track.id)}
						<button
							class="rounded-md border px-2 py-0.5 text-[11px] font-semibold transition {shown
								? 'border-brand-tint bg-brand-wash text-brand'
								: 'border-line bg-white text-muted opacity-60'}"
							type="button"
							onclick={() => toggleTrack(track.id)}
						>
							{shown ? '✓' : '+'}
							{track.kind === 'metric' ? track.metric.label : 'Check-in adherence'}
							{#if selectedPlans.length > 1}
								<span class="font-normal text-muted">· {track.plan.title}</span>
							{/if}
						</button>
					{/each}
				</div>
			{/if}
		</div>

		<!-- Missing datapoints alert strip -->
		{#if totalMissingSummary.count > 0}
			<div class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/90 px-3 py-2 text-xs text-amber-950">
				<div class="flex flex-wrap items-center gap-x-2 gap-y-1">
					<span class="inline-flex items-center gap-1 font-semibold">
						<span class="material-symbols-outlined text-[15px] text-amber-700">warning</span>
						<span class="nums">{totalMissingSummary.count}</span> missing {totalMissingSummary.count === 1 ? 'datapoint' : 'datapoints'} in this window
					</span>
					<span class="text-amber-900">
						{#each totalMissingSummary.items.slice(0, 3) as gap, idx (`${gap.day}-${idx}`)}
							{#if idx > 0} · {/if}
							<strong>{formatDate(gap.day)}:</strong> {gap.slots.join(', ')}
						{/each}
						{#if totalMissingSummary.items.length > 3}
							· +{totalMissingSummary.items.length - 3} more {totalMissingSummary.items.length - 3 === 1 ? 'day' : 'days'}
						{/if}
					</span>
				</div>
				<button
					class="rounded-md border border-amber-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
					type="button"
					onclick={() => (highlightMissing = !highlightMissing)}
				>
					{highlightMissing ? 'Highlights on' : 'Highlight gaps'}
				</button>
			</div>
		{/if}

		<!-- Live synchronized hover readout strip -->
		{#if daySnapshot && viewMode === 'trend'}
			<div class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand-tint bg-brand-wash px-3 py-2 text-xs">
				<div class="flex flex-wrap items-center gap-x-3 gap-y-1">
					<span class="nums font-bold text-brand">
						{hoveredEntry
							? `${formatDate(hoveredEntry.recorded_at)} · ${formatTime(hoveredEntry.recorded_at)}`
							: formatDate(daySnapshot.day)}
					</span>
					{#if hoveredEntry}
						{@const owner = planById(hoveredEntry.plan_id)}
						{#if owner}
							<span class="rounded-full bg-white px-2 py-0.5 font-semibold text-ink">
								{slotLabelFor(owner, hoveredEntry)}
							</span>
							<span class="nums font-semibold text-ink">{formatEntrySummary(owner.formula, hoveredEntry.readings)}</span>
							{#if hoveredEntry.note}
								<span class="italic text-muted">“{hoveredEntry.note}”</span>
							{/if}
						{/if}
					{:else if daySnapshot.entries.length}
						{#each daySnapshot.entries.slice(0, 4) as item (item.id)}
							{@const owner = planById(item.plan_id)}
							{#if owner}
								<span class="nums text-ink">
									<strong>{slotLabelFor(owner, item)}:</strong> {formatEntrySummary(owner.formula, item.readings)}
								</span>
							{/if}
						{/each}
					{:else}
						<span class="text-muted">No readings logged on this day.</span>
					{/if}
					{#if daySnapshot.missingLabels.length}
						<span class="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 font-semibold text-amber-900">
							Missing: {daySnapshot.missingLabels.join(', ')}
						</span>
					{/if}
				</div>
				<div class="flex shrink-0 items-center gap-1.5">
					{#if filteredEntries.length > 1}
						<button
							class="grid h-7 w-7 place-items-center rounded border border-brand-tint bg-white text-ink disabled:opacity-35"
							type="button"
							aria-label="Previous reading"
							disabled={hoveredIndex === 0}
							onclick={() => stepEntry(-1)}
						>
							<span class="material-symbols-outlined text-[16px]">chevron_left</span>
						</button>
						<button
							class="grid h-7 w-7 place-items-center rounded border border-brand-tint bg-white text-ink disabled:opacity-35"
							type="button"
							aria-label="Next reading"
							disabled={hoveredIndex >= filteredEntries.length - 1}
							onclick={() => stepEntry(1)}
						>
							<span class="material-symbols-outlined text-[16px]">chevron_right</span>
						</button>
					{/if}
					<button class="rounded px-2 py-1 text-[11px] font-semibold text-muted hover:bg-white hover:text-ink" type="button" onclick={clearHover}>Clear</button>
				</div>
			</div>
		{:else if isMobile && viewMode === 'trend' && filteredEntries.length}
			<p class="flex items-center justify-between gap-2 rounded-lg border border-line bg-white px-3 py-2 text-xs text-muted">
				<span>Tap any point on a graph to inspect values.</span>
				<button class="shrink-0 font-semibold text-brand" type="button" onclick={() => inspectEntry(filteredEntries.at(-1)!)}>
					Inspect latest
				</button>
			</p>
		{/if}

		<!-- Stacked tracks -->
		{#if viewMode === 'trend'}
			<div class="overflow-hidden rounded-lg border border-line bg-white">
				{#each visibleTracks as track, trackIndex (track.id)}
					{@const isLast = trackIndex === visibleTracks.length - 1}
					<div class="border-b border-line p-3.5 last:border-b-0">
						{#if track.kind === 'metric'}
							{@const planEntries = entriesForPlan(track.plan.id)}
							{@const planMissing = highlightMissing ? missingForPlan(track.plan) : []}
							{@const summary = summarizeMetric(track.metric, planEntries, track.plan.formula.slots)}
							{@const normalRangeText = normalRangeLabel(track.metric)}

							<div class="flex flex-wrap items-start justify-between gap-2">
								<div class="min-w-0">
									<div class="flex flex-wrap items-center gap-2">
										<h3 class="display text-sm font-semibold text-ink">{track.metric.label}</h3>
										{#if track.metric.unit}
											<span class="nums text-xs text-muted">{track.metric.unit}</span>
										{/if}
										{#if selectedPlans.length > 1}
											<span class="rounded bg-[#F1F5F9] px-1.5 py-0.5 text-[10px] font-semibold text-muted">{track.plan.title}</span>
										{/if}
										{#if normalRangeText}
											<span class="nums inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
												<span class="h-2 w-2 rounded-xs bg-emerald-500/35 ring-1 ring-emerald-600/40" aria-hidden="true"></span>
												{normalRangeText}
											</span>
										{/if}
									</div>
									<div class="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted">
										<span>Latest <strong class="nums text-ink">{summary.latestText}</strong></span>
										<span>Avg <strong class="nums text-ink">{summary.meanText}</strong></span>
										<span>Range <strong class="nums text-ink">{summary.rangeText}</strong></span>
									</div>
								</div>

								{#if visibleTracks.length > 1 && !compact}
									<div class="flex shrink-0 items-center gap-0.5">
										<button
											class="grid h-7 w-7 place-items-center rounded text-muted hover:bg-[#F1F5F9] disabled:opacity-30"
											type="button"
											aria-label="Move {track.metric.label} up"
											disabled={trackIndex === 0}
											onclick={() => moveTrack(track.id, -1)}
										>
											<span class="material-symbols-outlined text-[16px]">arrow_upward</span>
										</button>
										<button
											class="grid h-7 w-7 place-items-center rounded text-muted hover:bg-[#F1F5F9] disabled:opacity-30"
											type="button"
											aria-label="Move {track.metric.label} down"
											disabled={isLast}
											onclick={() => moveTrack(track.id, 1)}
										>
											<span class="material-symbols-outlined text-[16px]">arrow_downward</span>
										</button>
									</div>
								{/if}
							</div>

							<!-- SVG Metric Track -->
							{#if track.metric.kind === 'bp'}
								{@const dom = domainForBp(track.metric, planEntries)}
								{@const sysBand = normalBandRect(track.metric.targetSysMin, track.metric.targetSysMax, dom)}
								{@const diaBand = normalBandRect(track.metric.targetDiaMin, track.metric.targetDiaMax, dom)}
								{@const bpPoints = planEntries
									.map((entry) => {
										const val = entry.readings[track.metric.key];
										if (!isBpReading(val)) return null;
										const ok = isReadingInTarget(track.metric, val);
										return {
											entry,
											x: xForEntry(entry),
											ySys: yForVal(val.sys, dom.min, dom.max),
											yDia: yForVal(val.dia, dom.min, dom.max),
											sys: val.sys,
											dia: val.dia,
											color: slotColorFor(track.plan, entry),
											inTarget: ok
										};
									})
									.filter((p): p is NonNullable<typeof p> => p !== null)}
								{@const bpSeries = groupPointsByCategory(track.plan, bpPoints)}

								<div class="mt-2">
									<svg
										class="block w-full select-none"
										viewBox="0 0 {VIEW_W} {TRACK_H}"
										role="img"
										aria-label="{track.metric.label} trend chart"
									>
										<!-- Normal range bands -->
										{#if sysBand}
											<rect
												x={PAD_L}
												y={sysBand.y}
												width={PLOT_W}
												height={sysBand.height}
												fill="#10b981"
												fill-opacity="0.10"
											/>
										{/if}
										{#if diaBand}
											<rect
												x={PAD_L}
												y={diaBand.y}
												width={PLOT_W}
												height={diaBand.height}
												fill="#0d9488"
												fill-opacity="0.10"
											/>
										{/if}

										<!-- Horizontal gridlines & Y ticks -->
										{#each yTicks(dom.min, dom.max, 4) as tick (tick)}
											{@const ty = yForVal(tick, dom.min, dom.max)}
											<line x1={PAD_L} y1={ty} x2={PAD_L + PLOT_W} y2={ty} stroke="#e2e8f0" stroke-width="1" />
											<text x={PAD_L - 8} y={ty + 3} text-anchor="end" class="fill-[#64748b] font-sans text-[10px]">{tick}</text>
										{/each}

										<!-- Missing datapoint gap markers -->
										{#each planMissing as gap (gap.day)}
											{@const gx = xForDayCenter(gap.day)}
											<g
												class="cursor-pointer"
												role="button"
												tabindex="0"
												aria-label="{formatDate(gap.day)} missing: {gap.missingSlots.map((s) => s.label).join(', ')}"
												onmouseenter={() => {
													hoverDay = gap.day;
													hoverEntryId = null;
												}}
												onclick={() => {
													hoverDay = gap.day;
													hoverEntryId = null;
												}}
												onkeydown={(event) => {
													if (event.key === 'Enter' || event.key === ' ') {
														event.preventDefault();
														hoverDay = gap.day;
														hoverEntryId = null;
													}
												}}
											>
												<rect x={gx - 12} y={PAD_T} width="24" height={PLOT_H} fill="transparent" />
												<line x1={gx} y1={PAD_T} x2={gx} y2={PAD_T + PLOT_H} stroke="#f59e0b" stroke-width="1.25" stroke-dasharray="3 3" opacity="0.55" />
												<rect x={gx - 3.5} y={PAD_T + PLOT_H - 7} width="7" height="7" transform="rotate(45 {gx} {PAD_T + PLOT_H - 3.5})" fill="#fef3c7" stroke="#d97706" stroke-width="1.5" />
											</g>
										{/each}

										<!-- Synchronized crosshair -->
										{#if crosshairX != null}
											<line x1={crosshairX} y1={PAD_T} x2={crosshairX} y2={PAD_T + PLOT_H} stroke="#26487a" stroke-width="1" stroke-dasharray="3 3" opacity="0.7" />
										{/if}

										<!-- Category-linked trend lines (systolic solid, diastolic dashed) -->
										{#each bpSeries as series (series.key)}
											{#if series.points.length > 1}
												{@const sPath = series.points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.ySys.toFixed(1)}`).join(' ')}
												{@const dPath = series.points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.yDia.toFixed(1)}`).join(' ')}
												<path d={sPath} fill="none" stroke={series.color} stroke-width="1.75" stroke-opacity="0.75" stroke-linecap="round" stroke-linejoin="round" />
												<path d={dPath} fill="none" stroke={series.color} stroke-width="1.4" stroke-dasharray="4 3" stroke-opacity="0.65" stroke-linecap="round" stroke-linejoin="round" />
											{/if}
										{/each}

										<!-- Pulse-pressure stems & systolic/diastolic points -->
										{#each bpPoints as pt (pt.entry.id)}
											{@const active = hoverEntryId === pt.entry.id}
											<g
												class="cursor-pointer"
												onmouseenter={() => inspectEntry(pt.entry)}
												onclick={() => inspectEntry(pt.entry)}
												role="button"
												tabindex="0"
												aria-label="{formatDate(pt.entry.recorded_at)} {pt.sys}/{pt.dia} mmHg"
												onkeydown={(event) => {
													if (event.key === 'Enter' || event.key === ' ') inspectEntry(pt.entry);
												}}
											>
												<circle cx={pt.x} cy={pt.ySys} r={isMobile ? 16 : 10} fill="transparent" />
												<circle cx={pt.x} cy={pt.yDia} r={isMobile ? 16 : 10} fill="transparent" />
												{#if pt.inTarget === false}
													<circle cx={pt.x} cy={pt.ySys} r={active ? 9.5 : 8} fill="#be123c" fill-opacity="0.16" />
												{/if}
												<line x1={pt.x} y1={pt.ySys} x2={pt.x} y2={pt.yDia} stroke={pt.color} stroke-width={active ? 3 : 2.25} stroke-opacity="0.65" />
												<circle cx={pt.x} cy={pt.ySys} r={active ? (isMobile ? 6.5 : 5) : isMobile ? 5.5 : 4} fill={pt.color} stroke="white" stroke-width="1.2" />
												<circle cx={pt.x} cy={pt.yDia} r={active ? (isMobile ? 5.5 : 4.5) : isMobile ? 4.5 : 3.5} fill="white" stroke={pt.color} stroke-width="2" />
											</g>
										{/each}

										<!-- Shared X-axis date ticks -->
										{#each xTicks as day (day)}
											<text x={xForDayCenter(day)} y={TRACK_H - 6} text-anchor="middle" class="fill-[#64748b] font-sans text-[10px]">
												{shortDayTick(day)}
											</text>
										{/each}

										{#if !bpPoints.length}
											<text x={PAD_L + PLOT_W / 2} y={PAD_T + PLOT_H / 2} text-anchor="middle" class="fill-[#94a3b8] text-[12px]">
												No blood pressure readings in this window
											</text>
										{/if}
									</svg>
								</div>
							{:else if track.metric.kind === 'number'}
								{@const dom = domainForNumeric(track.metric, planEntries)}
								{@const numBand = normalBandRect(track.metric.targetMin, track.metric.targetMax, dom)}
								{@const numPoints = planEntries
									.map((entry) => {
										const val = entry.readings[track.metric.key];
										if (typeof val !== 'number' || !Number.isFinite(val)) return null;
										return {
											entry,
											x: xForEntry(entry),
											y: yForVal(val, dom.min, dom.max),
											val,
											color: slotColorFor(track.plan, entry),
											shape: slotShapeIndex(track.plan, entry),
											inTarget: isReadingInTarget(track.metric, val)
										};
									})
									.filter((p): p is NonNullable<typeof p> => p !== null)}
								{@const numSeries = groupPointsByCategory(track.plan, numPoints)}

								<div class="mt-2">
									<svg
										class="block w-full select-none"
										viewBox="0 0 {VIEW_W} {TRACK_H}"
										role="img"
										aria-label="{track.metric.label} trend chart"
									>
										<!-- Normal range zone -->
										{#if numBand}
											<rect
												x={PAD_L}
												y={numBand.y}
												width={PLOT_W}
												height={numBand.height}
												fill="#10b981"
												fill-opacity="0.11"
											/>
										{/if}

										{#each yTicks(dom.min, dom.max, 4) as tick (tick)}
											{@const ty = yForVal(tick, dom.min, dom.max)}
											<line x1={PAD_L} y1={ty} x2={PAD_L + PLOT_W} y2={ty} stroke="#e2e8f0" stroke-width="1" />
											<text x={PAD_L - 8} y={ty + 3} text-anchor="end" class="fill-[#64748b] font-sans text-[10px]">{tick}</text>
										{/each}

										{#each planMissing as gap (gap.day)}
											{@const gx = xForDayCenter(gap.day)}
											<g
												class="cursor-pointer"
												role="button"
												tabindex="0"
												aria-label="{formatDate(gap.day)} missing: {gap.missingSlots.map((s) => s.label).join(', ')}"
												onmouseenter={() => {
													hoverDay = gap.day;
													hoverEntryId = null;
												}}
												onclick={() => {
													hoverDay = gap.day;
													hoverEntryId = null;
												}}
												onkeydown={(event) => {
													if (event.key === 'Enter' || event.key === ' ') {
														event.preventDefault();
														hoverDay = gap.day;
														hoverEntryId = null;
													}
												}}
											>
												<rect x={gx - 12} y={PAD_T} width="24" height={PLOT_H} fill="transparent" />
												<line x1={gx} y1={PAD_T} x2={gx} y2={PAD_T + PLOT_H} stroke="#f59e0b" stroke-width="1.25" stroke-dasharray="3 3" opacity="0.55" />
												<rect x={gx - 3.5} y={PAD_T + PLOT_H - 7} width="7" height="7" transform="rotate(45 {gx} {PAD_T + PLOT_H - 3.5})" fill="#fef3c7" stroke="#d97706" stroke-width="1.5" />
											</g>
										{/each}

										{#if crosshairX != null}
											<line x1={crosshairX} y1={PAD_T} x2={crosshairX} y2={PAD_T + PLOT_H} stroke="#26487a" stroke-width="1" stroke-dasharray="3 3" opacity="0.7" />
										{/if}

										{#each numSeries as series (series.key)}
											{#if series.points.length > 1}
												{@const path = series.points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
												<path d={path} fill="none" stroke={series.color} stroke-width="1.75" stroke-opacity="0.75" stroke-linecap="round" stroke-linejoin="round" />
											{/if}
										{/each}

										{#each numPoints as pt (pt.entry.id)}
											{@const active = hoverEntryId === pt.entry.id}
											<g
												class="cursor-pointer"
												onmouseenter={() => inspectEntry(pt.entry)}
												onclick={() => inspectEntry(pt.entry)}
												role="button"
												tabindex="0"
												aria-label="{formatDate(pt.entry.recorded_at)} {pt.val} {track.metric.unit ?? ''}"
												onkeydown={(event) => {
													if (event.key === 'Enter' || event.key === ' ') inspectEntry(pt.entry);
												}}
											>
												<circle cx={pt.x} cy={pt.y} r={isMobile ? 16 : 10} fill="transparent" />
												{#if pt.inTarget === false}
													<circle cx={pt.x} cy={pt.y} r={active ? 9.5 : 8} fill="#be123c" fill-opacity="0.16" />
												{/if}
												{#if pt.shape === 1}
													{@const sz = active ? (isMobile ? 10 : 9) : isMobile ? 8.5 : 7}
													<rect
														x={pt.x - sz / 2}
														y={pt.y - sz / 2}
														width={sz}
														height={sz}
														transform="rotate(45 {pt.x} {pt.y})"
														fill={pt.color}
														stroke="white"
														stroke-width="1.2"
													/>
												{:else if pt.shape === 2}
													{@const sz = active ? (isMobile ? 10 : 9) : isMobile ? 8.5 : 7}
													<rect
														x={pt.x - sz / 2}
														y={pt.y - sz / 2}
														width={sz}
														height={sz}
														rx="1"
														fill={pt.color}
														stroke="white"
														stroke-width="1.2"
													/>
												{:else}
													<circle cx={pt.x} cy={pt.y} r={active ? (isMobile ? 6.5 : 5) : isMobile ? 5.5 : 4} fill={pt.color} stroke="white" stroke-width="1.2" />
												{/if}
											</g>
										{/each}

										{#each xTicks as day (day)}
											<text x={xForDayCenter(day)} y={TRACK_H - 6} text-anchor="middle" class="fill-[#64748b] font-sans text-[10px]">
												{shortDayTick(day)}
											</text>
										{/each}

										{#if !numPoints.length}
											<text x={PAD_L + PLOT_W / 2} y={PAD_T + PLOT_H / 2} text-anchor="middle" class="fill-[#94a3b8] text-[12px]">
												No {track.metric.label.toLowerCase()} readings in this window
											</text>
										{/if}
									</svg>
								</div>
							{:else if track.metric.kind === 'scale'}
								{@const baseLo = track.metric.min ?? 0}
								{@const baseHi = track.metric.max ?? 10}
								{@const dom = domainForScale(track.metric, planEntries)}
								{@const scaleBand = normalBandRect(baseLo, track.metric.targetMax, dom)}
								{@const scalePoints = planEntries
									.map((entry) => {
										const val = entry.readings[track.metric.key];
										if (typeof val !== 'number' || !Number.isFinite(val)) return null;
										return {
											entry,
											x: xForEntry(entry),
											y: yForVal(val, dom.min, dom.max),
											val,
											color: severityColor(val, baseLo, baseHi),
											slotColor: slotColorFor(track.plan, entry)
										};
									})
									.filter((p): p is NonNullable<typeof p> => p !== null)}
								{@const scaleSeries = groupPointsByCategory(
									track.plan,
									scalePoints.map((p) => ({ ...p, color: p.slotColor }))
								)}
								{@const baseY = yForVal(dom.min, dom.min, dom.max)}

								<div class="mt-2">
									<svg
										class="block w-full select-none"
										viewBox="0 0 {VIEW_W} {TRACK_H}"
										role="img"
										aria-label="{track.metric.label} rating chart"
									>
										{#if scaleBand}
											<rect x={PAD_L} y={scaleBand.y} width={PLOT_W} height={scaleBand.height} fill="#10b981" fill-opacity="0.09" />
										{/if}

										{#each scaleTicks(dom.min, dom.max) as tick (tick)}
											{@const ty = yForVal(tick, dom.min, dom.max)}
											<line x1={PAD_L} y1={ty} x2={PAD_L + PLOT_W} y2={ty} stroke="#e2e8f0" stroke-width="1" />
											<text x={PAD_L - 8} y={ty + 3} text-anchor="end" class="fill-[#64748b] font-sans text-[10px]">{tick}</text>
										{/each}

										{#each planMissing as gap (gap.day)}
											{@const gx = xForDayCenter(gap.day)}
											<g
												class="cursor-pointer"
												role="button"
												tabindex="0"
												aria-label="{formatDate(gap.day)} missing: {gap.missingSlots.map((s) => s.label).join(', ')}"
												onmouseenter={() => {
													hoverDay = gap.day;
													hoverEntryId = null;
												}}
												onclick={() => {
													hoverDay = gap.day;
													hoverEntryId = null;
												}}
												onkeydown={(event) => {
													if (event.key === 'Enter' || event.key === ' ') {
														event.preventDefault();
														hoverDay = gap.day;
														hoverEntryId = null;
													}
												}}
											>
												<rect x={gx - 12} y={PAD_T} width="24" height={PLOT_H} fill="transparent" />
												<line x1={gx} y1={PAD_T} x2={gx} y2={PAD_T + PLOT_H} stroke="#f59e0b" stroke-width="1.25" stroke-dasharray="3 3" opacity="0.55" />
												<rect x={gx - 3.5} y={PAD_T + PLOT_H - 7} width="7" height="7" transform="rotate(45 {gx} {PAD_T + PLOT_H - 3.5})" fill="#fef3c7" stroke="#d97706" stroke-width="1.5" />
											</g>
										{/each}

										{#if crosshairX != null}
											<line x1={crosshairX} y1={PAD_T} x2={crosshairX} y2={PAD_T + PLOT_H} stroke="#26487a" stroke-width="1" stroke-dasharray="3 3" opacity="0.7" />
										{/if}

										{#each scaleSeries as series (series.key)}
											{#if series.points.length > 1}
												{@const path = series.points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
												<path d={path} fill="none" stroke={series.color} stroke-width="1.6" stroke-opacity="0.65" stroke-linecap="round" stroke-linejoin="round" />
											{/if}
										{/each}

										{#each scalePoints as pt (pt.entry.id)}
											{@const active = hoverEntryId === pt.entry.id}
											<g
												class="cursor-pointer"
												onmouseenter={() => inspectEntry(pt.entry)}
												onclick={() => inspectEntry(pt.entry)}
												role="button"
												tabindex="0"
												aria-label="{formatDate(pt.entry.recorded_at)} {pt.val} of {baseHi}"
												onkeydown={(event) => {
													if (event.key === 'Enter' || event.key === ' ') inspectEntry(pt.entry);
												}}
											>
												<circle cx={pt.x} cy={pt.y} r={isMobile ? 16 : 10} fill="transparent" />
												<line x1={pt.x} y1={baseY} x2={pt.x} y2={pt.y} stroke={pt.color} stroke-width={active ? 4.5 : 3.5} stroke-linecap="round" stroke-opacity="0.75" />
												<circle cx={pt.x} cy={pt.y} r={active ? (isMobile ? 6.5 : 5) : isMobile ? 5.5 : 4} fill={pt.color} stroke="white" stroke-width="1.2" />
											</g>
										{/each}

										{#each xTicks as day (day)}
											<text x={xForDayCenter(day)} y={TRACK_H - 6} text-anchor="middle" class="fill-[#64748b] font-sans text-[10px]">
												{shortDayTick(day)}
											</text>
										{/each}

										{#if !scalePoints.length}
											<text x={PAD_L + PLOT_W / 2} y={PAD_T + PLOT_H / 2} text-anchor="middle" class="fill-[#94a3b8] text-[12px]">
												No ratings logged in this window
											</text>
										{/if}
									</svg>
								</div>
							{:else if track.metric.kind === 'boolean'}
								{@const boolPoints = planEntries
									.map((entry) => {
										const val = entry.readings[track.metric.key];
										if (typeof val !== 'boolean') return null;
										return { entry, x: xForEntry(entry), yes: val };
									})
									.filter((p): p is NonNullable<typeof p> => p !== null)}

								<div class="mt-2">
									<svg
										class="block w-full select-none"
										viewBox="0 0 {VIEW_W} {isMobile ? 84 : 76}"
										role="img"
										aria-label="{track.metric.label} completion strip"
									>
										<line x1={PAD_L} y1="28" x2={PAD_L + PLOT_W} y2="28" stroke="#e2e8f0" stroke-width="1.5" />
										{#each planMissing as gap (gap.day)}
											{@const gx = xForDayCenter(gap.day)}
											<g
												class="cursor-pointer"
												role="button"
												tabindex="0"
												aria-label="{formatDate(gap.day)} missing: {gap.missingSlots.map((s) => s.label).join(', ')}"
												onmouseenter={() => {
													hoverDay = gap.day;
													hoverEntryId = null;
												}}
												onclick={() => {
													hoverDay = gap.day;
													hoverEntryId = null;
												}}
												onkeydown={(event) => {
													if (event.key === 'Enter' || event.key === ' ') {
														event.preventDefault();
														hoverDay = gap.day;
														hoverEntryId = null;
													}
												}}
											>
												<rect x={gx - 12} y="14" width="24" height="28" fill="transparent" />
												<rect
													x={gx - 4.5}
													y="23.5"
													width="9"
													height="9"
													rx="2"
													fill="#fef3c7"
													stroke="#d97706"
													stroke-width="1.25"
													stroke-dasharray="2 1.5"
												/>
											</g>
										{/each}
										{#if crosshairX != null}
											<line x1={crosshairX} y1="6" x2={crosshairX} y2="52" stroke="#26487a" stroke-width="1" stroke-dasharray="3 3" opacity="0.7" />
										{/if}
										{#each boolPoints as pt (pt.entry.id)}
											{@const active = hoverEntryId === pt.entry.id}
											<g
												class="cursor-pointer"
												onmouseenter={() => inspectEntry(pt.entry)}
												onclick={() => inspectEntry(pt.entry)}
												role="button"
												tabindex="0"
												aria-label="{formatDate(pt.entry.recorded_at)} {pt.yes ? (track.metric.yesLabel ?? 'Done') : (track.metric.noLabel ?? 'Skipped')}"
												onkeydown={(event) => {
													if (event.key === 'Enter' || event.key === ' ') inspectEntry(pt.entry);
												}}
											>
												<circle cx={pt.x} cy="28" r={isMobile ? 16 : 11} fill="transparent" />
												<rect
													x={pt.x - (active ? 7 : 6)}
													y={28 - (active ? 7 : 6)}
													width={active ? 14 : 12}
													height={active ? 14 : 12}
													rx="2.5"
													fill={pt.yes ? '#059669' : '#cbd5e1'}
													stroke="white"
													stroke-width="1.5"
												/>
											</g>
										{/each}
										{#each xTicks as day (day)}
											<text x={xForDayCenter(day)} y="68" text-anchor="middle" class="fill-[#64748b] font-sans text-[10px]">
												{shortDayTick(day)}
											</text>
										{/each}
									</svg>
								</div>
							{/if}

							<!-- Compact per-slot averages footer -->
							{#if summary.slotStats.length > 1}
								<div class="mt-2 flex flex-wrap gap-1.5 border-t border-[#F1F5F9] pt-2">
									{#each summary.slotStats as stat (stat.slotId)}
										<span class="inline-flex items-center gap-1.5 rounded-md bg-[#F8FAFC] px-2 py-0.5 text-[11px] text-muted">
											<span class="h-2 w-2 rounded-full" style:background={stat.color}></span>
											<span class="font-medium text-ink">{stat.label}</span>
											<span class="nums">avg {stat.meanText}</span>
											<span class="nums opacity-70">({stat.count})</span>
										</span>
									{/each}
								</div>
							{/if}
						{:else}
							<!-- Check-in Adherence Matrix Track aligned to exact same X-axis -->
							{@const planAllEntries = allWindowEntriesForPlan(track.plan.id)}
							{@const adh = computeAdherence(track.plan, planAllEntries, days, activeToday)}
							{@const shownSlots = selectedSlotKeys.length
								? track.plan.formula.slots.filter((slot) => selectedSlotKeys.includes(slot.label.toLowerCase()))
								: track.plan.formula.slots}
							{@const slotCount = Math.max(1, shownSlots.length)}
							{@const rowH = isMobile ? 24 : 18}
							{@const matrixPadL = isMobile ? 54 : PAD_L}
							{@const matrixW = isMobile && days.length > 10 ? Math.max(VIEW_W, matrixPadL + days.length * 24 + PAD_R) : VIEW_W}
							{@const matrixPlotW = Math.max(160, matrixW - matrixPadL - PAD_R)}
							{@const matrixH = PAD_T + slotCount * rowH + 28}
							{@const cellW = matrixPlotW / Math.max(1, days.length)}

							<div class="flex flex-wrap items-center justify-between gap-2">
								<div>
									<div class="flex items-center gap-2">
										<h3 class="display text-sm font-semibold text-ink">Check-in schedule</h3>
										{#if selectedPlans.length > 1}
											<span class="rounded bg-[#F1F5F9] px-1.5 py-0.5 text-[10px] font-semibold text-muted">{track.plan.title}</span>
										{/if}
									</div>
									<p class="mt-0.5 text-xs text-muted">
										<strong class="nums text-ink">{adh.completed}</strong>
										{#if adh.expected > 0}
											of <strong class="nums text-ink">{adh.expected}</strong> check-ins completed
											{#if adh.rate != null}
												· <strong class="nums {adh.rate >= 75 ? 'text-emerald-700' : adh.rate >= 50 ? 'text-amber-700' : 'text-red-700'}">{adh.rate}%</strong>
											{/if}
										{:else}
											check-ins logged
										{/if}
										<span class="ml-2 inline-flex items-center gap-2 text-[11px]">
											<span class="inline-flex items-center gap-1"><span class="inline-block h-2 w-2 rounded-sm bg-brand"></span>Logged</span>
											<span class="inline-flex items-center gap-1"><span class="inline-block h-2 w-2 rounded-sm border border-amber-500 bg-amber-100"></span>Missing</span>
										</span>
									</p>
								</div>
								{#if visibleTracks.length > 1 && !compact}
									<div class="flex shrink-0 items-center gap-0.5">
										<button
											class="grid h-7 w-7 place-items-center rounded text-muted hover:bg-[#F1F5F9] disabled:opacity-30"
											type="button"
											aria-label="Move check-in schedule up"
											disabled={trackIndex === 0}
											onclick={() => moveTrack(track.id, -1)}
										>
											<span class="material-symbols-outlined text-[16px]">arrow_upward</span>
										</button>
										<button
											class="grid h-7 w-7 place-items-center rounded text-muted hover:bg-[#F1F5F9] disabled:opacity-30"
											type="button"
											aria-label="Move check-in schedule down"
											disabled={isLast}
											onclick={() => moveTrack(track.id, 1)}
										>
											<span class="material-symbols-outlined text-[16px]">arrow_downward</span>
										</button>
									</div>
								{/if}
							</div>

							<div class="mt-2 overflow-x-auto">
								<svg
									class="block select-none"
									style:width="{matrixW > VIEW_W ? `${matrixW}px` : '100%'}"
									viewBox="0 0 {matrixW} {matrixH}"
									role="img"
									aria-label="Check-in adherence grid"
								>
									{#if crosshairX != null && matrixW === VIEW_W}
										<line x1={crosshairX} y1={PAD_T - 4} x2={crosshairX} y2={PAD_T + slotCount * rowH} stroke="#26487a" stroke-width="1" stroke-dasharray="3 3" opacity="0.6" />
									{/if}
									{#each shownSlots as slot, rIdx (slot.id)}
										{@const ry = PAD_T + rIdx * rowH}
										{@const boxH = isMobile ? 16 : 12}
										<text x={matrixPadL - 6} y={ry + boxH / 2 + 5} text-anchor="end" class="fill-[#64748b] font-sans text-[10px] font-medium">
											{slot.label.length > 8 ? `${slot.label.slice(0, 7)}…` : slot.label}
										</text>
										{#each days as day, dIdx (day)}
											{@const done = adh.byDay.get(day)?.has(slot.id) ?? false}
											{@const missed = !done && highlightMissing && isScheduledDay(track.plan, day)}
											{@const cx = matrixPadL + dIdx * cellW + cellW / 2}
											{@const boxW = Math.max(isMobile ? 12 : 4, Math.min(isMobile ? 16 : 13, cellW - 3))}
											<g
												class="cursor-pointer"
												role="button"
												tabindex="0"
												aria-label="{formatDate(day)} {slot.label}: {done ? 'logged' : missed ? 'missing' : 'not scheduled'}"
												onmouseenter={() => {
													hoverDay = day;
													hoverEntryId = null;
												}}
												onclick={() => {
													hoverDay = day;
													hoverEntryId = null;
												}}
												onkeydown={(event) => {
													if (event.key === 'Enter' || event.key === ' ') {
														hoverDay = day;
														hoverEntryId = null;
													}
												}}
											>
												<rect x={cx - cellW / 2} y={ry} width={cellW} height={rowH} fill="transparent" />
												<rect
													x={cx - boxW / 2}
													y={ry + (rowH - boxH) / 2}
													width={boxW}
													height={boxH}
													rx="3"
													fill={done ? slot.color : missed ? '#fef3c7' : '#f1f5f9'}
													stroke={hoverDay === day ? '#16191b' : done ? slot.color : missed ? '#d97706' : '#e2e8f0'}
													stroke-width={hoverDay === day ? '1.5' : '1'}
													stroke-dasharray={missed && hoverDay !== day ? '2 1.5' : undefined}
												/>
												{#if missed}
													<circle cx={cx} cy={ry + rowH / 2} r="1.8" fill="#d97706" />
												{/if}
											</g>
										{/each}
									{/each}
									{#each xTicks as day (day)}
										{@const dIdx = days.indexOf(day)}
										{#if dIdx >= 0}
											<text x={matrixPadL + (dIdx + 0.5) * cellW} y={matrixH - 5} text-anchor="middle" class="fill-[#64748b] font-sans text-[10px]">
												{shortDayTick(day)}
											</text>
										{/if}
									{/each}
								</svg>
							</div>
						{/if}
					</div>
				{/each}
			</div>
		{:else}
			<!-- By Time of Day (Context Comparison) stacked cards -->
			<div class="space-y-3">
				{#each visibleTracks.filter((t) => t.kind === 'metric') as track (track.id)}
					{@const planEntries = entriesForPlan(track.plan.id)}
					{@const summary = summarizeMetric(track.metric, planEntries, track.plan.formula.slots)}
					{@const normalRangeText = normalRangeLabel(track.metric)}

					<article class={embedded ? 'space-y-3 rounded-lg border border-line bg-surface-subtle p-3' : 'card space-y-3'}>
						<div class="flex flex-wrap items-baseline justify-between gap-2">
							<div>
								<h3 class="display text-sm font-semibold text-ink">{track.metric.label}</h3>
								<p class="text-xs text-muted">
									Compared by situation · Overall avg <strong class="nums text-ink">{summary.meanText}</strong>
								</p>
							</div>
							{#if normalRangeText}
								<span class="nums inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
									<span class="h-2 w-2 rounded-xs bg-emerald-500/35 ring-1 ring-emerald-600/40" aria-hidden="true"></span>
									{normalRangeText}
								</span>
							{/if}
						</div>

						{#if summary.slotStats.length}
							{@const allMax = Math.max(
								...summary.slotStats.map((s) => s.maxSys ?? s.maxNum ?? 0),
								1
							)}
							<div class="space-y-2.5">
								{#each summary.slotStats as stat (stat.slotId)}
									<div class="rounded-lg border border-line bg-[#F8FAFC] p-2.5">
										<div class="flex items-baseline justify-between gap-2 text-xs">
											<span class="inline-flex items-center gap-1.5 font-semibold text-ink">
												<span class="h-2.5 w-2.5 rounded-full" style:background={stat.color}></span>
												{stat.label}
												<span class="nums font-normal text-muted">({stat.count} {stat.count === 1 ? 'reading' : 'readings'})</span>
											</span>
											<span class="nums font-bold text-ink">
												{stat.meanText}
												<span class="ml-1 font-normal text-muted">({stat.rangeText})</span>
											</span>
										</div>
										<div class="mt-2 h-2.5 overflow-hidden rounded-full bg-[#E2E8F0]">
											<div
												class="h-full rounded-full transition-all"
												style:background={stat.color}
												style:width="{Math.max(6, Math.min(100, ((stat.meanNum ?? 0) / allMax) * 100))}%"
											></div>
										</div>
									</div>
								{/each}
							</div>
						{:else}
							<p class="text-xs text-muted">Log readings across different times of day to compare them side by side.</p>
						{/if}
					</article>
				{/each}
			</div>
		{/if}

		<!-- Collapsible chronological entry logbook -->
		{#if !compact}
			<div class={embedded ? 'border-t border-line pt-3' : 'card'}>
				<div class="flex items-center justify-between gap-2">
					<div>
						<p class="kicker">Logged readings</p>
						<p class="text-xs text-muted">
							<span class="nums font-semibold text-ink">{reverseEntries.length}</span>
							{reverseEntries.length === 1 ? 'entry' : 'entries'} in this window
						</p>
					</div>
					<button
						class="btn-sm-line"
						type="button"
						onclick={() => (showLog = !showLog)}
					>
						{showLog ? 'Hide logbook' : 'Show logbook'}
					</button>
				</div>

				{#if showLog}
					{#if reverseEntries.length}
						<ul class="mt-3 divide-y divide-line border-t border-line">
							{#each reverseEntries as entry (entry.id)}
								{@const owner = planById(entry.plan_id)}
								{#if owner}
									<li class="flex items-start justify-between gap-3 py-2.5 text-sm">
										<div class="min-w-0">
											<div class="flex flex-wrap items-center gap-1.5">
												<span class="nums text-xs font-semibold text-muted">
													{formatDate(entry.recorded_at)} · {formatTime(entry.recorded_at)}
												</span>
												<span class="inline-flex items-center gap-1 rounded-full border border-line bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-semibold">
													<span class="h-1.5 w-1.5 rounded-full" style:background={slotColorFor(owner, entry)}></span>
													{slotLabelFor(owner, entry)}
												</span>
												{#if selectedPlans.length > 1}
													<span class="text-[11px] text-muted">{owner.title}</span>
												{/if}
											</div>
											<p class="nums mt-1 font-semibold text-ink">{formatEntrySummary(owner.formula, entry.readings)}</p>
											{#if entry.note}
												<p class="mt-0.5 text-xs text-muted">{entry.note}</p>
											{/if}
										</div>
										{#if allowDeleteEntry}
											<form
												method="POST"
												action={deleteAction}
												use:enhance
												onsubmit={handleDeleteEntrySubmit}
											>
												<input type="hidden" name="entry_id" value={entry.id} />
												<button
													class="grid h-8 w-8 shrink-0 place-items-center rounded text-muted hover:bg-danger-soft hover:text-danger-fg pointer-coarse:h-11 pointer-coarse:w-11"
													type="submit"
													aria-label="Remove reading"
												>
													<Icon name="delete_outline" class="text-[16px]" />
												</button>
											</form>
										{/if}
									</li>
								{/if}
							{/each}
						</ul>
					{:else}
						<p class="mt-3 text-sm text-muted">No readings logged in this period yet.</p>
					{/if}
				{/if}
			</div>
		{/if}
	</div>
{/if}

<ConfirmDialog
	bind:open={deleteDialogOpen}
	title="Remove logged reading?"
	description="Remove this logged reading from the chart? This cannot be undone."
	confirmLabel="Remove reading"
	cancelLabel="Keep reading"
	tone="danger"
	onconfirm={confirmDeleteEntry}
	oncancel={() => (pendingDeleteForm = null)}
/>
