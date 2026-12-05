<script lang="ts">
	import { formatDate, formatTime } from '#lib/format';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let selectedId = $state<number | null>(null);
	let chartWidth = $state(420);

	const latest = $derived(data.vitals.at(-1) ?? null);
	const selected = $derived(
		(selectedId != null ? data.vitals.find((row) => row.id === selectedId) : null) ?? latest
	);
	const selectedIndex = $derived(
		selected ? data.vitals.findIndex((row) => row.id === selected.id) : -1
	);

	const isMobile = $derived(chartWidth < 500);
	const bpRows = $derived(data.vitals.filter((row) => row.systolic != null && row.diastolic != null));
	const padL = 36;
	const padR = 14;
	const padT = 14;
	const padB = 28;
	const svgH = $derived(isMobile ? 204 : 180);
	const plotH = $derived(svgH - padT - padB);
	const minSlotW = $derived(isMobile ? 44 : 52);
	const svgW = $derived(
		Math.max(Math.max(296, chartWidth - 2), padL + padR + Math.max(1, bpRows.length) * minSlotW)
	);
	const plotW = $derived(svgW - padL - padR);

	const domain = $derived.by(() => {
		const nums = bpRows.flatMap((row) => [Number(row.systolic), Number(row.diastolic)]);
		nums.push(70, 125);
		const min = Math.max(40, Math.floor((Math.min(...nums) - 10) / 10) * 10);
		const max = Math.ceil((Math.max(...nums) + 10) / 10) * 10;
		return { min, max };
	});

	function yFor(val: number) {
		const span = Math.max(1, domain.max - domain.min);
		return padT + (1 - (val - domain.min) / span) * plotH;
	}

	function xFor(index: number) {
		const step = plotW / Math.max(1, bpRows.length);
		return padL + (index + 0.5) * step;
	}

	const yTicks = $derived.by(() => {
		const steps = 4;
		return Array.from({ length: steps + 1 }, (_, i) =>
			Math.round(domain.min + ((domain.max - domain.min) * i) / steps)
		);
	});

	function isSelfReported(source: unknown) {
		const text = String(source ?? '').trim().toLowerCase();
		return !text || text === 'self-reported' || text === 'patient portal';
	}

	function stepVital(delta: -1 | 1) {
		if (!data.vitals.length) return;
		const nextIdx = Math.max(0, Math.min(data.vitals.length - 1, selectedIndex + delta));
		selectedId = data.vitals[nextIdx]?.id ?? null;
	}
</script>

<header class="px-4 pt-5 lg:px-0">
	<a class="text-sm font-semibold text-brand" href="/patient">Home</a>
	<h1 class="display mt-2 text-2xl font-bold">Vitals and health stats</h1>
	<p class="text-sm text-[#64748B]">{data.patient.first_name} {data.patient.last_name} · biometric sync active</p>
</header>

