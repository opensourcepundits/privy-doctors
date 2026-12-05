<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';

	type Option = { value: string | number; label: string; disabled?: boolean };

	let {
		id,
		name,
		required = false,
		disabled = false,
		placeholder = '',
		options,
		value = $bindable(''),
		class: className = ''
	}: {
		id?: string;
		name?: string;
		required?: boolean;
		disabled?: boolean;
		placeholder?: string;
		options: Option[];
		value?: string | number;
		class?: string;
	} = $props();

	let open = $state(false);
	let active = $state(-1);
	let root = $state<HTMLDivElement | null>(null);
	let trigger = $state<HTMLButtonElement | null>(null);
	let menu = $state<HTMLUListElement | null>(null);
	let native = $state<HTMLSelectElement | null>(null);
	const listId = $props.id();

	const matched = $derived(options.find((option) => String(option.value) === String(value)));
	const resolved = $derived(matched ?? (placeholder ? undefined : options[0]));
	const shown = $derived(resolved?.label || placeholder || 'Select');
	const submitted = $derived(resolved == null ? '' : String(resolved.value));
	const hasEmpty = $derived(options.some((option) => String(option.value) === ''));
	const activeDescendant = $derived(open && active >= 0 ? `${listId}-${active}` : undefined);

	$effect(() => {
		const next = submitted;
		const node = native;
		if (!node || node.value === next) return;
		node.value = next;
	});

	$effect(() => {
		if (!open) return;
		const index = active;
		menu?.querySelector(`[data-index="${index}"]`)?.scrollIntoView({ block: 'nearest' });
	});

	function close(returnFocus = false) {
		open = false;
		if (returnFocus) trigger?.focus();
	}

	function toggle() {
		if (disabled) return;
		if (open) {
			close(false);
			return;
		}
		const index = options.findIndex((option) => resolved != null && String(option.value) === String(resolved.value));
		active = index >= 0 ? index : options.findIndex((option) => !option.disabled);
		open = true;
	}

	function choose(option: Option) {
		if (option.disabled || disabled) return;
		value = option.value;
		close(true);
		root?.classList.remove('picker-invalid');
	}

	function onWindow(event: PointerEvent) {
		if (!open || !root) return;
		if (event.target instanceof Node && root.contains(event.target)) return;
		close(false);
	}

	function move(step: number) {
		if (!options.length) return;
		let next = active;
		for (let i = 0; i < options.length; i += 1) {
			next = (next + step + options.length) % options.length;
			if (!options[next]?.disabled) {
				active = next;
				return;
			}
		}
	}

	function jumpEdge(fromStart: boolean) {
		const indices = options.map((opt, idx) => (opt.disabled ? -1 : idx)).filter((idx) => idx >= 0);
		if (!indices.length) return;
		active = fromStart ? indices[0] : indices[indices.length - 1];
	}

	function onKey(event: KeyboardEvent) {
		if (disabled) return;
		if (event.key === 'Escape' && open) {
			event.preventDefault();
			close(true);
			return;
		}
		if (event.key === 'Tab' && open) {
			close(false);
			return;
		}
		if (!open && (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ')) {
			event.preventDefault();
			toggle();
			return;
		}
		if (!open) return;
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			move(event.key === 'ArrowDown' ? 1 : -1);
		} else if (event.key === 'Home') {
			event.preventDefault();
			jumpEdge(true);
		} else if (event.key === 'End') {
			event.preventDefault();
			jumpEdge(false);
		} else if (event.key === 'Enter' || event.key === ' ') {
			event.preventDefault();
			const option = options[active];
			if (option) choose(option);
		}
	}
</script>

<svelte:window onpointerdown={onWindow} />

<div class={['picker', className]} bind:this={root}>
	<button
		bind:this={trigger}
		class="picker-trigger"
		type="button"
		role="combobox"
		{id}
		{disabled}
		aria-haspopup="listbox"
		aria-expanded={open}
		aria-controls={open ? listId : undefined}
		aria-activedescendant={activeDescendant}
		aria-required={required}
		onclick={toggle}
		onkeydown={onKey}
	>
		<span class={['picker-label', !resolved && 'text-muted']}>{shown}</span>
		<Icon name={open ? 'expand_less' : 'expand_more'} class="picker-chevron" />
	</button>
	{#if open}
		<ul class="picker-menu" id={listId} role="listbox" bind:this={menu}>
			{#each options as option, index (String(option.value))}
				{@const isCurrent = resolved != null && String(option.value) === String(resolved.value)}
				<li role="none">
					<button
						class={['picker-option', index === active && 'is-active', isCurrent && 'is-current']}
						type="button"
						role="option"
						id="{listId}-{index}"
						data-index={index}
						tabindex="-1"
						aria-selected={isCurrent}
						disabled={option.disabled}
						onclick={() => choose(option)}
					>
						{option.label}
					</button>
				</li>
			{/each}
		</ul>
	{/if}
	{#if name}
		<select
			class="picker-native"
			{name}
			{required}
			{disabled}
			tabindex="-1"
			aria-hidden="true"
			bind:this={native}
			oninvalid={() => root?.classList.add('picker-invalid')}
		>
			{#if !hasEmpty}
				<option value="">{placeholder || 'Select'}</option>
			{/if}
			{#each options as option (String(option.value))}
				<option value={option.value} disabled={option.disabled}>{option.label}</option>
			{/each}
		</select>
	{/if}
</div>
