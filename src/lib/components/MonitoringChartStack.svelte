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
	let pinnedDay = $state<string | null>(null);
	let hoverEntryId = $state<number | null>(null);
	let pinnedEntryId = $state<number | null>(null);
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

	function hoverEntry(entry: MonitoringEntryRecord) {
		hoverEntryId = entry.id;
		hoverDay = entryIsoDate(entry);
	}

	function unhoverEntry(entry: MonitoringEntryRecord) {
		if (hoverEntryId === entry.id) {
			hoverEntryId = null;
			hoverDay = null;
		}
	}

	function tapEntry(entry: MonitoringEntryRecord) {
		if (pinnedEntryId === entry.id) {
			pinnedEntryId = null;
			hoverEntryId = null;
			hoverDay = null;
			pinnedDay = null;
		} else {
			pinnedEntryId = entry.id;
			pinnedDay = null;
			hoverEntryId = entry.id;
			hoverDay = entryIsoDate(entry);
		}
	}

	function inspectEntry(entry: MonitoringEntryRecord) {
		pinnedEntryId = entry.id;
		pinnedDay = null;
		hoverEntryId = entry.id;
		hoverDay = entryIsoDate(entry);
	}

	function hoverMissingDay(day: string) {
		hoverDay = day;
		hoverEntryId = null;
	}

	function unhoverMissingDay(day: string) {
		if (hoverDay === day && hoverEntryId == null) {
			hoverDay = null;
		}
	}

	function tapMissingDay(day: string) {
		if (pinnedDay === day) {
			pinnedDay = null;
			hoverDay = null;
		} else {
			pinnedDay = day;
			pinnedEntryId = null;
			hoverEntryId = null;
			hoverDay = day;
		}
	}

	function clearHover() {
		pinnedEntryId = null;
		pinnedDay = null;
		hoverEntryId = null;
		hoverDay = null;
	}

	const activeEntryId = $derived(hoverEntryId ?? (hoverDay == null ? pinnedEntryId : null));

	const hoveredEntry = $derived(
		activeEntryId != null ? filteredEntries.find((entry) => entry.id === activeEntryId) ?? null : null
	);

	const activeDay = $derived(hoveredEntry ? entryIsoDate(hoveredEntry) : hoverDay ?? pinnedDay);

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
		if (activeDay) return xForDayCenter(activeDay);
		return null;
	});

	const daySnapshot = $derived.by(() => {
		const day = activeDay;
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

	function tooltipLayout(
		x: number,
		y: number,
		label: string,
		svgW: number,
		svgH: number,
		belowY?: number
	) {
		const fontSize = isMobile ? 11 : 10.5;
		const charW = fontSize * 0.64;
		const padX = 7;
		const dotSpace = 10;
		const w = Math.max(40, Math.ceil(padX * 2 + dotSpace + label.length * charW + 4));
		const h = isMobile ? 23 : 21;
		const margin = 4;
		const aboveBy = y - 10 - h;
		if (aboveBy >= 3) {
			const bx = Math.max(margin, Math.min(svgW - w - margin, x - w / 2));
			const arrowX = Math.max(bx + 6, Math.min(bx + w - 6, x));
			return { bx, by: aboveBy, w, h, fontSize, padX, dotSpace, arrowX, placement: 'above' as const };
		}
		const belowAnchor = belowY ?? y;
		const belowBy = belowAnchor + 10;
		if (belowBy + h <= svgH - 18) {
			const bx = Math.max(margin, Math.min(svgW - w - margin, x - w / 2));
			const arrowX = Math.max(bx + 6, Math.min(bx + w - 6, x));
			return { bx, by: belowBy, w, h, fontSize, padX, dotSpace, arrowX, placement: 'below' as const };
		}
		const sideBx =
			x + 12 + w <= svgW - margin ? x + 12 : Math.max(margin, x - 12 - w);
		const sideBy = Math.max(3, Math.min(svgH - 20 - h, y - h / 2));
		return { bx: sideBx, by: sideBy, w, h, fontSize, padX, dotSpace, arrowX: x, placement: 'side' as const };
	}

	const reverseEntries = $derived([...filteredEntries].reverse());

	function planById(id: number) {
		return plans.find((plan) => plan.id === id);
	}
</script>

{#snippet pointTooltip(
	x: number,
	y: number,
	label: string,
	color: string,
	svgW: number,
	svgH: number,
	belowY?: number
)}
	{@const box = tooltipLayout(x, y, label, svgW, svgH, belowY)}
	<g class="pointer-events-none" aria-hidden="true">
		{#if box.placement === 'above'}
			<polygon
				points="{box.arrowX - 4},{box.by + box.h - 0.5} {box.arrowX + 4},{box.by + box.h - 0.5} {box.arrowX},{box.by + box.h + 4}"
				fill="#0f1f26"
			/>
		{:else if box.placement === 'below'}
			<polygon
				points="{box.arrowX - 4},{box.by + 0.5} {box.arrowX + 4},{box.by + 0.5} {box.arrowX},{box.by - 4}"
				fill="#0f1f26"
			/>
		{/if}
		<rect
			x={box.bx}
			y={box.by}
			width={box.w}
			height={box.h}
			rx="6"
			fill="#0f1f26"
			fill-opacity="0.96"
			stroke="#ffffff"
			stroke-opacity="0.14"
			stroke-width="1"
		/>
		<circle cx={box.bx + box.padX + 2.5} cy={box.by + box.h / 2} r="2.75" fill={color} />
		<text
			x={box.bx + box.padX + box.dotSpace}
			y={box.by + box.h / 2 + box.fontSize * 0.35}
			fill="#ffffff"
			class="font-mono font-semibold"
			style:font-size="{box.fontSize}px"
		>
			{label}
		</text>
	</g>
{/snippet}

{#if !plans.length}
	<div class="card text-sm text-muted">No monitoring plans have been created yet.</div>
{:else}
	<div class="space-y-3" bind:clientWidth={chartWidth}>
		<!-- Top control bar -->
		<div class={embedded ? 'space-y-3 border-t border-line pt-3' : 'card space-y-3'}>
			<div class="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
				<div class="flex flex-wrap gap-2" role="group" aria-label="Time range">
					{#each [['plan', 'Task range'], ['7d', '7 days'], ['14d', '14 days'], ['30d', '30 days'], ['all', 'All']] as [key, label] (key)}
						<button
							class={[
								'inline-flex min-h-9 items-center justify-center rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors motion-reduce:transition-none pointer-coarse:min-h-11',
								range === key
									? 'border-brand bg-brand text-surface'
									: 'border-line bg-surface text-ink-secondary hover:border-line-strong hover:text-ink'
							]}
							type="button"
							aria-pressed={range === key}
							onclick={() => (range = key as TimeRangeKey)}
						>
							{label}
						</button>
					{/each}
				</div>

				<div class="grid grid-cols-2 gap-1 rounded-lg border border-line-strong bg-surface p-0.5 text-xs font-semibold sm:flex sm:w-fit" role="group" aria-label="Visual mode">
					<button
						class={[
							'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 transition-colors motion-reduce:transition-none pointer-coarse:min-h-11',
							viewMode === 'trend' ? 'bg-ink text-surface' : 'text-muted hover:text-ink'
						]}
						type="button"
						aria-pressed={viewMode === 'trend'}
						onclick={() => (viewMode = 'trend')}
					>
						<span class="material-symbols-outlined text-[15px]" aria-hidden="true">stacked_line_chart</span>
						<span class="truncate">Timeline</span>
					</button>
					<button
						class={[
							'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 transition-colors motion-reduce:transition-none pointer-coarse:min-h-11',
							viewMode === 'slots' ? 'bg-ink text-surface' : 'text-muted hover:text-ink'
						]}
						type="button"
						aria-pressed={viewMode === 'slots'}
						onclick={() => (viewMode = 'slots')}
					>
						<span class="material-symbols-outlined text-[15px]" aria-hidden="true">bar_chart</span>
						<span class="truncate">By time</span>
					</button>
				</div>
			</div>

			{#if plans.length > 1 && !compact}
				<div class="border-t border-line pt-2.5">
					<p class="text-xs font-semibold text-muted">Stack plans on the same timeline</p>
					<div class="mt-2 flex flex-wrap gap-2">
						{#each plans as plan (plan.id)}
							{@const active = selectedPlanIds.includes(plan.id)}
							<button
								class={[
									'inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors motion-reduce:transition-none pointer-coarse:min-h-11',
									active
										? 'border-brand bg-brand-soft text-brand'
										: 'border-line bg-surface-subtle text-muted hover:border-line-strong hover:text-ink'
								]}
								type="button"
								aria-pressed={active}
								onclick={() => togglePlan(plan.id)}
							>
								<span class="material-symbols-outlined text-[14px]" aria-hidden="true">{active ? 'layers' : 'add'}</span>
								{plan.title}
							</button>
						{/each}
					</div>
				</div>
			{/if}

			{#if availableSlots.length > 1}
				<div class="space-y-1.5 border-t border-line pt-2.5">
					<div class="flex flex-wrap items-center gap-2">
						<span class="text-xs font-semibold text-muted">Filter situations</span>
						<button
							class={[
								'inline-flex min-h-8 items-center rounded-full border px-3 py-1 text-xs font-semibold transition-colors motion-reduce:transition-none pointer-coarse:min-h-11',
								!selectedSlotKeys.length
									? 'border-ink bg-ink text-surface'
									: 'border-line bg-surface text-muted hover:border-line-strong hover:text-ink'
							]}
							type="button"
							aria-pressed={!selectedSlotKeys.length}
							onclick={() => (selectedSlotKeys = [])}
						>
							All
						</button>
						{#each availableSlots as slot (slot.key)}
							{@const active = selectedSlotKeys.includes(slot.key)}
							<button
								class={[
									'inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors motion-reduce:transition-none pointer-coarse:min-h-11',
									active
										? 'border-brand bg-brand text-surface'
										: 'border-line bg-surface text-ink hover:border-line-strong'
								]}
								type="button"
								aria-pressed={active}
								onclick={() => toggleSlotKey(slot.key)}
							>
								<span class="h-2 w-2 shrink-0 rounded-full" style:background={active ? 'white' : slot.color} aria-hidden="true"></span>
								{slot.label}
							</button>
						{/each}
						{#if selectedSlotKeys.length}
							<button
								class="inline-flex min-h-8 items-center rounded-md px-2 text-xs font-semibold text-brand hover:underline pointer-coarse:min-h-11"
								type="button"
								onclick={() => (selectedSlotKeys = [])}
							>
								Reset
							</button>
						{/if}
					</div>
					{#if selectedSlotKeys.length}
						<p class="text-xs text-muted">
							Showing:
							<strong class="text-ink">
								{availableSlots
									.filter((slot) => selectedSlotKeys.includes(slot.key))
									.map((slot) => slot.label)
									.join(' + ')}
							</strong>
							· Tap more pills to combine.
						</p>
					{:else}
						<p class="text-xs text-muted">Pick one situation or combine several (e.g. Morning + After exercise).</p>
					{/if}
				</div>
			{/if}

			{#if allAvailableTracks.length > 1 && !compact}
				<div class="flex flex-wrap items-center gap-2 border-t border-line pt-2.5">
					<span class="text-xs font-semibold text-muted">Visible tracks</span>
					{#each orderedTracks as track (track.id)}
						{@const shown = !hiddenTrackIds.includes(track.id)}
						<button
							class={[
								'inline-flex min-h-8 items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors motion-reduce:transition-none pointer-coarse:min-h-11',
								shown
									? 'border-brand-tint bg-brand-wash text-brand'
									: 'border-line bg-surface text-muted opacity-70 hover:opacity-100'
							]}
							type="button"
							aria-pressed={shown}
							onclick={() => toggleTrack(track.id)}
						>
							<span aria-hidden="true">{shown ? '✓' : '+'}</span>
							{track.kind === 'metric' ? track.metric.label : 'Check-in schedule'}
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
			<div class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-danger-border bg-danger-soft/85 px-3 py-2 text-xs text-danger-fg" role="status">
				<div class="flex flex-wrap items-center gap-x-2 gap-y-1">
					<span class="inline-flex items-center gap-1 font-semibold">
						<span class="material-symbols-outlined text-[15px]" aria-hidden="true">error_outline</span>
						<span class="nums">{totalMissingSummary.count}</span> missed {totalMissingSummary.count === 1 ? 'check-in' : 'check-ins'} in this window
					</span>
					<span class="text-danger-fg/90">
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
					class="min-h-8 rounded-md border border-danger-border bg-surface px-2.5 py-1 text-xs font-semibold text-danger-fg hover:bg-danger-soft pointer-coarse:min-h-10"
					type="button"
					aria-pressed={highlightMissing}
					onclick={() => (highlightMissing = !highlightMissing)}
				>
					{highlightMissing ? 'Highlights on' : 'Highlight missed'}
				</button>
			</div>
		{/if}

		<!-- Live synchronized hover readout strip -->
		{#if daySnapshot && viewMode === 'trend'}
			<div class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand-tint bg-brand-wash px-3 py-2 text-xs" role="status" aria-live="polite">
				<div class="flex flex-wrap items-center gap-x-3 gap-y-1">
					<span class="nums font-bold text-brand">
						{hoveredEntry
							? `${formatDate(hoveredEntry.recorded_at)} · ${formatTime(hoveredEntry.recorded_at)}`
							: formatDate(daySnapshot.day)}
					</span>
					{#if hoveredEntry}
						{@const owner = planById(hoveredEntry.plan_id)}
						{#if owner}
							<span class="inline-flex items-center gap-1.5 rounded-full bg-surface px-2 py-0.5 font-semibold text-ink">
								<span class="h-2 w-2 rounded-full" style:background={slotColorFor(owner, hoveredEntry)} aria-hidden="true"></span>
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
						<span class="rounded-full border border-danger-border bg-danger-soft px-2 py-0.5 font-semibold text-danger-fg">
							Missed: {daySnapshot.missingLabels.join(', ')}
						</span>
					{/if}
				</div>
				<div class="flex shrink-0 items-center gap-1.5">
					{#if filteredEntries.length > 1}
						<button
							class="grid h-8 w-8 place-items-center rounded border border-brand-tint bg-surface text-ink disabled:opacity-35 pointer-coarse:h-10 pointer-coarse:w-10"
							type="button"
							aria-label="Previous reading"
							disabled={hoveredIndex === 0}
							onclick={() => stepEntry(-1)}
						>
							<span class="material-symbols-outlined text-[16px]" aria-hidden="true">chevron_left</span>
						</button>
						<button
							class="grid h-8 w-8 place-items-center rounded border border-brand-tint bg-surface text-ink disabled:opacity-35 pointer-coarse:h-10 pointer-coarse:w-10"
							type="button"
							aria-label="Next reading"
							disabled={hoveredIndex >= filteredEntries.length - 1}
							onclick={() => stepEntry(1)}
						>
							<span class="material-symbols-outlined text-[16px]" aria-hidden="true">chevron_right</span>
						</button>
					{/if}
					<button class="min-h-8 rounded px-2 py-1 text-xs font-semibold text-muted hover:bg-surface hover:text-ink pointer-coarse:min-h-10" type="button" onclick={clearHover}>Clear</button>
				</div>
			</div>
		{:else if isMobile && viewMode === 'trend' && filteredEntries.length}
			<p class="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-xs text-muted">
				<span>Tap any point on a graph to inspect values.</span>
				<button class="min-h-8 shrink-0 font-semibold text-brand pointer-coarse:min-h-10" type="button" onclick={() => inspectEntry(filteredEntries.at(-1)!)}>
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
									</div>
									<div class="mt-2 grid grid-cols-3 gap-2 rounded-lg border border-line/80 bg-surface-subtle/80 px-2.5 py-1.5 text-xs">
										<div class="min-w-0">
											<span class="block text-[10px] font-semibold uppercase tracking-wide text-muted">Latest</span>
											<strong class="nums block truncate text-ink">{summary.latestText}</strong>
										</div>
										<div class="min-w-0">
											<span class="block text-[10px] font-semibold uppercase tracking-wide text-muted">Average</span>
											<strong class="nums block truncate text-ink">{summary.meanText}</strong>
										</div>
										<div class="min-w-0">
											<span class="block text-[10px] font-semibold uppercase tracking-wide text-muted">Range</span>
											<strong class="nums block truncate text-ink">{summary.rangeText}</strong>
										</div>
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
								{@const bpPoints = planEntries
									.map((entry) => {
										const val = entry.readings[track.metric.key];
										if (!isBpReading(val)) return null;
										return {
											entry,
											x: xForEntry(entry),
											ySys: yForVal(val.sys, dom.min, dom.max),
											yDia: yForVal(val.dia, dom.min, dom.max),
											sys: val.sys,
											dia: val.dia,
											color: slotColorFor(track.plan, entry)
										};
									})
									.filter((p): p is NonNullable<typeof p> => p !== null)}
								{@const bpSeries = groupPointsByCategory(track.plan, bpPoints)}
								{@const activeBp = bpPoints.find((p) => p.entry.id === activeEntryId) ?? null}

								<div class="mt-2 space-y-1.5">
									<div class="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[11px] text-muted">
										<span class="inline-flex items-center gap-1.5">
											<span class="inline-block h-0.5 w-3.5 rounded-full bg-ink-secondary" aria-hidden="true"></span>
											<span class="-ml-1 inline-block h-2 w-2 rounded-full bg-ink-secondary" aria-hidden="true"></span>
											Systolic
										</span>
										<span class="inline-flex items-center gap-1.5">
											<span class="inline-block w-3.5 border-t-[1.5px] border-dashed border-ink-secondary" aria-hidden="true"></span>
											<span class="-ml-1 inline-block h-2 w-2 rounded-full border-[1.5px] border-ink-secondary bg-surface" aria-hidden="true"></span>
											Diastolic
										</span>
									</div>
									<svg
										class="block w-full select-none"
										viewBox="0 0 {VIEW_W} {TRACK_H}"
										role="img"
										aria-label="{track.metric.label} trend chart"
									>
										<!-- Horizontal gridlines & Y ticks -->
										{#each yTicks(dom.min, dom.max, 4) as tick, tickIdx (tick)}
											{@const ty = yForVal(tick, dom.min, dom.max)}
											<line
												x1={PAD_L}
												y1={ty}
												x2={PAD_L + PLOT_W}
												y2={ty}
												stroke={tickIdx === 0 ? '#cbd5e1' : '#e2e8f0'}
												stroke-width="1"
												stroke-dasharray={tickIdx === 0 ? undefined : '2 3'}
											/>
											<text x={PAD_L - 8} y={ty + 3} text-anchor="end" class="fill-[#4c5f68] font-mono text-[10px]">{tick}</text>
										{/each}

										<!-- Missing datapoint gap markers -->
										{#each planMissing as gap (gap.day)}
											{@const gx = xForDayCenter(gap.day)}
											<g
												class="cursor-pointer"
												role="button"
												tabindex="0"
												aria-label="{formatDate(gap.day)} missing: {gap.missingSlots.map((s) => s.label).join(', ')}"
												onmouseenter={() => hoverMissingDay(gap.day)}
												onmouseleave={() => unhoverMissingDay(gap.day)}
												onfocus={() => hoverMissingDay(gap.day)}
												onblur={() => unhoverMissingDay(gap.day)}
												onclick={() => tapMissingDay(gap.day)}
												onkeydown={(event) => {
													if (event.key === 'Enter' || event.key === ' ') {
														event.preventDefault();
														tapMissingDay(gap.day);
													}
												}}
											>
												<rect x={gx - 12} y={PAD_T} width="24" height={PLOT_H} fill="transparent" />
												<line x1={gx} y1={PAD_T} x2={gx} y2={PAD_T + PLOT_H} stroke="#dc2626" stroke-width="1.25" stroke-dasharray="3 3" opacity="0.5" />
												<rect x={gx - 3.5} y={PAD_T + PLOT_H - 7} width="7" height="7" transform="rotate(45 {gx} {PAD_T + PLOT_H - 3.5})" fill="#fee2e2" stroke="#dc2626" stroke-width="1.5" />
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
											{@const active = activeEntryId === pt.entry.id}
											<g
												class="cursor-pointer outline-none"
												onmouseenter={() => hoverEntry(pt.entry)}
												onmouseleave={() => unhoverEntry(pt.entry)}
												onfocus={() => hoverEntry(pt.entry)}
												onblur={() => unhoverEntry(pt.entry)}
												onclick={() => tapEntry(pt.entry)}
												role="button"
												tabindex="0"
												aria-label="{formatDate(pt.entry.recorded_at)} {pt.sys}/{pt.dia} mmHg"
												onkeydown={(event) => {
													if (event.key === 'Enter' || event.key === ' ') {
														event.preventDefault();
														tapEntry(pt.entry);
													}
												}}
											>
												<line x1={pt.x} y1={pt.ySys} x2={pt.x} y2={pt.yDia} stroke="transparent" stroke-width={isMobile ? 24 : 16} />
												<circle cx={pt.x} cy={pt.ySys} r={isMobile ? 16 : 10} fill="transparent" />
												<circle cx={pt.x} cy={pt.yDia} r={isMobile ? 16 : 10} fill="transparent" />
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

										{#if activeBp}
											{@render pointTooltip(
												activeBp.x,
												activeBp.ySys,
												`${activeBp.sys}/${activeBp.dia}${track.metric.unit ? ` ${track.metric.unit}` : ' mmHg'}`,
												activeBp.color,
												VIEW_W,
												TRACK_H,
												activeBp.yDia
											)}
										{/if}
									</svg>
								</div>
							{:else if track.metric.kind === 'number'}
								{@const dom = domainForNumeric(track.metric, planEntries)}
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
											shape: slotShapeIndex(track.plan, entry)
										};
									})
									.filter((p): p is NonNullable<typeof p> => p !== null)}
								{@const numSeries = groupPointsByCategory(track.plan, numPoints)}
								{@const activeNum = numPoints.find((p) => p.entry.id === activeEntryId) ?? null}

								<div class="mt-2">
									<svg
										class="block w-full select-none"
										viewBox="0 0 {VIEW_W} {TRACK_H}"
										role="img"
										aria-label="{track.metric.label} trend chart"
									>
										{#each yTicks(dom.min, dom.max, 4) as tick, tickIdx (tick)}
											{@const ty = yForVal(tick, dom.min, dom.max)}
											<line
												x1={PAD_L}
												y1={ty}
												x2={PAD_L + PLOT_W}
												y2={ty}
												stroke={tickIdx === 0 ? '#cbd5e1' : '#e2e8f0'}
												stroke-width="1"
												stroke-dasharray={tickIdx === 0 ? undefined : '2 3'}
											/>
											<text x={PAD_L - 8} y={ty + 3} text-anchor="end" class="fill-[#4c5f68] font-mono text-[10px]">{tick}</text>
										{/each}

										{#each planMissing as gap (gap.day)}
											{@const gx = xForDayCenter(gap.day)}
											<g
												class="cursor-pointer"
												role="button"
												tabindex="0"
												aria-label="{formatDate(gap.day)} missing: {gap.missingSlots.map((s) => s.label).join(', ')}"
												onmouseenter={() => hoverMissingDay(gap.day)}
												onmouseleave={() => unhoverMissingDay(gap.day)}
												onfocus={() => hoverMissingDay(gap.day)}
												onblur={() => unhoverMissingDay(gap.day)}
												onclick={() => tapMissingDay(gap.day)}
												onkeydown={(event) => {
													if (event.key === 'Enter' || event.key === ' ') {
														event.preventDefault();
														tapMissingDay(gap.day);
													}
												}}
											>
												<rect x={gx - 12} y={PAD_T} width="24" height={PLOT_H} fill="transparent" />
												<line x1={gx} y1={PAD_T} x2={gx} y2={PAD_T + PLOT_H} stroke="#dc2626" stroke-width="1.25" stroke-dasharray="3 3" opacity="0.5" />
												<rect x={gx - 3.5} y={PAD_T + PLOT_H - 7} width="7" height="7" transform="rotate(45 {gx} {PAD_T + PLOT_H - 3.5})" fill="#fee2e2" stroke="#dc2626" stroke-width="1.5" />
											</g>
										{/each}

										{#if crosshairX != null}
											<line x1={crosshairX} y1={PAD_T} x2={crosshairX} y2={PAD_T + PLOT_H} stroke="#26487a" stroke-width="1" stroke-dasharray="3 3" opacity="0.7" />
										{/if}

										{#each numSeries as series (series.key)}
											{#if series.points.length > 1}
												{@const path = series.points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
												{#if numSeries.length === 1}
													{@const firstX = series.points[0].x.toFixed(1)}
													{@const lastX = series.points.at(-1)!.x.toFixed(1)}
													{@const floorY = (PAD_T + PLOT_H).toFixed(1)}
													<path d="{path} L{lastX},{floorY} L{firstX},{floorY} Z" fill={series.color} fill-opacity="0.08" />
												{/if}
												<path d={path} fill="none" stroke={series.color} stroke-width="1.85" stroke-opacity="0.82" stroke-linecap="round" stroke-linejoin="round" />
											{/if}
										{/each}

										{#each numPoints as pt (pt.entry.id)}
											{@const active = activeEntryId === pt.entry.id}
											<g
												class="cursor-pointer outline-none"
												onmouseenter={() => hoverEntry(pt.entry)}
												onmouseleave={() => unhoverEntry(pt.entry)}
												onfocus={() => hoverEntry(pt.entry)}
												onblur={() => unhoverEntry(pt.entry)}
												onclick={() => tapEntry(pt.entry)}
												role="button"
												tabindex="0"
												aria-label="{formatDate(pt.entry.recorded_at)} {pt.val} {track.metric.unit ?? ''}"
												onkeydown={(event) => {
													if (event.key === 'Enter' || event.key === ' ') {
														event.preventDefault();
														tapEntry(pt.entry);
													}
												}}
											>
												<circle cx={pt.x} cy={pt.y} r={isMobile ? 16 : 10} fill="transparent" />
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

										{#if activeNum}
											{@render pointTooltip(
												activeNum.x,
												activeNum.y,
												track.metric.unit ? `${activeNum.val} ${track.metric.unit}` : String(activeNum.val),
												activeNum.color,
												VIEW_W,
												TRACK_H
											)}
										{/if}
									</svg>
								</div>
							{:else if track.metric.kind === 'scale'}
								{@const baseLo = track.metric.min ?? 0}
								{@const baseHi = track.metric.max ?? 10}
								{@const dom = domainForScale(track.metric, planEntries)}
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
								{@const activeScale = scalePoints.find((p) => p.entry.id === activeEntryId) ?? null}
								{@const baseY = yForVal(dom.min, dom.min, dom.max)}

								<div class="mt-2">
									<svg
										class="block w-full select-none"
										viewBox="0 0 {VIEW_W} {TRACK_H}"
										role="img"
										aria-label="{track.metric.label} rating chart"
									>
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
												onmouseenter={() => hoverMissingDay(gap.day)}
												onmouseleave={() => unhoverMissingDay(gap.day)}
												onfocus={() => hoverMissingDay(gap.day)}
												onblur={() => unhoverMissingDay(gap.day)}
												onclick={() => tapMissingDay(gap.day)}
												onkeydown={(event) => {
													if (event.key === 'Enter' || event.key === ' ') {
														event.preventDefault();
														tapMissingDay(gap.day);
													}
												}}
											>
												<rect x={gx - 12} y={PAD_T} width="24" height={PLOT_H} fill="transparent" />
												<line x1={gx} y1={PAD_T} x2={gx} y2={PAD_T + PLOT_H} stroke="#dc2626" stroke-width="1.25" stroke-dasharray="3 3" opacity="0.5" />
												<rect x={gx - 3.5} y={PAD_T + PLOT_H - 7} width="7" height="7" transform="rotate(45 {gx} {PAD_T + PLOT_H - 3.5})" fill="#fee2e2" stroke="#dc2626" stroke-width="1.5" />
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
											{@const active = activeEntryId === pt.entry.id}
											<g
												class="cursor-pointer outline-none"
												onmouseenter={() => hoverEntry(pt.entry)}
												onmouseleave={() => unhoverEntry(pt.entry)}
												onfocus={() => hoverEntry(pt.entry)}
												onblur={() => unhoverEntry(pt.entry)}
												onclick={() => tapEntry(pt.entry)}
												role="button"
												tabindex="0"
												aria-label="{formatDate(pt.entry.recorded_at)} {pt.val} of {baseHi}"
												onkeydown={(event) => {
													if (event.key === 'Enter' || event.key === ' ') {
														event.preventDefault();
														tapEntry(pt.entry);
													}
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

										{#if activeScale}
											{@render pointTooltip(
												activeScale.x,
												activeScale.y,
												`${activeScale.val}/${baseHi}`,
												activeScale.color,
												VIEW_W,
												TRACK_H
											)}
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
								{@const activeBool = boolPoints.find((p) => p.entry.id === activeEntryId) ?? null}
								{@const boolH = isMobile ? 96 : 88}
								{@const boolY = 40}

								<div class="mt-2 space-y-1.5">
									<div class="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[11px] text-muted">
										<span class="inline-flex items-center gap-1.5">
											<span class="inline-grid h-3 w-3 place-items-center rounded-xs bg-[#16a34a] text-[9px] font-bold text-white" aria-hidden="true">✓</span>
											{track.metric.yesLabel ?? 'Taken'}
										</span>
										<span class="inline-flex items-center gap-1.5">
											<span class="inline-grid h-3 w-3 place-items-center rounded-xs border border-[#ca8a04] bg-[#fef08a] text-[9px] font-bold text-[#854d0e]" aria-hidden="true">–</span>
											{track.metric.noLabel ?? 'Skipped'}
										</span>
										<span class="inline-flex items-center gap-1.5">
											<span class="inline-grid h-3 w-3 place-items-center rounded-xs border border-dashed border-[#dc2626] bg-[#fee2e2] text-[9px] font-bold text-[#dc2626]" aria-hidden="true">×</span>
											Missed
										</span>
									</div>
									<svg
										class="block w-full select-none"
										viewBox="0 0 {VIEW_W} {boolH}"
										role="img"
										aria-label="{track.metric.label} completion strip"
									>
										<line x1={PAD_L} y1={boolY} x2={PAD_L + PLOT_W} y2={boolY} stroke="#e2e8f0" stroke-width="1.5" />
										{#each planMissing as gap (gap.day)}
											{@const gx = xForDayCenter(gap.day)}
											<g
												class="cursor-pointer"
												role="button"
												tabindex="0"
												aria-label="{formatDate(gap.day)} missed: {gap.missingSlots.map((s) => s.label).join(', ')}"
												onmouseenter={() => hoverMissingDay(gap.day)}
												onmouseleave={() => unhoverMissingDay(gap.day)}
												onfocus={() => hoverMissingDay(gap.day)}
												onblur={() => unhoverMissingDay(gap.day)}
												onclick={() => tapMissingDay(gap.day)}
												onkeydown={(event) => {
													if (event.key === 'Enter' || event.key === ' ') {
														event.preventDefault();
														tapMissingDay(gap.day);
													}
												}}
											>
												<rect x={gx - 12} y={boolY - 14} width="24" height="28" fill="transparent" />
												<rect
													x={gx - 5.5}
													y={boolY - 5.5}
													width="11"
													height="11"
													rx="2.5"
													fill="#fee2e2"
													stroke="#dc2626"
													stroke-width="1.25"
													stroke-dasharray="2 1.5"
												/>
												<path d="M{gx - 2.5},{boolY - 2.5} L{gx + 2.5},{boolY + 2.5} M{gx + 2.5},{boolY - 2.5} L{gx - 2.5},{boolY + 2.5}" stroke="#dc2626" stroke-width="1.4" stroke-linecap="round" />
											</g>
										{/each}
										{#if crosshairX != null}
											<line x1={crosshairX} y1="18" x2={crosshairX} y2={boolY + 24} stroke="#26487a" stroke-width="1" stroke-dasharray="3 3" opacity="0.7" />
										{/if}
										{#each boolPoints as pt (pt.entry.id)}
											{@const active = activeEntryId === pt.entry.id}
											<g
												class="cursor-pointer outline-none"
												onmouseenter={() => hoverEntry(pt.entry)}
												onmouseleave={() => unhoverEntry(pt.entry)}
												onfocus={() => hoverEntry(pt.entry)}
												onblur={() => unhoverEntry(pt.entry)}
												onclick={() => tapEntry(pt.entry)}
												role="button"
												tabindex="0"
												aria-label="{formatDate(pt.entry.recorded_at)} {pt.yes ? (track.metric.yesLabel ?? 'Taken') : (track.metric.noLabel ?? 'Skipped')}"
												onkeydown={(event) => {
													if (event.key === 'Enter' || event.key === ' ') {
														event.preventDefault();
														tapEntry(pt.entry);
													}
												}}
											>
												<circle cx={pt.x} cy={boolY} r={isMobile ? 18 : 12} fill="transparent" />
												<rect
													x={pt.x - (active ? 7.5 : 6.5)}
													y={boolY - (active ? 7.5 : 6.5)}
													width={active ? 15 : 13}
													height={active ? 15 : 13}
													rx="3"
													fill={pt.yes ? '#16a34a' : '#fef08a'}
													stroke={active ? '#0f1f26' : pt.yes ? '#15803d' : '#ca8a04'}
													stroke-width={active ? '1.75' : '1.25'}
												/>
												{#if pt.yes}
													<path d="M{pt.x - 3},{boolY + 0.2} L{pt.x - 0.8},{boolY + 2.5} L{pt.x + 3.2},{boolY - 2.4}" fill="none" stroke="white" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
												{:else}
													<line x1={pt.x - 3} y1={boolY} x2={pt.x + 3} y2={boolY} stroke="#854d0e" stroke-width="1.75" stroke-linecap="round" />
												{/if}
											</g>
										{/each}
										{#each xTicks as day (day)}
											<text x={xForDayCenter(day)} y={boolH - 8} text-anchor="middle" class="fill-[#4c5f68] font-sans text-[10px]">
												{shortDayTick(day)}
											</text>
										{/each}
										{#if activeBool}
											{@render pointTooltip(
												activeBool.x,
												boolY,
												activeBool.yes ? (track.metric.yesLabel ?? 'Taken') : (track.metric.noLabel ?? 'Skipped'),
												activeBool.yes ? '#16a34a' : '#ca8a04',
												VIEW_W,
												boolH
											)}
										{/if}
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
							{@const adh = computeAdherence(track.plan, planAllEntries, days, activeToday, {
								includeToday: isEveningNow,
								slotKeys: selectedSlotKeys
							})}
							{@const shownSlots = selectedSlotKeys.length
								? track.plan.formula.slots.filter((slot) => selectedSlotKeys.includes(slot.label.toLowerCase()))
								: track.plan.formula.slots}
							{@const slotCount = Math.max(1, shownSlots.length)}
							{@const rowH = isMobile ? 28 : 22}
							{@const matrixPadL = isMobile ? 64 : Math.max(PAD_L, 64)}
							{@const matrixW = isMobile && days.length > 9 ? Math.max(VIEW_W, matrixPadL + days.length * 28 + PAD_R) : VIEW_W}
							{@const matrixPlotW = Math.max(160, matrixW - matrixPadL - PAD_R)}
							{@const matrixH = PAD_T + slotCount * rowH + 28}
							{@const cellW = matrixPlotW / Math.max(1, days.length)}

							<div class="flex flex-wrap items-start justify-between gap-2">
								<div class="min-w-0">
									<div class="flex flex-wrap items-center gap-2">
										<h3 class="display text-sm font-semibold text-ink">Check-in schedule</h3>
										{#if selectedPlans.length > 1}
											<span class="rounded bg-surface-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted">{track.plan.title}</span>
										{/if}
										{#if adh.rate != null}
											<span
												class={[
													'nums rounded-full px-2 py-0.5 text-[11px] font-semibold',
													adh.rate >= 75
														? 'bg-emerald-50 text-emerald-800'
														: adh.rate >= 50
															? 'bg-yellow-100 text-yellow-900'
															: 'bg-red-50 text-red-800'
												]}
											>
												{adh.rate}% taken
											</span>
										{/if}
									</div>
									<p class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
										<span>
											<strong class="nums text-ink">{adh.completed}</strong>
											{#if adh.expected > 0}
												of <strong class="nums text-ink">{adh.expected}</strong> taken
											{:else}
												taken
											{/if}
											{#if adh.skipped > 0}
												· <strong class="nums text-yellow-800">{adh.skipped}</strong> skipped
											{/if}
											{#if adh.missed > 0}
												· <strong class="nums text-red-700">{adh.missed}</strong> missed
											{/if}
										</span>
										<span class="inline-flex flex-wrap items-center gap-2.5 text-[11px]">
											<span class="inline-flex items-center gap-1">
												<span class="inline-grid h-3 w-3 place-items-center rounded-xs bg-[#16a34a] text-[9px] font-bold text-white" aria-hidden="true">✓</span>
												Taken
											</span>
											<span class="inline-flex items-center gap-1">
												<span class="inline-grid h-3 w-3 place-items-center rounded-xs border border-[#ca8a04] bg-[#fef08a] text-[9px] font-bold text-[#854d0e]" aria-hidden="true">–</span>
												Skipped
											</span>
											<span class="inline-flex items-center gap-1">
												<span class="inline-grid h-3 w-3 place-items-center rounded-xs border border-dashed border-[#dc2626] bg-[#fee2e2] text-[9px] font-bold text-[#dc2626]" aria-hidden="true">×</span>
												Missed
											</span>
										</span>
									</p>
								</div>
								{#if visibleTracks.length > 1 && !compact}
									<div class="flex shrink-0 items-center gap-0.5">
										<button
											class="grid h-7 w-7 place-items-center rounded text-muted hover:bg-surface-muted disabled:opacity-30 pointer-coarse:h-10 pointer-coarse:w-10"
											type="button"
											aria-label="Move check-in schedule up"
											disabled={trackIndex === 0}
											onclick={() => moveTrack(track.id, -1)}
										>
											<span class="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_upward</span>
										</button>
										<button
											class="grid h-7 w-7 place-items-center rounded text-muted hover:bg-surface-muted disabled:opacity-30 pointer-coarse:h-10 pointer-coarse:w-10"
											type="button"
											aria-label="Move check-in schedule down"
											disabled={isLast}
											onclick={() => moveTrack(track.id, 1)}
										>
											<span class="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_downward</span>
										</button>
									</div>
								{/if}
							</div>

							<div class="mt-2 overflow-x-auto overscroll-x-contain pb-1">
								<svg
									class="block select-none"
									style:width="{matrixW > VIEW_W ? `${matrixW}px` : '100%'}"
									viewBox="0 0 {matrixW} {matrixH}"
									role="img"
									aria-label="Check-in schedule grid: green taken, yellow skipped, red missed"
								>
									{#if crosshairX != null && matrixW === VIEW_W}
										<line x1={crosshairX} y1={PAD_T - 4} x2={crosshairX} y2={PAD_T + slotCount * rowH} stroke="#26487a" stroke-width="1" stroke-dasharray="3 3" opacity="0.6" />
									{/if}
									{#each shownSlots as slot, rIdx (slot.id)}
										{@const ry = PAD_T + rIdx * rowH}
										{@const boxH = isMobile ? 18 : 14}
										{@const midY = ry + rowH / 2}
										<text x={matrixPadL - 8} y={midY + 3.5} text-anchor="end" class="fill-[#4c5f68] font-sans text-[10px] font-medium">
											{slot.label.length > 10 ? `${slot.label.slice(0, 9)}…` : slot.label}
										</text>
										{#each days as day, dIdx (day)}
											{@const cellStatus = adh.statusByDay.get(day)?.get(slot.id) ?? null}
											{@const taken = cellStatus === 'taken'}
											{@const skipped = cellStatus === 'skipped'}
											{@const missed = !cellStatus && highlightMissing && isScheduledDay(track.plan, day)}
											{@const cx = matrixPadL + dIdx * cellW + cellW / 2}
											{@const boxW = Math.max(isMobile ? 15 : 6, Math.min(isMobile ? 20 : 16, cellW - 3))}
											{@const showGlyph = boxW >= 10}
											<g
												class="cursor-pointer"
												role="button"
												tabindex="0"
												aria-label="{formatDate(day)} {slot.label}: {taken ? 'taken' : skipped ? 'skipped' : missed ? 'missed' : 'not scheduled'}"
												onmouseenter={() => hoverMissingDay(day)}
												onmouseleave={() => unhoverMissingDay(day)}
												onfocus={() => hoverMissingDay(day)}
												onblur={() => unhoverMissingDay(day)}
												onclick={() => tapMissingDay(day)}
												onkeydown={(event) => {
													if (event.key === 'Enter' || event.key === ' ') {
														event.preventDefault();
														tapMissingDay(day);
													}
												}}
											>
												<rect x={cx - cellW / 2} y={ry} width={cellW} height={rowH} fill="transparent" />
												<rect
													x={cx - boxW / 2}
													y={ry + (rowH - boxH) / 2}
													width={boxW}
													height={boxH}
													rx="3.5"
													fill={taken ? '#16a34a' : skipped ? '#fef08a' : missed ? '#fee2e2' : '#f1f5f9'}
													stroke={activeDay === day ? '#0f1f26' : taken ? '#15803d' : skipped ? '#ca8a04' : missed ? '#dc2626' : '#e2e8f0'}
													stroke-width={activeDay === day ? '1.6' : '1.1'}
													stroke-dasharray={missed && activeDay !== day ? '2.5 1.5' : undefined}
												/>
												{#if taken && showGlyph}
													<path
														d="M{cx - 3},{midY + 0.2} L{cx - 0.8},{midY + 2.4} L{cx + 3.2},{midY - 2.3}"
														fill="none"
														stroke="white"
														stroke-width="1.5"
														stroke-linecap="round"
														stroke-linejoin="round"
													/>
												{:else if skipped && showGlyph}
													<line
														x1={cx - 3}
														y1={midY}
														x2={cx + 3}
														y2={midY}
														stroke="#854d0e"
														stroke-width="1.75"
														stroke-linecap="round"
													/>
												{:else if missed && showGlyph}
													<path
														d="M{cx - 2.4},{midY - 2.4} L{cx + 2.4},{midY + 2.4} M{cx + 2.4},{midY - 2.4} L{cx - 2.4},{midY + 2.4}"
														stroke="#dc2626"
														stroke-width="1.4"
														stroke-linecap="round"
													/>
												{:else if missed}
													<circle cx={cx} cy={midY} r="1.8" fill="#dc2626" />
												{/if}
											</g>
										{/each}
									{/each}
									{#each xTicks as day (day)}
										{@const dIdx = days.indexOf(day)}
										{#if dIdx >= 0}
											<text x={matrixPadL + (dIdx + 0.5) * cellW} y={matrixH - 5} text-anchor="middle" class="fill-[#4c5f68] font-sans text-[10px]">
												{shortDayTick(day)}
											</text>
										{/if}
									{/each}
								</svg>
							</div>
							{#if matrixW > VIEW_W}
								<p class="mt-1 text-[11px] text-muted">Swipe horizontally to inspect all {days.length} days.</p>
							{/if}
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

					<article class={embedded ? 'space-y-3 rounded-lg border border-line bg-surface-subtle p-3' : 'card space-y-3'}>
						<div class="flex flex-wrap items-baseline justify-between gap-2">
							<div>
								<h3 class="display text-sm font-semibold text-ink">{track.metric.label}</h3>
								<p class="text-xs text-muted">
									Compared by situation · Overall avg <strong class="nums text-ink">{summary.meanText}</strong>
								</p>
							</div>
						</div>

						{#if summary.slotStats.length}
							{@const rawMins = summary.slotStats.map((s) => s.minDia ?? s.minNum ?? 0)}
							{@const rawMaxs = summary.slotStats.map((s) => s.maxSys ?? s.maxNum ?? 0)}
							{@const scaleMin = Math.max(0, Math.floor(Math.min(...rawMins) * 0.92))}
							{@const scaleMax = Math.max(scaleMin + 1, Math.ceil(Math.max(...rawMaxs) * 1.05))}
							{@const scaleSpan = Math.max(1, scaleMax - scaleMin)}
							<div class="space-y-2.5">
								{#each summary.slotStats as stat (stat.slotId)}
									{@const loVal = stat.minNum ?? stat.meanNum ?? scaleMin}
									{@const hiVal = stat.maxNum ?? stat.meanNum ?? scaleMax}
									{@const meanVal = stat.meanNum ?? loVal}
									{@const leftPct = Math.max(0, Math.min(96, ((loVal - scaleMin) / scaleSpan) * 100))}
									{@const rightPct = Math.max(leftPct + 4, Math.min(100, ((hiVal - scaleMin) / scaleSpan) * 100))}
									{@const meanPct = Math.max(2, Math.min(98, ((meanVal - scaleMin) / scaleSpan) * 100))}
									<div class="rounded-lg border border-line bg-surface-subtle p-2.5">
										<div class="flex flex-wrap items-baseline justify-between gap-2 text-xs">
											<span class="inline-flex items-center gap-1.5 font-semibold text-ink">
												<span class="h-2.5 w-2.5 shrink-0 rounded-full" style:background={stat.color} aria-hidden="true"></span>
												{stat.label}
												<span class="nums font-normal text-muted">({stat.count} {stat.count === 1 ? 'reading' : 'readings'})</span>
											</span>
											<span class="nums font-bold text-ink">
												avg {stat.meanText}
												<span class="ml-1 font-normal text-muted">({stat.rangeText})</span>
											</span>
										</div>
										<div class="relative mt-2.5 h-3 rounded-full bg-surface-muted" aria-hidden="true">
											<div
												class="absolute top-0.5 bottom-0.5 rounded-full transition-all motion-reduce:transition-none"
												style:left="{leftPct}%"
												style:width="{Math.max(4, rightPct - leftPct)}%"
												style:background={stat.color}
												style:opacity="0.32"
											></div>
											<div
												class="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface shadow-xs transition-all motion-reduce:transition-none"
												style:left="{meanPct}%"
												style:background={stat.color}
											></div>
										</div>
										<div class="nums mt-1 flex justify-between text-[10px] text-muted">
											<span>{scaleMin}{track.metric.unit ? ` ${track.metric.unit}` : ''}</span>
											<span>{scaleMax}{track.metric.unit ? ` ${track.metric.unit}` : ''}</span>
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
