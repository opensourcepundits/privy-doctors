<script lang="ts">
	import { Popover as BitsPopover } from 'bits-ui';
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
		if (!open) return;
		open = false;
		onOpenChange?.(false);
	}
</script>

<BitsPopover.Root bind:open {onOpenChange}>
	<BitsPopover.Trigger>
		{#snippet child({ props })}
			{@render trigger({ props })}
		{/snippet}
	</BitsPopover.Trigger>

	<BitsPopover.Portal>
		<BitsPopover.Overlay>
			{#snippet child({ props })}
				<button
					{...props}
					type="button"
					tabindex="-1"
					aria-label="Close popover"
					class="fixed inset-0 z-[55] cursor-default border-0 bg-transparent p-0"
					onclick={(event) => {
						event.stopPropagation();
						close();
					}}
				></button>
			{/snippet}
		</BitsPopover.Overlay>
		<BitsPopover.Content
			{side}
			{align}
			{sideOffset}
			avoidCollisions={true}
			{collisionPadding}
			class={[
				'z-popover max-h-[var(--bits-popover-content-available-height)] max-w-[calc(100vw-1rem)] overflow-x-hidden overflow-y-auto rounded-lg border border-line-strong bg-surface text-ink shadow-xl outline-none animate-slide-in motion-reduce:animate-none',
				contentClass
			]}
		>
			{@render children({ close })}
		</BitsPopover.Content>
	</BitsPopover.Portal>
</BitsPopover.Root>
