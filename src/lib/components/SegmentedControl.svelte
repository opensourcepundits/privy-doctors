<script lang="ts" generics="T extends string = string">
	import Icon from '#lib/components/Icon.svelte';

	type SegmentOption<V extends string> = {
		value: V;
		label: string;
		icon?: string;
		badge?: number | string;
		disabled?: boolean;
	};

	let {
		options,
		value = $bindable(),
		ariaLabel,
		mode = 'group',
		tone = 'ink',
		size = 'sm',
		fullWidth = false,
		onchange,
		class: className = ''
	}: {
		options: readonly SegmentOption<T>[];
		value: T;
		ariaLabel: string;
		mode?: 'group' | 'tablist';
		tone?: 'ink' | 'brand';
		size?: 'sm' | 'md';
		fullWidth?: boolean;
		onchange?: (next: T) => void;
		class?: string;
	} = $props();

	let root = $state<HTMLDivElement | null>(null);

	function select(option: SegmentOption<T>) {
		if (option.disabled || option.value === value) return;
		value = option.value;
		onchange?.(option.value);
	}

	function onKeyDown(event: KeyboardEvent, index: number) {
		if (mode !== 'tablist') return;
		let step = 0;
		if (event.key === 'ArrowRight') step = 1;
		else if (event.key === 'ArrowLeft') step = -1;
		else if (event.key === 'Home') step = -options.length;
		else if (event.key === 'End') step = options.length;
		else return;

		event.preventDefault();
		const enabledIndices = options
			.map((opt, idx) => (opt.disabled ? -1 : idx))
			.filter((idx) => idx >= 0);
		if (!enabledIndices.length) return;

		let targetIdx: number;
		if (event.key === 'Home') targetIdx = enabledIndices[0];
		else if (event.key === 'End') targetIdx = enabledIndices[enabledIndices.length - 1];
		else {
			const pos = enabledIndices.indexOf(index);
			targetIdx = enabledIndices[(pos + step + enabledIndices.length) % enabledIndices.length];
		}

		const next = options[targetIdx];
		if (!next) return;
		select(next);
		const btn = root?.querySelector<HTMLButtonElement>(`[data-segment-index="${targetIdx}"]`);
		btn?.focus();
	}
</script>

<div
	bind:this={root}
	role={mode}
	aria-label={ariaLabel}
	class={[
		fullWidth ? 'grid w-full' : 'inline-flex w-fit max-w-full',
		'gap-0.5 rounded-lg border border-line-strong bg-surface p-0.5',
		className
	]}
	style:grid-template-columns={fullWidth ? `repeat(${options.length}, minmax(0, 1fr))` : undefined}
>
	{#each options as option, index (option.value)}
		{@const active = option.value === value}
		<button
			type="button"
			data-segment-index={index}
			role={mode === 'tablist' ? 'tab' : undefined}
			aria-selected={mode === 'tablist' ? active : undefined}
			aria-pressed={mode === 'group' ? active : undefined}
			tabindex={mode === 'tablist' ? (active ? 0 : -1) : undefined}
			disabled={option.disabled}
			onclick={() => select(option)}
			onkeydown={(event) => onKeyDown(event, index)}
			class={[
				'inline-flex min-w-0 items-center justify-center gap-1.5 rounded-md font-semibold transition-colors motion-reduce:transition-none',
				fullWidth && 'w-full',
				size === 'sm' ? 'min-h-8 px-2.5 py-1 text-xs pointer-coarse:min-h-10' : 'min-h-10 px-3 py-1.5 text-sm pointer-coarse:min-h-11',
				active
					? tone === 'brand'
						? 'bg-brand text-surface'
						: 'bg-ink text-surface'
					: 'text-ink-secondary hover:bg-surface-subtle hover:text-ink',
				option.disabled && 'cursor-not-allowed opacity-50'
			]}
		>
			{#if option.icon}
				<Icon name={option.icon} class="text-[16px]" />
			{/if}
			<span class="truncate">{option.label}</span>
			{#if option.badge !== undefined && option.badge !== ''}
				<span
					class={[
						'nums rounded-sm px-1 text-[10px] leading-4 font-semibold',
						active ? 'bg-surface/20 text-surface' : 'bg-surface-muted text-ink-secondary'
					]}
				>
					{option.badge}
				</span>
			{/if}
		</button>
	{/each}
</div>
