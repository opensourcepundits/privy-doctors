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
		title = 'Calendar',
		subtitle = 'Medicines, treatments, and dated items across your record.'
	}: {
		events: CalendarEvent[];
		today: string;
		title?: string;
		subtitle?: string;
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
	let activeCategory = $state<CalendarCategory | 'all'>('all');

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
		activeCategory === 'all' ? events : events.filter((ev) => ev.category === activeCategory)
	);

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

	const monthStartIso = $derived(toIso(currentMonth.y, currentMonth.m, 1));
	const monthEndIso = $derived(
		toIso(currentMonth.y, currentMonth.m, new Date(currentMonth.y, currentMonth.m, 0).getDate())
	);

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

	const monthEventsCount = $derived(
		filteredEvents.filter((ev) => ev.startDate <= monthEndIso && ev.endDate >= monthStartIso).length
	);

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
			weekday: 'long',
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

<div class="space-y-4">
	<div class="card space-y-3">
		<!-- Header & Month Navigation -->
		<div class="flex flex-wrap items-center justify-between gap-2">
			<div class="min-w-0">
				<p class="kicker">{title}</p>
				<p class="mt-0.5 text-xs text-muted">{subtitle}</p>
			</div>
			<div class="flex items-center gap-1.5">
				<button
					class="grid h-9 w-9 place-items-center rounded-md border border-line bg-white text-ink hover:border-brand hover:text-brand"
					type="button"
					aria-label="Previous month"
					onclick={() => shiftMonth(-1)}
				>
					<span class="material-symbols-outlined text-[20px]">chevron_left</span>
				</button>
				<p class="display min-w-[9.5rem] text-center text-sm font-semibold text-ink">{monthLabel}</p>
				<button
					class="grid h-9 w-9 place-items-center rounded-md border border-line bg-white text-ink hover:border-brand hover:text-brand"
					type="button"
					aria-label="Next month"
					onclick={() => shiftMonth(1)}
				>
					<span class="material-symbols-outlined text-[20px]">chevron_right</span>
				</button>
				<button class="btn-sm-line" type="button" onclick={jumpToday}>Today</button>
			</div>
		</div>

		<!-- Category Filter Pills -->
		{#if availableCategories.length > 1}
			<div class="flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label="Filter calendar">
				<button
					class="shrink-0 rounded-full border px-3 py-1 text-xs font-semibold {activeCategory === 'all'
						? 'border-brand bg-brand text-white'
						: 'border-line bg-white text-muted'}"
					type="button"
					onclick={() => (activeCategory = 'all')}
				>
					All ({events.length})
				</button>
				{#each availableCategories as cat (cat.id)}
					<button
						class="inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold {activeCategory === cat.id
							? 'border-brand bg-brand-soft text-brand'
							: 'border-line bg-white text-ink'}"
						type="button"
						onclick={() => (activeCategory = activeCategory === cat.id ? 'all' : cat.id)}
					>
						<span class="h-2 w-2 rounded-full" style:background={cat.color}></span>
						{cat.label}
						<span class="nums opacity-70">{cat.count}</span>
					</button>
				{/each}
			</div>
		{/if}

		<!-- Weekday Header -->
		<div class="grid grid-cols-7 border-b border-line pb-1.5 text-center">
			{#each WEEKDAYS as dayName (dayName)}
				<p class="kicker !text-[10px]">{dayName}</p>
			{/each}
		</div>

		<!-- Responsive Month Grid -->
		<div class="grid grid-cols-7 gap-1 sm:gap-1.5">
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
					class="flex min-h-[3.5rem] flex-col rounded-lg border p-1 text-left transition sm:min-h-[5.5rem] sm:p-1.5 {isSelected
						? 'border-brand bg-brand-wash ring-1 ring-brand'
						: isToday
							? 'border-brand/60 bg-white'
							: cell.inMonth
								? 'border-line bg-white hover:border-line-strong'
								: 'border-transparent bg-canvas/60 text-muted/60'}"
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

					<!-- Mobile compact range bars + event dots -->
					{#if list.length > 0}
						<div class="mt-1 flex flex-col gap-0.5 sm:hidden">
							{#each ranges.slice(0, 2) as ev (ev.id)}
								<span
									class="block h-1 w-full rounded-full"
									style:background={ev.color}
								></span>
							{/each}
							{#if singles.length > 0}
								<div class="mt-0.5 flex flex-wrap gap-0.5">
									{#each singles.slice(0, 4) as ev (ev.id)}
										<span class="h-1.5 w-1.5 rounded-full" style:background={ev.color}></span>
									{/each}
								</div>
							{/if}
						</div>

						<!-- Desktop / tablet labeled pills -->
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
								<span class="nums px-1 text-[10px] font-semibold text-muted">+{list.length - 3} more</span>
							{/if}
						</div>
					{/if}
				</button>
			{/each}
		</div>

		<p class="text-xs text-muted">
			<strong class="nums text-ink">{monthEventsCount}</strong>
			{monthEventsCount === 1 ? 'item' : 'items'} in {monthLabel}. Tap any day to see medicines, treatments, and events.
		</p>
	</div>

	<!-- Selected Day Detail Agenda -->
	<div class="card space-y-3">
		<div class="flex items-center justify-between gap-2">
			<div class="min-w-0">
				<p class="kicker">Selected day</p>
				<h3 class="display text-base font-semibold text-ink">{selectedHeading(selectedDay)}</h3>
			</div>
			<div class="flex shrink-0 items-center gap-1">
				<button
					class="grid h-8 w-8 place-items-center rounded-md border border-line bg-white text-ink hover:border-brand"
					type="button"
					aria-label="Previous day"
					onclick={() => shiftSelectedDay(-1)}
				>
					<span class="material-symbols-outlined text-[18px]">chevron_left</span>
				</button>
				<button
					class="grid h-8 w-8 place-items-center rounded-md border border-line bg-white text-ink hover:border-brand"
					type="button"
					aria-label="Next day"
					onclick={() => shiftSelectedDay(1)}
				>
					<span class="material-symbols-outlined text-[18px]">chevron_right</span>
				</button>
			</div>
		</div>

		{#if selectedDayEvents.length}
			{#if selectedRanges.length}
				<div class="space-y-2">
					<p class="text-xs font-semibold text-muted">Active medicines, treatments &amp; ranges</p>
					<ul class="space-y-2">
						{#each selectedRanges as ev (ev.id)}
							<li class="rounded-lg border border-line bg-canvas/50 p-3 text-sm">
								<div class="flex items-start justify-between gap-2">
									<div class="flex min-w-0 items-start gap-2">
										<span class="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" style:background={ev.color}></span>
										<div class="min-w-0">
											<p class="font-semibold text-ink">
												{ev.title}{#if ev.subtitle} <span class="font-normal text-muted">· {ev.subtitle}</span>{/if}
											</p>
											<p class="nums mt-0.5 text-xs text-brand">{rangeSummary(ev)}</p>
										</div>
									</div>
									<span class="shrink-0 rounded-full border border-line bg-white px-2 py-0.5 text-[11px] font-semibold text-ink">
										{ev.categoryLabel}
									</span>
								</div>
								{#if ev.where}
									<p class="mt-1.5 text-xs text-muted">Where: <span class="font-medium text-ink">{ev.where}</span></p>
								{/if}
								{#if ev.detail}
									<p class="mt-1 text-xs text-ink">{ev.detail}</p>
								{/if}
								{#if ev.href}
									<a class="btn-sm-line mt-2" href={ev.href}>Open details</a>
								{/if}
							</li>
						{/each}
					</ul>
				</div>
			{/if}

			{#if selectedSingleEvents.length}
				<div class="space-y-2">
					<p class="text-xs font-semibold text-muted">Logged on this day</p>
					<ul class="space-y-2">
						{#each selectedSingleEvents as ev (ev.id)}
							<li class="rounded-lg border border-line bg-white p-3 text-sm">
								<div class="flex items-start justify-between gap-2">
									<div class="flex min-w-0 items-start gap-2">
										<span class="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" style:background={ev.color}></span>
										<div class="min-w-0">
											<p class="font-semibold text-ink">
												{ev.title}{#if ev.subtitle} <span class="font-normal text-muted">· {ev.subtitle}</span>{/if}
											</p>
											{#if ev.timeLabel}
												<p class="nums mt-0.5 text-xs text-muted">{ev.timeLabel}</p>
											{/if}
										</div>
									</div>
									<span class="shrink-0 rounded-full border border-line bg-canvas px-2 py-0.5 text-[11px] font-semibold text-ink">
										{ev.categoryLabel}
									</span>
								</div>
								{#if ev.where}
									<p class="mt-1.5 text-xs text-muted">{ev.where}</p>
								{/if}
								{#if ev.detail}
									<p class="mt-1 text-xs text-ink">{ev.detail}</p>
								{/if}
								{#if ev.href}
									<a class="btn-sm-line mt-2" href={ev.href}>Open details</a>
								{/if}
							</li>
						{/each}
					</ul>
				</div>
			{/if}
		{:else}
			<div class="rounded-lg border border-dashed border-line-strong px-3.5 py-4 text-sm text-muted">
				<p>Nothing scheduled or recorded on {formatDate(selectedDay)}.</p>
				{#if activeMonthDays.length}
					<div class="mt-2.5 flex flex-wrap gap-1.5">
						{#each activeMonthDays.slice(0, 6) as cell (cell.iso)}
							<button
								class="nums rounded-full border border-line bg-white px-2.5 py-1 text-xs font-semibold text-brand hover:border-brand"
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
