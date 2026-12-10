<script lang="ts">
	import { formatDate } from '#lib/format';
	import {
		CALENDAR_CATEGORY_META,
		type CalendarCategory,
		type CalendarEvent
	} from '#lib/care-calendar';

	let {
		events,
		today,
		title = '',
		subtitle = '',
		showFilters = false
	}: {
		events: CalendarEvent[];
		today: string;
		title?: string;
		subtitle?: string;
		showFilters?: boolean;
	} = $props();

	const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

	function parseIso(iso: string) {
		const [y, m, d] = iso.split('-').map(Number);
		return { y: y || 2026, m: m || 1, d: d || 1 };
	}

	function toIso(y: number, m: number, d: number) {
		const dt = new Date(y, m - 1, d);
		return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
	}

	let monthOverride = $state<{ y: number; m: number } | null>(null);
	let pickedDay = $state<string | null>(null);
	let activeCategories = $state<CalendarCategory[]>([]);

	const currentMonth = $derived.by(() => {
		if (monthOverride) return monthOverride;
		const parsed = parseIso(today);
		return { y: parsed.y, m: parsed.m };
	});

	const selectedDay = $derived(pickedDay ?? today);

	const availableCategories = $derived.by(() => {
		const counts: Partial<Record<CalendarCategory, number>> = {};
		const order: CalendarCategory[] = [];
		for (const ev of events) {
			if (counts[ev.category] == null) order.push(ev.category);
			counts[ev.category] = (counts[ev.category] ?? 0) + 1;
		}
		return order.map((id) => ({
			id,
			label: CALENDAR_CATEGORY_META[id].label,
			color: CALENDAR_CATEGORY_META[id].color,
			count: counts[id] ?? 0
		}));
	});

	const filteredEvents = $derived(
		!showFilters || !activeCategories.length
			? events
			: events.filter((ev) => activeCategories.includes(ev.category))
	);

	function toggleCategory(id: CalendarCategory) {
		const next = activeCategories.includes(id)
			? activeCategories.filter((item) => item !== id)
			: [...activeCategories, id];
		activeCategories = next.length >= availableCategories.length ? [] : next;
	}

	const monthLabel = $derived(
		new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(
			new Date(currentMonth.y, currentMonth.m - 1, 1)
		)
	);

	const gridDays = $derived.by(() => {
		const first = new Date(currentMonth.y, currentMonth.m - 1, 1);
		const startWeekday = first.getDay();
		const daysInMonth = new Date(currentMonth.y, currentMonth.m, 0).getDate();
		const totalCells = Math.ceil((startWeekday + daysInMonth) / 7) * 7;
		const cells: { iso: string; day: number; inMonth: boolean }[] = [];
		for (let i = 0; i < totalCells; i += 1) {
			const offset = i - startWeekday + 1;
			const dt = new Date(currentMonth.y, currentMonth.m - 1, offset);
			cells.push({
				iso: toIso(dt.getFullYear(), dt.getMonth() + 1, dt.getDate()),
				day: dt.getDate(),
				inMonth: dt.getMonth() === currentMonth.m - 1
			});
		}
		return cells;
	});

	function eventsOnDay(dayIso: string) {
		return filteredEvents.filter((ev) => ev.startDate <= dayIso && ev.endDate >= dayIso);
	}

	const dayEventsMap = $derived.by(() => {
		const record: Record<string, CalendarEvent[]> = {};
		for (const cell of gridDays) {
			const list = eventsOnDay(cell.iso);
			if (list.length) record[cell.iso] = list;
		}
		return record;
	});

	const selectedDayEvents = $derived(eventsOnDay(selectedDay));
	const selectedRanges = $derived(selectedDayEvents.filter((ev) => ev.isRange));
	const selectedSingleEvents = $derived(selectedDayEvents.filter((ev) => !ev.isRange));

	const activeMonthDays = $derived(
		gridDays.filter((cell) => cell.inMonth && (dayEventsMap[cell.iso]?.length ?? 0) > 0)
	);

	function shiftMonth(delta: number) {
		const dt = new Date(currentMonth.y, currentMonth.m - 1 + delta, 1);
		monthOverride = { y: dt.getFullYear(), m: dt.getMonth() + 1 };
	}

	function jumpToday() {
		const parsed = parseIso(today);
		monthOverride = { y: parsed.y, m: parsed.m };
		pickedDay = today;
	}

	function selectDay(iso: string) {
		pickedDay = iso;
		const parsed = parseIso(iso);
		if (parsed.y !== currentMonth.y || parsed.m !== currentMonth.m) {
			monthOverride = { y: parsed.y, m: parsed.m };
		}
	}

	function shiftSelectedDay(delta: number) {
		const parsed = parseIso(selectedDay);
		const next = toIso(parsed.y, parsed.m, parsed.d + delta);
		selectDay(next);
	}

	function selectedHeading(iso: string) {
		const parsed = parseIso(iso);
		return new Intl.DateTimeFormat('en-US', {
			weekday: 'short',
			month: 'short',
			day: 'numeric',
			year: 'numeric'
		}).format(new Date(parsed.y, parsed.m - 1, parsed.d));
	}

	function rangeSummary(ev: CalendarEvent) {
		if (!ev.isRange) return formatDate(ev.startDate);
		if (ev.ongoing) return `From ${formatDate(ev.startDate)} · Ongoing`;
		return `${formatDate(ev.startDate)} – ${formatDate(ev.endDate)}`;
	}
