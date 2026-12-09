<script lang="ts">
	import CareCalendar from '#lib/components/CareCalendar.svelte';
	import { calendarEventsFromMedGraph } from '#lib/care-calendar';
	import { formatDate } from '#lib/format';
	import type { MedPoint, MedSeries } from '#lib/med-graphs';

	let {
		series,
		points,
		today,
		reportHrefBase = '/patient/reports'
	}: {
		series: MedSeries[];
		points: MedPoint[];
		today: string;
		reportHrefBase?: string;
	} = $props();

	type RangeOption = '14d' | '30d' | '90d' | 'all';

	let mode = $state<'timeseries' | 'calendar'>('timeseries');
	let range = $state<RangeOption>('all');
	let filterSeriesId = $state<string>('all');
	let selectedPointId = $state<string | null>(null);
	let containerWidth = $state(640);

	const calendarEvents = $derived(calendarEventsFromMedGraph(series, points, today));

	const isMobile = $derived(containerWidth < 520);
	const svgW = $derived(isMobile ? Math.max(300, containerWidth - 2) : Math.max(540, Math.min(720, containerWidth)));
	const padL = $derived(isMobile ? 16 : 148);
	const padR = 16;
	const padT = 12;
	const padB = 26;
	const plotW = $derived(Math.max(180, svgW - padL - padR));
	const laneH = $derived(isMobile ? 54 : 38);

	const visibleSeries = $derived(
		filterSeriesId === 'all' ? series : series.filter((item) => item.id === filterSeriesId)
	);

	const visibleSeriesIds = $derived(new Set(visibleSeries.map((s) => s.id)));

	function shiftDays(iso: string, delta: number) {
		const [y, m, d] = iso.split('-').map(Number);
		const dt = new Date(y, m - 1, d + delta);
		return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
	}

	const windowBounds = $derived.by(() => {
		const endIso = today;
		const matchingPoints = points.filter((p) => visibleSeriesIds.has(p.seriesId));
		const allDates = [
			...visibleSeries.map((s) => s.fromDate).filter(Boolean),
			...visibleSeries.map((s) => s.toDate).filter((d): d is string => Boolean(d)),
			...matchingPoints.map((p) => p.dateIso).filter(Boolean)
		].sort();

		let startIso: string;
		let maxIso = endIso;
		if (range === '14d') {
			startIso = shiftDays(endIso, -13);
		} else if (range === '30d') {
			startIso = shiftDays(endIso, -29);
		} else if (range === '90d') {
			startIso = shiftDays(endIso, -89);
		} else {
			startIso = allDates[0] || shiftDays(endIso, -29);
			const latest = allDates.at(-1);
			if (latest && latest > maxIso) maxIso = latest;
			if (startIso === maxIso) startIso = shiftDays(maxIso, -6);
		}

		const startMs = Date.parse(`${startIso}T00:00:00`);
		const endMs = Date.parse(`${maxIso}T23:59:59`);
		const spanMs = Math.max(86_400_000, endMs - startMs);
		return { startIso, endIso: maxIso, startMs, endMs, spanMs };
	});

	const visiblePoints = $derived(
		points.filter(
			(p) =>
				visibleSeriesIds.has(p.seriesId) &&
				p.atMs >= windowBounds.startMs &&
				p.atMs <= windowBounds.endMs
		)
	);

	const selectedPoint = $derived.by(() => {
		if (!visiblePoints.length) return null;
		if (selectedPointId) {
			const exact = visiblePoints.find((p) => p.id === selectedPointId);
			if (exact) return exact;
		}
		return visiblePoints.at(-1) ?? null;
	});

	const selectedIndex = $derived(
		selectedPoint ? visiblePoints.findIndex((p) => p.id === selectedPoint.id) : -1
	);

	const svgH = $derived(padT + Math.max(1, visibleSeries.length) * laneH + padB);

	function xForMs(ms: number) {
		const ratio = Math.max(0, Math.min(1, (ms - windowBounds.startMs) / windowBounds.spanMs));
		return padL + ratio * plotW;
	}

	function xForIso(iso: string, endOfDay = false) {
		const ms = Date.parse(`${iso}T${endOfDay ? '23:59:59' : '00:00:00'}`);
		return xForMs(ms);
	}

	const xTicks = $derived.by(() => {
		const count = isMobile ? 4 : 6;
		const list: { x: number; label: string }[] = [];
		for (let i = 0; i < count; i += 1) {
			const ratio = count === 1 ? 0.5 : i / (count - 1);
			const ms = windowBounds.startMs + ratio * windowBounds.spanMs;
			const dt = new Date(ms);
			const label = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(dt);
			list.push({ x: padL + ratio * plotW, label });
		}
		return list;
	});

	function focusSeries(item: MedSeries) {
		filterSeriesId = filterSeriesId === item.id ? 'all' : item.id;
		const latest = [...points].reverse().find((p) => p.seriesId === item.id);
		if (latest) selectedPointId = latest.id;
	}

	function stepPoint(delta: -1 | 1) {
		if (!visiblePoints.length) return;
		const nextIdx = Math.max(0, Math.min(visiblePoints.length - 1, selectedIndex + delta));
		selectedPointId = visiblePoints[nextIdx]?.id ?? null;
	}

	function sourceBadgeClass(kind: MedSeries['sourceKind']) {
		if (kind === 'prescribed') return 'border-brand-tint bg-brand-soft text-brand';
		if (kind === 'tracked') return 'border-indigo-200 bg-indigo-50 text-indigo-800';
		return 'border-amber-200 bg-amber-50 text-amber-900';
	}
