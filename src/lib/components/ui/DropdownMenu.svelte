<script lang="ts">
	import { DropdownMenu as BitsDropdownMenu } from 'bits-ui';
	import type { Snippet } from 'svelte';
	import type { ClassValue } from 'svelte/elements';

	let {
		open = $bindable(false),
		onOpenChange,
		side = 'bottom',
		align = 'end',
		sideOffset = 6,
		collisionPadding = 8,
		contentClass = '',
		trigger,
		children
	}: {
		open?: boolean;
		onOpenChange?: (next: boolean) => void;
		side?: 'top' | 'right' | 'bottom' | 'left';
		align?: 'start' | 'center' | 'end';
		sideOffset?: number;
		collisionPadding?: number;
		contentClass?: ClassValue;
		trigger: Snippet<[{ props: Record<string, unknown> }]>;
		children: Snippet<[{ close: () => void }]>;
	} = $props();

	function close() {
		open = false;
	}
</script>

<BitsDropdownMenu.Root bind:open {onOpenChange}>
	<BitsDropdownMenu.Trigger>
		{#snippet child({ props })}
			{@render trigger({ props })}
		{/snippet}
	</BitsDropdownMenu.Trigger>

	<BitsDropdownMenu.Portal>
		<BitsDropdownMenu.Content
			{side}
			{align}
			{sideOffset}
			avoidCollisions={true}
			{collisionPadding}
			class={[
				'z-popover max-h-[var(--bits-dropdown-menu-content-available-height)] min-w-[14rem] max-w-[calc(100vw-1rem)] overflow-x-hidden overflow-y-auto rounded-lg border border-line-strong bg-surface p-1.5 text-ink shadow-lg outline-none animate-slide-in motion-reduce:animate-none',
				contentClass
			]}
		>
			{@render children({ close })}
		</BitsDropdownMenu.Content>
	</BitsDropdownMenu.Portal>
</BitsDropdownMenu.Root>
