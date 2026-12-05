<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		tone = 'brand',
		children
	}: {
		tone?: 'brand' | 'urgent' | 'warning' | 'success' | 'chronic' | 'ceased' | 'muted';
		children: Snippet;
	} = $props();

	const tones = {
		brand: 'bg-brand-soft text-brand',
		urgent: 'bg-danger-soft text-danger-fg',
		warning: 'bg-warning-soft text-warning-fg',
		success: 'bg-success-soft text-success-fg',
		chronic: 'bg-chronic-soft text-chronic-fg',
		ceased: 'bg-ceased-soft text-ceased-fg',
		muted: 'bg-surface-muted text-ink-secondary'
	};
</script>

<span
	class={[
		'inline-flex min-h-5 items-center rounded-sm px-1.5 py-0.5 font-mono text-[10.5px] leading-none font-medium tracking-wide uppercase',
		tones[tone]
	]}
>
	{@render children()}
</span>