</script>

<div class="overflow-hidden rounded-lg border border-line bg-white">
	<div class="p-3 sm:p-4">
		<!-- Clean single-row month bar -->
		<div class="flex flex-wrap items-center justify-between gap-2">
			<div class="min-w-0">
				<h2 class="display text-base font-semibold text-ink">{monthLabel}</h2>
				{#if title || subtitle}
					<p class="mt-0.5 text-xs text-muted">{subtitle || title}</p>
				{/if}
			</div>
			<div class="flex items-center gap-1">
				<button
					class="grid h-8 w-8 place-items-center rounded-md border border-line bg-white text-ink hover:border-brand hover:text-brand"
					type="button"
					aria-label="Previous month"
					onclick={() => shiftMonth(-1)}
				>
					<span class="material-symbols-outlined text-[18px]">chevron_left</span>
				</button>
				<button class="btn-sm-line" type="button" onclick={jumpToday}>Today</button>
				<button
					class="grid h-8 w-8 place-items-center rounded-md border border-line bg-white text-ink hover:border-brand hover:text-brand"
					type="button"
					aria-label="Next month"
					onclick={() => shiftMonth(1)}
				>
					<span class="material-symbols-outlined text-[18px]">chevron_right</span>
				</button>
			</div>
		</div>

		<!-- Optional internal category filter cards (standardized grid + multiselect) -->
		{#if showFilters && availableCategories.length > 1}
			<div class="mt-3 space-y-2">
				<div class="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4" role="group" aria-label="Filter calendar">
					<button
						class={[
							'flex h-10 w-full items-center justify-between gap-2 rounded-lg border px-2.5 text-left text-xs font-semibold transition-colors motion-reduce:transition-none pointer-coarse:h-11',
							activeCategories.length === 0
								? 'border-brand bg-brand text-surface'
								: 'border-line bg-surface text-muted hover:border-line-strong hover:text-ink'
						]}
						type="button"
						aria-pressed={activeCategories.length === 0}
						onclick={() => (activeCategories = [])}
					>
						<span class="truncate">All</span>
						<span class="nums shrink-0 opacity-80">{events.length}</span>
					</button>
					{#each availableCategories as cat (cat.id)}
						{@const active = activeCategories.includes(cat.id)}
						<button
							class={[
								'flex h-10 w-full items-center justify-between gap-1.5 rounded-lg border px-2.5 text-left text-xs font-semibold transition-colors motion-reduce:transition-none pointer-coarse:h-11',
								active
									? 'border-brand bg-brand text-surface'
									: 'border-line bg-surface text-ink hover:border-line-strong'
							]}
							type="button"
							aria-pressed={active}
							onclick={() => toggleCategory(cat.id)}
						>
							<span class="flex min-w-0 items-center gap-1.5">
								<span class="h-2 w-2 shrink-0 rounded-full" style:background={active ? 'white' : cat.color} aria-hidden="true"></span>
								<span class="truncate">{cat.label}</span>
							</span>
							<span class="nums shrink-0 opacity-80">{cat.count}</span>
						</button>
					{/each}
				</div>
				{#if activeCategories.length}
					<div class="flex items-center justify-between gap-2 text-xs text-muted">
						<span>
							Filtering <strong class="nums text-ink">{activeCategories.length}</strong> {activeCategories.length === 1 ? 'category' : 'categories'}
						</span>
						<button
							class="font-semibold text-brand hover:underline"
							type="button"
							onclick={() => (activeCategories = [])}
						>
							Reset filters
						</button>
					</div>
				{/if}
			</div>
		{/if}

		<!-- Weekday Header -->
		<div class="mt-3 grid grid-cols-7 pb-1.5 text-center">
			{#each WEEKDAYS as dayName (dayName)}
				<p class="kicker !text-[10px]">{dayName}</p>
			{/each}
		</div>

		<!-- Responsive Month Grid -->
		<div class="grid grid-cols-7 gap-1">
			{#each gridDays as cell (cell.iso)}
				{@const list = dayEventsMap[cell.iso] ?? []}
				{@const ranges = list.filter((ev) => ev.isRange)}
				{@const singles = list.filter((ev) => !ev.isRange)}
				{@const isToday = cell.iso === today}
				{@const isSelected = cell.iso === selectedDay}
				<button
					type="button"
					onclick={() => selectDay(cell.iso)}
					aria-label="{formatDate(cell.iso)}, {list.length} {list.length === 1 ? 'item' : 'items'}"
					aria-pressed={isSelected}
					class="flex min-h-[3.1rem] flex-col rounded-md border p-1 text-left transition sm:min-h-[4.75rem] sm:p-1.5 {isSelected
						? 'border-brand bg-brand-wash ring-1 ring-brand'
						: isToday
							? 'border-brand/50 bg-white'
							: cell.inMonth
								? 'border-line/80 bg-white hover:border-line-strong'
								: 'border-transparent bg-canvas/50 text-muted/60'}"
				>
					<div class="flex items-center justify-between gap-1">
						<span
							class="nums grid h-5 w-5 place-items-center rounded-full text-[11px] font-semibold {isSelected
								? 'bg-brand text-white'
								: isToday
									? 'bg-brand-soft text-brand'
									: cell.inMonth
										? 'text-ink'
										: 'text-muted/60'}"
						>
							{cell.day}
						</span>
						{#if list.length > 0}
							<span class="nums text-[9px] font-semibold text-muted sm:hidden">{list.length}</span>
						{/if}
					</div>

					{#if list.length > 0}
						<!-- Mobile compact bars + dots -->
						<div class="mt-1 flex flex-col gap-0.5 sm:hidden">
							{#each ranges.slice(0, 2) as ev (ev.id)}
								<span class="block h-1 w-full rounded-full" style:background={ev.color}></span>
							{/each}
							{#if singles.length > 0}
								<div class="mt-0.5 flex flex-wrap gap-0.5">
									{#each singles.slice(0, 4) as ev (ev.id)}
										<span class="h-1.5 w-1.5 rounded-full" style:background={ev.color}></span>
									{/each}
								</div>
							{/if}
						</div>

						<!-- Desktop labeled pills -->
						<div class="mt-1 hidden flex-col gap-0.5 sm:flex">
							{#each list.slice(0, 3) as ev (ev.id)}
								<span
									class="block truncate rounded px-1 py-0.5 text-[10px] leading-tight font-medium text-white"
									style:background={ev.color}
								>
									{ev.title}
								</span>
							{/each}
							{#if list.length > 3}
								<span class="nums px-1 text-[10px] font-semibold text-muted">+{list.length - 3}</span>
							{/if}
						</div>
					{/if}
				</button>
			{/each}
		</div>
	</div>

	<!-- Integrated Selected Day Panel -->
	<div class="border-t border-line bg-canvas/45 p-3 sm:p-4">
		<div class="flex items-center justify-between gap-2">
			<h3 class="display text-sm font-semibold text-ink">{selectedHeading(selectedDay)}</h3>
			<div class="flex shrink-0 items-center gap-1">
				<button
					class="grid h-7 w-7 place-items-center rounded-md border border-line bg-white text-ink hover:border-brand"
					type="button"
					aria-label="Previous day"
					onclick={() => shiftSelectedDay(-1)}
				>
					<span class="material-symbols-outlined text-[16px]">chevron_left</span>
				</button>
				<button
					class="grid h-7 w-7 place-items-center rounded-md border border-line bg-white text-ink hover:border-brand"
					type="button"
					aria-label="Next day"
					onclick={() => shiftSelectedDay(1)}
				>
					<span class="material-symbols-outlined text-[16px]">chevron_right</span>
				</button>
			</div>
		</div>

		{#if selectedDayEvents.length}
			<ul class="mt-2.5 space-y-2">
				{#each [...selectedRanges, ...selectedSingleEvents] as ev (ev.id)}
					<li class="rounded-md border border-line bg-white p-2.5 text-sm">
						<div class="flex items-start justify-between gap-2">
							<div class="flex min-w-0 items-start gap-2">
								<span class="mt-1.5 h-2 w-2 shrink-0 rounded-full" style:background={ev.color}></span>
								<div class="min-w-0">
									<p class="font-semibold text-ink">
										{ev.title}{#if ev.subtitle} <span class="font-normal text-muted">· {ev.subtitle}</span>{/if}
									</p>
									{#if ev.isRange}
										<p class="nums mt-0.5 text-xs text-brand">{rangeSummary(ev)}</p>
									{:else if ev.timeLabel}
										<p class="nums mt-0.5 text-xs text-muted">{ev.timeLabel}</p>
									{/if}
								</div>
							</div>
							<span class="shrink-0 rounded-full border border-line bg-canvas px-2 py-0.5 text-[11px] font-semibold text-ink">
								{ev.categoryLabel}
							</span>
						</div>
						{#if ev.where}
							<p class="mt-1 text-xs text-muted">{ev.where}</p>
						{/if}
						{#if ev.detail}
							<p class="mt-0.5 text-xs text-ink">{ev.detail}</p>
						{/if}
						{#if ev.href}
							<a class="btn-sm-line mt-2" href={ev.href}>Open</a>
						{/if}
					</li>
				{/each}
			</ul>
		{:else}
			<div class="mt-2 text-xs text-muted">
				<p>No entries on {formatDate(selectedDay)}.</p>
				{#if activeMonthDays.length}
					<div class="mt-2 flex flex-wrap gap-1.5">
						{#each activeMonthDays.slice(0, 6) as cell (cell.iso)}
							<button
								class="nums rounded-full border border-line bg-white px-2.5 py-0.5 text-xs font-semibold text-brand hover:border-brand"
								type="button"
								onclick={() => selectDay(cell.iso)}
							>
								{formatDate(cell.iso).split(',')[0]}
							</button>
						{/each}
					</div>
				{/if}
			</div>
		{/if}
	</div>
</div>