<section class="space-y-3 px-4 py-4 lg:px-0">
	{#if latest}
		<div class="grid grid-cols-2 gap-3">
			<article class="card">
				<p class="kicker">Blood pressure</p>
				<p class="display nums text-3xl font-bold">{latest.systolic}/{latest.diastolic}</p>
				<p class="mt-1 text-xs text-[#64748B]">Last checked</p>
				<p class="text-xs text-[#64748B]">{formatTime(latest.recorded_at)} · {formatDate(latest.recorded_at)}</p>
				<p class="text-xs text-emerald-700">Target 110–125 / 70–80</p>
			</article>
			<article class="card">
				<p class="kicker">Resting HR</p>
				<p class="display nums text-3xl font-bold">{latest.heart_rate ?? '—'}</p>
				<p class="mt-1 text-xs text-[#64748B]">Last checked</p>
				<p class="text-xs text-[#64748B]">{formatTime(latest.recorded_at)} · {formatDate(latest.recorded_at)}</p>
			</article>
		</div>
	{/if}

	<article class="card space-y-3" bind:clientWidth={chartWidth}>
		<div class="flex flex-wrap items-baseline justify-between gap-2">
			<div>
				<p class="font-semibold">Blood pressure history</p>
				<p class="text-xs text-[#64748B]">Tap any reading to inspect values{bpRows.length > 6 ? ' · swipe horizontally for older readings' : ''}.</p>
			</div>
			<span class="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">Target 110–125 / 70–80</span>
		</div>

		{#if bpRows.length}
			<div class="overflow-x-auto pb-1">
				<svg
					class="block select-none"
					style:width="{svgW > chartWidth ? `${svgW}px` : '100%'}"
					viewBox="0 0 {svgW} {svgH}"
					role="img"
					aria-label="Blood pressure systolic and diastolic chart"
				>
					<!-- Target bands -->
					<rect
						x={padL}
						y={yFor(125)}
						width={plotW}
						height={Math.max(2, yFor(110) - yFor(125))}
						fill="#10b981"
						fill-opacity="0.11"
					/>
					<rect
						x={padL}
						y={yFor(80)}
						width={plotW}
						height={Math.max(2, yFor(70) - yFor(80))}
						fill="#0d9488"
						fill-opacity="0.11"
					/>

					{#each yTicks as tick (tick)}
						{@const ty = yFor(tick)}
						<line x1={padL} y1={ty} x2={padL + plotW} y2={ty} stroke="#e2e8f0" stroke-width="1" />
						<text x={padL - 6} y={ty + 3.5} text-anchor="end" class="fill-[#64748b] font-sans text-[10px]">{tick}</text>
					{/each}

					{#if bpRows.length > 1}
						<path
							d={bpRows.map((row, idx) => `${idx === 0 ? 'M' : 'L'}${xFor(idx).toFixed(1)},${yFor(Number(row.systolic)).toFixed(1)}`).join(' ')}
							fill="none"
							stroke="#26487a"
							stroke-width="1.75"
							stroke-opacity="0.45"
						/>
						<path
							d={bpRows.map((row, idx) => `${idx === 0 ? 'M' : 'L'}${xFor(idx).toFixed(1)},${yFor(Number(row.diastolic)).toFixed(1)}`).join(' ')}
							fill="none"
							stroke="#4a6fa5"
							stroke-width="1.5"
							stroke-dasharray="3 3"
							stroke-opacity="0.45"
						/>
					{/if}

					{#each bpRows as row, idx (row.id)}
						{@const px = xFor(idx)}
						{@const ySys = yFor(Number(row.systolic))}
						{@const yDia = yFor(Number(row.diastolic))}
						{@const active = selected?.id === row.id}
						<g
							class="cursor-pointer"
							role="button"
							tabindex="0"
							aria-label="{formatDate(row.recorded_at)} {row.systolic}/{row.diastolic} mmHg"
							onclick={() => (selectedId = row.id)}
							onkeydown={(event) => {
								if (event.key === 'Enter' || event.key === ' ') {
									event.preventDefault();
									selectedId = row.id;
								}
							}}
						>
							<rect x={px - 20} y={padT} width="40" height={plotH} fill="transparent" />
							{#if active}
								<line x1={px} y1={padT} x2={px} y2={padT + plotH} stroke="#26487a" stroke-width="1.25" stroke-dasharray="3 3" opacity="0.6" />
							{/if}
							<line x1={px} y1={ySys} x2={px} y2={yDia} stroke="#26487a" stroke-width={active ? 4 : 2.75} stroke-linecap="round" stroke-opacity="0.75" />
							<circle cx={px} cy={ySys} r={active ? 6.5 : 5} fill="#26487a" stroke="white" stroke-width="1.5" />
							<circle cx={px} cy={yDia} r={active ? 5.5 : 4.25} fill="white" stroke="#26487a" stroke-width="2" />
							<text x={px} y={svgH - 8} text-anchor="middle" class="fill-[#64748b] font-sans text-[10px]">
								{formatDate(row.recorded_at).split(',')[0]}
							</text>
						</g>
					{/each}
				</svg>
			</div>

			{#if selected}
				<div class="rounded-lg border border-brand-tint bg-brand-wash p-3 text-sm">
					<div class="flex flex-wrap items-start justify-between gap-2">
						<div>
							<p class="nums font-bold text-ink">
								{selected.systolic}/{selected.diastolic} mmHg{#if selected.heart_rate != null} · HR {selected.heart_rate} bpm{/if}
							</p>
							<p class="nums mt-0.5 text-xs text-muted">
								{formatDate(selected.recorded_at)} · {formatTime(selected.recorded_at)}{#if selected.source} · {selected.source}{/if}
							</p>
						</div>
						<div class="flex items-center gap-1.5">
							{#if data.vitals.length > 1}
								<button
									class="grid h-8 w-8 place-items-center rounded-md border border-line bg-white text-ink disabled:opacity-35"
									type="button"
									aria-label="Previous reading"
									disabled={selectedIndex <= 0}
									onclick={() => stepVital(-1)}
								>
									<span class="material-symbols-outlined text-[18px]">chevron_left</span>
								</button>
								<button
									class="grid h-8 w-8 place-items-center rounded-md border border-line bg-white text-ink disabled:opacity-35"
									type="button"
									aria-label="Next reading"
									disabled={selectedIndex >= data.vitals.length - 1}
									onclick={() => stepVital(1)}
								>
									<span class="material-symbols-outlined text-[18px]">chevron_right</span>
								</button>
							{/if}
						</div>
					</div>
					{#if !data.preview && isSelfReported(selected.source)}
						<form
							class="mt-2.5"
							method="POST"
							action="?/remove"
							onsubmit={(event) => {
								if (!confirm('Remove this self-reported vital reading from your chart?')) event.preventDefault();
							}}
						>
							<input type="hidden" name="id" value={selected.id} />
							<button class="btn-sm-danger" type="submit">
								<span class="material-symbols-outlined text-[15px]">delete_outline</span>
								Remove from chart
							</button>
						</form>
					{/if}
				</div>
			{/if}
		{:else}
			<p class="text-sm text-[#64748B]">No blood pressure readings recorded yet.</p>
		{/if}
	</article>

	{#each data.labs as lab (lab.id)}
		<article class="card">
			<p class="text-xs text-[#64748B]">{formatDate(lab.collected_on)} · {lab.facility}</p>
			<p class="font-semibold">{lab.name}</p>
			{#if lab.consultation_uid}<p class="text-xs text-[#64748B]">Consultation {lab.consultation_uid}{#if lab.order_uid} · Order {lab.order_uid}{/if}</p>{/if}
			<p class="text-sm">{lab.results.map((result) => `${result.name} ${result.value_text ?? result.value_num}`).slice(0, 3).join(' · ')}</p>
		</article>
	{/each}

	<form class="card space-y-2" method="POST" action="?/log">
		<p class="font-semibold">Log today’s at-home vitals</p>
		<input class="field" name="systolic" inputmode="numeric" placeholder="Systolic" required />
		<input class="field" name="diastolic" inputmode="numeric" placeholder="Diastolic" required />
		<input class="field" name="heartRate" inputmode="numeric" placeholder="Heart rate" required />
		{#if form?.message}<p class="text-sm text-red-600">{form.message}</p>{/if}
		<button class="btn" type="submit">Save and transmit reading</button>
	</form>
</section>
