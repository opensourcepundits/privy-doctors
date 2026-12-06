<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { ClassValue } from 'svelte/elements';
	import Icon from '#lib/components/Icon.svelte';

	let {
		title,
		kicker = '',
		subtitle = '',
		headingId = '',
		as = 'section',
		tone = 'default',
		flush = false,
		open = $bindable(false),
		class: className = '',
		bodyClass = '',
		badge,
		children
	}: {
		title: string;
		kicker?: string;
		subtitle?: string;
		headingId?: string;
		as?: 'section' | 'article' | 'nav';
		tone?: 'default' | 'danger';
		flush?: boolean;
		open?: boolean;
		class?: ClassValue;
		bodyClass?: ClassValue;
		badge?: Snippet;
		children: Snippet;
	} = $props();

	const uid = $props.id();
	const resolvedHeadingId = $derived(headingId || `collapsible-heading-${uid}`);
	const panelId = $derived(`collapsible-panel-${uid}`);
</script>

<svelte:element
	this={as}
	class={[
		'card w-full overflow-hidden p-0',
		tone === 'danger' && 'border-danger-border',
		className
	]}
	aria-labelledby={resolvedHeadingId}
>
	<h2 id={resolvedHeadingId} class="m-0">
		<button
			type="button"
			class="flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-surface-subtle motion-reduce:transition-none"
			aria-expanded={open}
			aria-controls={panelId}
			onclick={() => (open = !open)}
		>
			<span class="min-w-0 flex-1">
				{#if kicker}
					<span class="kicker block">{kicker}</span>
				{/if}
				<span class={['display block text-base font-semibold text-ink', kicker && 'mt-0.5']}>
					{title}
				</span>
				{#if subtitle}
					<span class="mt-0.5 block font-sans text-xs font-normal leading-relaxed text-muted">
						{subtitle}
					</span>
				{/if}
			</span>
			<span class="flex shrink-0 items-center gap-2">
				{#if badge}
					{@render badge()}
				{/if}
				<Icon
					name="expand_more"
					class="shrink-0 text-[20px] text-muted transition-transform duration-150 motion-reduce:transition-none {open ? 'rotate-180' : ''}"
				/>
			</span>
		</button>
	</h2>
	{#if open}
		<div id={panelId} class={['border-t border-line', flush ? '' : 'p-4', bodyClass]}>
			{@render children()}
		</div>
	{/if}
</svelte:element>
