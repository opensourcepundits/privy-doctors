<script lang="ts">
	import { enhance } from '$app/forms';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { formatDate, formatTime } from '#lib/format';
	import { localStamp } from '#lib/schedule';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let selectedId = $state<number | null>(null);
	let chartWidth = $state(420);
	let saving = $state(false);
	let removing = $state(false);
	let confirmRemoveOpen = $state(false);
	let removeForm: HTMLFormElement | null = null;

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
	<a class="inline-flex items-center gap-1 text-sm font-semibold text-brand hover:text-brand-strong pointer-coarse:min-h-11" href="/patient">
		<Icon name="arrow_back" class="text-[18px]" />
		{data.circle ? 'Chart' : 'Home'}
	</a>
	<h1 class="display mt-2 text-2xl font-bold text-ink">Vitals and health stats</h1>
	<p class="text-sm text-muted">{data.patient.first_name} {data.patient.last_name} · At-home vitals</p>
</header>

<section class="space-y-4 px-4 py-4 pb-8 lg:px-0">
	{#if latest}
		<div class="grid grid-cols-2 gap-3">
			<article class="card">
				<p class="kicker">Blood pressure</p>
				<p class="display nums text-3xl font-bold text-ink">{latest.systolic}/{latest.diastolic}</p>
				<p class="mt-1 text-xs text-muted">Last checked</p>
				<p class="nums text-xs text-muted">{formatTime(latest.recorded_at)} · {formatDate(latest.recorded_at)}</p>
				<p class="mt-1 text-xs text-muted">General adult reference range (discuss personal targets with your doctor)</p>
			</article>
			<article class="card">
				<p class="kicker">Resting HR</p>
				<p class="display nums text-3xl font-bold text-ink">{latest.heart_rate ?? '—'}<span class="ml-1 text-sm font-normal text-muted">bpm</span></p>
				<p class="mt-1 text-xs text-muted">Last checked</p>
				<p class="nums text-xs text-muted">{formatTime(latest.recorded_at)} · {formatDate(latest.recorded_at)}</p>
			</article>
		</div>
	{/if}

	<article class="card space-y-3" bind:clientWidth={chartWidth}>
		<div class="flex flex-wrap items-baseline justify-between gap-2">
			<div>
				<h2 class="font-semibold text-ink">Blood pressure history</h2>
				<p class="text-xs text-muted">Select any reading to inspect values{bpRows.length > 6 ? ' · scroll horizontally for older readings' : ''}.</p>
			</div>
			<p class="rounded-md border border-success-border bg-success-soft px-2 py-0.5 text-[11px] font-medium text-success-fg">
				General adult reference range (discuss personal targets with your doctor)
			</p>
		</div>

		{#if bpRows.length}
			<div class="no-scrollbar overflow-x-auto pb-1">
				<svg
					class="block select-none"
					style:width="{svgW > chartWidth ? `${svgW}px` : '100%'}"
					viewBox="0 0 {svgW} {svgH}"
					role="img"
					aria-label="Blood pressure systolic and diastolic chart"
				>
					<!-- General adult reference bands -->
					<rect
						x={padL}
						y={yFor(125)}
						width={plotW}
						height={Math.max(2, yFor(110) - yFor(125))}
						fill="var(--color-success)"
						fill-opacity="0.11"
					/>
					<rect
						x={padL}
						y={yFor(80)}
						width={plotW}
						height={Math.max(2, yFor(70) - yFor(80))}
						fill="var(--color-brand-accent)"
						fill-opacity="0.11"
					/>

					{#each yTicks as tick (tick)}
						{@const ty = yFor(tick)}
						<line x1={padL} y1={ty} x2={padL + plotW} y2={ty} stroke="var(--color-line)" stroke-width="1" />
						<text x={padL - 6} y={ty + 3.5} text-anchor="end" fill="var(--color-muted)" class="font-sans text-[10px]">{tick}</text>
					{/each}

					{#if bpRows.length > 1}
						<path
							d={bpRows.map((row, idx) => `${idx === 0 ? 'M' : 'L'}${xFor(idx).toFixed(1)},${yFor(Number(row.systolic)).toFixed(1)}`).join(' ')}
							fill="none"
							stroke="var(--color-brand)"
							stroke-width="1.75"
							stroke-opacity="0.5"
						/>
						<path
							d={bpRows.map((row, idx) => `${idx === 0 ? 'M' : 'L'}${xFor(idx).toFixed(1)},${yFor(Number(row.diastolic)).toFixed(1)}`).join(' ')}
							fill="none"
							stroke="var(--color-brand-accent)"
							stroke-width="1.5"
							stroke-dasharray="3 3"
							stroke-opacity="0.5"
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
								<line x1={px} y1={padT} x2={px} y2={padT + plotH} stroke="var(--color-brand)" stroke-width="1.25" stroke-dasharray="3 3" opacity="0.6" />
							{/if}
							<line x1={px} y1={ySys} x2={px} y2={yDia} stroke="var(--color-brand)" stroke-width={active ? 4 : 2.75} stroke-linecap="round" stroke-opacity="0.75" />
							<circle cx={px} cy={ySys} r={active ? 6.5 : 5} fill="var(--color-brand)" stroke="var(--color-surface)" stroke-width="1.5" />
							<circle cx={px} cy={yDia} r={active ? 5.5 : 4.25} fill="var(--color-surface)" stroke="var(--color-brand)" stroke-width="2" />
							<text x={px} y={svgH - 8} text-anchor="middle" fill="var(--color-muted)" class="font-sans text-[10px]">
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
									class="grid h-9 w-9 place-items-center rounded-md border border-line bg-surface text-ink hover:border-brand disabled:opacity-35 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
									type="button"
									aria-label="Previous reading"
									disabled={selectedIndex <= 0}
									onclick={() => stepVital(-1)}
								>
									<Icon name="chevron_left" class="text-[18px]" />
								</button>
								<button
									class="grid h-9 w-9 place-items-center rounded-md border border-line bg-surface text-ink hover:border-brand disabled:opacity-35 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
									type="button"
									aria-label="Next reading"
									disabled={selectedIndex >= data.vitals.length - 1}
									onclick={() => stepVital(1)}
								>
									<Icon name="chevron_right" class="text-[18px]" />
								</button>
							{/if}
						</div>
					</div>
					{#if !data.readOnly && isSelfReported(selected.source)}
						<form
							{@attach (node) => {
								removeForm = node;
								return () => {
									removeForm = null;
								};
							}}
							class="mt-2.5"
							method="POST"
							action="?/remove"
							use:enhance={() => {
								removing = true;
								return async ({ update }) => {
									removing = false;
									confirmRemoveOpen = false;
									await update();
								};
							}}
						>
							<input type="hidden" name="id" value={selected.id} />
							<button
								class="btn-icon-danger"
								type="button"
								aria-label="Remove from chart"
								title="Remove from chart"
								disabled={removing}
								onclick={() => (confirmRemoveOpen = true)}
							>
								<Icon name="delete_outline" class="text-[18px]" />
							</button>
						</form>
					{/if}
				</div>
			{/if}
		{:else}
			<p class="text-sm text-muted">No blood pressure readings recorded yet.</p>
		{/if}
	</article>

	{#each data.labs as lab (lab.id)}
		<article class="card">
			<p class="text-xs text-muted">{formatDate(lab.collected_on)} · {lab.facility}</p>
			<p class="font-semibold text-ink">{lab.name}</p>
			{#if lab.consultation_uid}<p class="nums text-xs text-muted">Consultation {lab.consultation_uid}{#if lab.order_uid} · Order {lab.order_uid}{/if}</p>{/if}
			<p class="text-sm text-ink-secondary">{lab.results.map((result) => `${result.name} ${result.value_text ?? result.value_num}`).slice(0, 3).join(' · ')}</p>
		</article>
	{/each}

	{#if !data.circle}
		<form
			class="card space-y-3"
			method="POST"
			action="?/log"
			use:enhance={({ formData }) => {
				formData.set('recorded_at', localStamp(new Date()));
				saving = true;
				return async ({ update }) => {
					saving = false;
					await update();
				};
			}}
		>
			<h2 class="font-semibold text-ink">Log today’s at-home vitals</h2>
			<div class="grid gap-3 sm:grid-cols-3">
				<div class="space-y-1">
					<label class="block text-sm font-medium text-ink" for="vital-systolic">
						Systolic <span class="font-normal text-muted">(mmHg)</span>
					</label>
					<input class="field" id="vital-systolic" name="systolic" inputmode="numeric" placeholder="e.g. 120" required />
				</div>
				<div class="space-y-1">
					<label class="block text-sm font-medium text-ink" for="vital-diastolic">
						Diastolic <span class="font-normal text-muted">(mmHg)</span>
					</label>
					<input class="field" id="vital-diastolic" name="diastolic" inputmode="numeric" placeholder="e.g. 78" required />
				</div>
				<div class="space-y-1">
					<label class="block text-sm font-medium text-ink" for="vital-heart-rate">
						Heart rate <span class="font-normal text-muted">(bpm)</span>
					</label>
					<input class="field" id="vital-heart-rate" name="heartRate" inputmode="numeric" placeholder="e.g. 68" required />
				</div>
			</div>
			{#if form?.message}
				<p class="rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-sm text-danger-fg" role="alert">{form.message}</p>
			{/if}
			<button class="btn" type="submit" disabled={saving} aria-busy={saving}>
				{saving ? 'Saving…' : 'Save reading'}
			</button>
		</form>
	{/if}
</section>

<ConfirmDialog
	bind:open={confirmRemoveOpen}
	title="Remove vital reading?"
	description="This removes the self-reported reading from your chart. Clinician-recorded readings are not affected."
	confirmLabel="Remove reading"
	cancelLabel="Cancel"
	tone="danger"
	busy={removing}
	onconfirm={() => removeForm?.requestSubmit()}
/>