</script>

<div class="space-y-4">
	{#if !series.length}
		<article class="card text-sm text-muted">
			<p class="font-semibold text-ink">No medicines recorded yet</p>
			<p class="mt-1">
				Prescribed medicines, tracked medicine plans, and self-reported medicines or supplements will appear here as a timeseries and list.
			</p>
		</article>
	{:else}
		<div class="flex gap-0.5 rounded-md border border-line-strong bg-white p-0.5 text-xs font-semibold sm:w-fit" role="group" aria-label="Medicine graph view">
			<button
				class="inline-flex flex-1 items-center justify-center gap-1.5 rounded px-3 py-1.5 sm:flex-none {mode === 'timeseries' ? 'bg-ink text-white' : 'text-muted'}"
				type="button"
				aria-pressed={mode === 'timeseries'}
				onclick={() => (mode = 'timeseries')}
			>
				<span class="material-symbols-outlined text-[15px]">timeline</span>
				Timeseries
			</button>
			<button
				class="inline-flex flex-1 items-center justify-center gap-1.5 rounded px-3 py-1.5 sm:flex-none {mode === 'calendar' ? 'bg-ink text-white' : 'text-muted'}"
				type="button"
				aria-pressed={mode === 'calendar'}
				onclick={() => (mode = 'calendar')}
			>
				<span class="material-symbols-outlined text-[15px]">calendar_month</span>
				Calendar
			</button>
		</div>

		{#if mode === 'calendar'}
			<CareCalendar
				events={calendarEvents}
				{today}
				title="Medicines & treatments calendar"
				subtitle="Active courses, logged doses, and self-reported medicines by date."
			/>
		{:else}
		<!-- Controls -->
		<div class="card space-y-3">
			<div class="flex flex-wrap items-center justify-between gap-2">
				<div>
					<p class="kicker">Medicine timeseries</p>
					<p class="mt-0.5 text-xs text-muted">
						<strong class="nums text-ink">{visibleSeries.length}</strong>
						{visibleSeries.length === 1 ? 'medicine' : 'medicines'} ·
						<strong class="nums text-ink">{visiblePoints.length}</strong>
						{visiblePoints.length === 1 ? 'data point' : 'data points'} · Tap any point for details.
					</p>
				</div>
				<div class="inline-flex w-fit max-w-full gap-0.5 rounded-md border border-line bg-canvas p-0.5 text-xs font-semibold" role="group" aria-label="Time range">
					{#each [['14d', '14d'], ['30d', '30d'], ['90d', '90d'], ['all', 'All']] as [id, label] (id)}
						<button
							class="rounded px-2.5 py-1.5 {range === id ? 'bg-ink text-white' : 'text-muted hover:text-ink'}"
							type="button"
							aria-pressed={range === id}
							onclick={() => (range = id as RangeOption)}
						>
							{label}
						</button>
					{/each}
				</div>
			</div>

			<!-- Medicine filter pills -->
			{#if series.length > 1}
				<div class="flex flex-wrap items-center gap-2" role="group" aria-label="Filter medicines">
					<button
						class={[
							'inline-flex min-h-8 items-center rounded-full border px-3 py-1 text-xs font-semibold transition-colors motion-reduce:transition-none pointer-coarse:min-h-11',
							filterSeriesId === 'all'
								? 'border-brand bg-brand text-surface'
								: 'border-line bg-surface text-muted hover:border-line-strong hover:text-ink'
						]}
						type="button"
						aria-pressed={filterSeriesId === 'all'}
						onclick={() => (filterSeriesId = 'all')}
					>
						All ({series.length})
					</button>
					{#each series as item (item.id)}
						{@const active = filterSeriesId === item.id}
						<button
							class={[
								'inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors motion-reduce:transition-none pointer-coarse:min-h-11',
								active
									? 'border-brand bg-brand-soft text-brand'
									: 'border-line bg-surface text-ink hover:border-line-strong'
							]}
							type="button"
							aria-pressed={active}
							onclick={() => focusSeries(item)}
						>
							<span class="h-2 w-2 shrink-0 rounded-full" style:background={item.color} aria-hidden="true"></span>
							<span class="max-w-[10rem] truncate">{item.name}</span>
						</button>
					{/each}
					{#if filterSeriesId !== 'all'}
						<button
							class="inline-flex min-h-8 items-center px-2 text-xs font-semibold text-brand hover:underline pointer-coarse:min-h-11"
							type="button"
							onclick={() => (filterSeriesId = 'all')}
						>
							Reset
						</button>
					{/if}
				</div>
			{/if}

			<!-- Legend -->
			<div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted">
				<span class="inline-flex items-center gap-1.5">
					<span class="inline-grid h-3 w-3 place-items-center rounded-full bg-[#16a34a] text-[8px] font-bold text-white" aria-hidden="true">✓</span> Dose taken
				</span>
				<span class="inline-flex items-center gap-1.5">
					<span class="inline-grid h-3 w-3 place-items-center rounded-full border border-[#ca8a04] bg-[#fef08a] text-[8px] font-bold text-[#854d0e]" aria-hidden="true">–</span> Skipped
				</span>
				<span class="inline-flex items-center gap-1.5">
					<span class="inline-block h-2.5 w-2.5 rotate-45 bg-brand" aria-hidden="true"></span> Started / reported / ended
				</span>
			</div>

			<!-- Responsive Timeseries SVG -->
			<div class="w-full" bind:clientWidth={containerWidth}>
				<svg
					class="block w-full select-none"
					viewBox="0 0 {svgW} {svgH}"
					role="img"
					aria-label="Medicines taken over time"
				>
					<!-- Vertical grid lines -->
					{#each xTicks as tick, idx (idx)}
						<line
							x1={tick.x}
							y1={padT}
							x2={tick.x}
							y2={svgH - padB}
							stroke="#e2e8f0"
							stroke-width="1"
							stroke-dasharray="2 3"
						/>
						<text
							x={tick.x}
							y={svgH - 7}
							text-anchor={idx === 0 ? 'start' : idx === xTicks.length - 1 ? 'end' : 'middle'}
							class="fill-[#64748b] font-sans text-[11px]"
						>
							{tick.label}
						</text>
					{/each}

					<!-- Active point vertical crosshair -->
					{#if selectedPoint}
						{@const cx = xForMs(selectedPoint.atMs)}
						<line
							x1={cx}
							y1={padT}
							x2={cx}
							y2={svgH - padB}
							stroke={selectedPoint.color}
							stroke-width="1.25"
							stroke-dasharray="3 3"
							opacity="0.7"
						/>
					{/if}

					<!-- Medicine swimlanes -->
					{#each visibleSeries as item, laneIdx (item.id)}
						{@const laneTop = padT + laneIdx * laneH}
						{@const lineY = isMobile ? laneTop + 34 : laneTop + laneH / 2}
						{@const rawStart = Math.max(windowBounds.startMs, Date.parse(`${item.fromDate}T00:00:00`))}
						{@const rawEnd = item.toDate
							? Math.min(windowBounds.endMs, Date.parse(`${item.toDate}T23:59:59`))
							: Math.min(windowBounds.endMs, Date.parse(`${today}T23:59:59`))}
						{@const barX1 = xForMs(rawStart)}
						{@const barX2 = Math.max(barX1 + 6, xForMs(Math.max(rawStart, rawEnd)))}
						{@const lanePoints = visiblePoints.filter((p) => p.seriesId === item.id)}

						<!-- Row separator -->
						{#if laneIdx > 0}
							<line x1={padL} y1={laneTop} x2={svgW - padR} y2={laneTop} stroke="#f1f5f9" stroke-width="1" />
						{/if}

						<!-- Lane label: above track on mobile, left column on desktop -->
						{#if isMobile}
							<text x={padL} y={laneTop + 15} class="fill-[#16191b] font-sans text-[12px] font-semibold">
								{item.name.length > 26 ? `${item.name.slice(0, 25)}…` : item.name}{#if item.dose} · {item.dose}{/if}
							</text>
						{:else}
							<text
								x={padL - 10}
								y={lineY - 2}
								text-anchor="end"
								class="fill-[#16191b] font-sans text-[11px] font-semibold"
							>
								{item.name.length > 18 ? `${item.name.slice(0, 17)}…` : item.name}
							</text>
							<text
								x={padL - 10}
								y={lineY + 11}
								text-anchor="end"
								class="fill-[#64748b] font-sans text-[10px]"
							>
								{item.dose ? (item.dose.length > 18 ? `${item.dose.slice(0, 17)}…` : item.dose) : item.sourceLabel}
							</text>
						{/if}

						<!-- Baseline track -->
						<line x1={padL} y1={lineY} x2={svgW - padR} y2={lineY} stroke="#e2e8f0" stroke-width="2" stroke-linecap="round" />

						<!-- Active/taken span bar -->
						{#if rawEnd >= windowBounds.startMs && rawStart <= windowBounds.endMs}
							<rect
								x={barX1}
								y={lineY - 4}
								width={Math.max(6, barX2 - barX1)}
								height="8"
								rx="4"
								fill={item.color}
								fill-opacity="0.22"
							/>
						{/if}

						<!-- Tappable data points -->
						{#each lanePoints as pt (pt.id)}
							{@const px = xForMs(pt.atMs)}
							{@const active = selectedPoint?.id === pt.id}
							<g
								class="cursor-pointer"
								role="button"
								tabindex="0"
								aria-label="{pt.medicineName} · {pt.kindLabel} on {formatDate(pt.dateIso)}"
								onclick={() => (selectedPointId = pt.id)}
								onkeydown={(event) => {
									if (event.key === 'Enter' || event.key === ' ') {
										event.preventDefault();
										selectedPointId = pt.id;
									}
								}}
							>
								<!-- Generous touch target -->
								<circle cx={px} cy={lineY} r={isMobile ? 16 : 12} fill="transparent" />
								{#if active}
									<circle cx={px} cy={lineY} r={isMobile ? 10 : 8.5} fill={pt.color} fill-opacity="0.18" />
								{/if}
								{#if pt.kind === 'taken'}
									<circle
										cx={px}
										cy={lineY}
										r={active ? (isMobile ? 7 : 6) : isMobile ? 6 : 5}
										fill="#16a34a"
										stroke="white"
										stroke-width="1.5"
									/>
								{:else if pt.kind === 'skipped'}
									<circle
										cx={px}
										cy={lineY}
										r={active ? (isMobile ? 7 : 6) : isMobile ? 6 : 5}
										fill="#fef08a"
										stroke="#ca8a04"
										stroke-width="2"
									/>
									<line x1={px - 2.4} y1={lineY} x2={px + 2.4} y2={lineY} stroke="#854d0e" stroke-width="1.5" stroke-linecap="round" />
								{:else}
									{@const sz = active ? (isMobile ? 10 : 9) : isMobile ? 8.5 : 7.5}
									<rect
										x={px - sz / 2}
										y={lineY - sz / 2}
										width={sz}
										height={sz}
										rx="1.5"
										transform="rotate(45 {px} {lineY})"
										fill={pt.color}
										stroke="white"
										stroke-width="1.5"
									/>
								{/if}
							</g>
						{/each}
					{/each}
				</svg>
			</div>

			<!-- Selected Data Point Inspector -->
			{#if selectedPoint}
				<div class="rounded-lg border border-brand-tint bg-brand-wash p-3.5 text-sm" role="status" aria-live="polite">
					<div class="flex flex-wrap items-start justify-between gap-2">
						<div class="min-w-0 flex-1">
							<div class="flex flex-wrap items-center gap-2">
								<span class="h-2.5 w-2.5 shrink-0 rounded-full" style:background={selectedPoint.color}></span>
								<p class="font-semibold text-ink">
									{selectedPoint.medicineName}{#if selectedPoint.dose} · {selectedPoint.dose}{/if}
								</p>
								<span class="rounded-full border border-brand-tint bg-surface px-2 py-0.5 text-[11px] font-semibold text-brand">
									{selectedPoint.kindLabel}
								</span>
							</div>
							<p class="nums mt-1 text-xs text-muted">
								{formatDate(selectedPoint.dateIso)}{#if selectedPoint.timeLabel} · {selectedPoint.timeLabel}{/if}{#if selectedPoint.slotLabel} · {selectedPoint.slotLabel}{/if}
							</p>
						</div>
						{#if visiblePoints.length > 1}
							<div class="flex shrink-0 items-center gap-1.5">
								<button
									class="grid h-9 w-9 place-items-center rounded-md border border-line bg-surface text-ink disabled:opacity-35 pointer-coarse:h-11 pointer-coarse:w-11"
									type="button"
									aria-label="Previous data point"
									disabled={selectedIndex <= 0}
									onclick={() => stepPoint(-1)}
								>
									<span class="material-symbols-outlined text-[18px]" aria-hidden="true">chevron_left</span>
								</button>
								<span class="nums px-1 text-xs text-muted">{selectedIndex + 1}/{visiblePoints.length}</span>
								<button
									class="grid h-9 w-9 place-items-center rounded-md border border-line bg-surface text-ink disabled:opacity-35 pointer-coarse:h-11 pointer-coarse:w-11"
									type="button"
									aria-label="Next data point"
									disabled={selectedIndex >= visiblePoints.length - 1}
									onclick={() => stepPoint(1)}
								>
									<span class="material-symbols-outlined text-[18px]" aria-hidden="true">chevron_right</span>
								</button>
							</div>
						{/if}
					</div>
					<dl class="mt-2.5 grid gap-2 border-t border-brand-tint/70 pt-2.5 text-xs sm:grid-cols-2">
						<div>
							<dt class="font-medium text-muted">From when</dt>
							<dd class="nums mt-0.5 font-semibold text-ink">{selectedPoint.fromWhen}</dd>
						</div>
						<div>
							<dt class="font-medium text-muted">Where / source</dt>
							<dd class="mt-0.5 font-semibold text-ink">{selectedPoint.where}</dd>
						</div>
						{#if selectedPoint.detail && !selectedPoint.reportId}
							<div class="sm:col-span-2">
								<dt class="font-medium text-muted">Details</dt>
								<dd class="mt-0.5 text-ink">{selectedPoint.detail}</dd>
							</div>
						{/if}
						{#if selectedPoint.reportId}
							<div class="sm:col-span-2 pt-1">
								<a class="btn-sm-line" href="{reportHrefBase}/{selectedPoint.reportId}">
									View full event
								</a>
							</div>
						{/if}
					</dl>
				</div>
			{:else}
				<p class="rounded-lg border border-dashed border-line-strong px-3 py-2.5 text-xs text-muted">
					No medicine data points in this date window. Switch to <span class="font-semibold text-ink">All</span> to view full history.
				</p>
			{/if}
		</div>

		<!-- Complete List of All Medicines Taken -->
		<div class="space-y-2">
			<h2 class="display text-base font-semibold text-ink">
				All medicines taken <span class="nums text-sm font-normal text-muted">· {series.length}</span>
			</h2>
			<ul class="grid gap-3 sm:grid-cols-2">
				{#each series as item (item.id)}
					<li class="card card-fill space-y-2">
						<div class="flex items-start justify-between gap-2">
							<div class="flex min-w-0 items-start gap-2">
								<span class="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" style:background={item.color}></span>
								<div class="min-w-0">
									<p class="font-semibold text-ink">{item.name}</p>
									{#if item.dose}
										<p class="text-xs text-muted">{item.dose}</p>
									{/if}
								</div>
							</div>
							<span class="shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold {sourceBadgeClass(item.sourceKind)}">
								{item.sourceLabel}
							</span>
						</div>
						<dl class="space-y-1 text-xs">
							<div class="flex items-baseline justify-between gap-2">
								<dt class="text-muted">From when</dt>
								<dd class="nums text-right font-medium text-ink">{item.fromWhenLabel}</dd>
							</div>
							<div class="flex items-baseline justify-between gap-2">
								<dt class="text-muted">Where</dt>
								<dd class="text-right font-medium text-ink">{item.where}</dd>
							</div>
							{#if item.schedule && item.sourceKind !== 'self_reported'}
								<p class="pt-1 text-muted">{item.schedule}</p>
							{/if}
						</dl>
						<div class="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5">
							<span class="nums text-xs text-muted">
								{item.pointsCount} {item.pointsCount === 1 ? 'point' : 'points'} · <span class="capitalize">{item.status}</span>
							</span>
							<div class="flex flex-wrap items-center gap-1.5">
								{#if item.sourceKind === 'self_reported' && item.reportId}
									<a class="btn-sm-line" href="{reportHrefBase}/{item.reportId}">
										View full event
									</a>
								{/if}
								<button
									class="btn-sm-line"
									type="button"
									onclick={() => focusSeries(item)}
								>
									{filterSeriesId === item.id ? 'Show all' : 'Focus on graph'}
								</button>
							</div>
						</div>
					</li>
				{/each}
			</ul>
		</div>
		{/if}
	{/if}
</div>
