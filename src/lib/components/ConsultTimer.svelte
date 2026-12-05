<script lang="ts">
	import { formatTime } from '#lib/format';

	let { startedAt }: { startedAt: Date | string } = $props();
	let now = $state(Date.now());

	$effect(() => {
		const timer = setInterval(() => {
			now = Date.now();
		}, 1000);
		return () => clearInterval(timer);
	});

	const elapsed = $derived.by(() => {
		const total = Math.max(0, Math.floor((now - new Date(startedAt).getTime()) / 1000));
		const hours = Math.floor(total / 3600);
		const minutes = Math.floor((total % 3600) / 60);
		const seconds = total % 60;
		return [hours, minutes, seconds].map((part) => String(part).padStart(2, '0')).join(':');
	});
</script>

<div class="shrink-0 rounded-lg border border-success-border bg-surface px-3 py-1.5 text-right">
	<p class="font-mono text-[10px] font-medium tracking-wide text-success-fg uppercase">Started {formatTime(startedAt)}</p>
	<p class="nums text-lg leading-none font-bold text-ink" role="timer" aria-live="off" aria-label="Elapsed consultation time {elapsed}">{elapsed}</p>
</div>
