<script lang="ts">
	import { browser } from '$app/environment';
	import { onMount } from 'svelte';
	import { asDate, formatTime, hasActiveClock } from '#lib/format';

	let { startedAt }: { startedAt: Date | string } = $props();
	let now = $state(Date.now());

	onMount(() => {
		now = Date.now();
		const timer = setInterval(() => {
			now = Date.now();
		}, 1000);
		return () => clearInterval(timer);
	});

	const startedLabel = $derived(browser || hasActiveClock() ? formatTime(startedAt) : '');

	const elapsed = $derived.by(() => {
		const startMs = asDate(startedAt).getTime();
		const total = Number.isNaN(startMs) ? 0 : Math.max(0, Math.floor((now - startMs) / 1000));
		const hours = Math.floor(total / 3600);
		const minutes = Math.floor((total % 3600) / 60);
		const seconds = total % 60;
		return [hours, minutes, seconds].map((part) => String(part).padStart(2, '0')).join(':');
	});
</script>

<div class="shrink-0 rounded-lg border border-success-border bg-surface px-3 py-1.5 text-right">
	<p class="font-mono text-[10px] font-medium tracking-wide text-success-fg uppercase">
		Started {startedLabel || '—'}
	</p>
	<p class="nums text-lg leading-none font-bold text-ink" role="timer" aria-live="off" aria-label="Elapsed consultation time {elapsed}">{elapsed}</p>
</div>
