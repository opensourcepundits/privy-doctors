<script lang="ts">
	import { Select as BitsSelect } from 'bits-ui';
	import type { ClassValue } from 'svelte/elements';
	import Icon from '#lib/components/Icon.svelte';

	export type SelectOption = {
		value: string | number;
		label: string;
		disabled?: boolean;
	};

	const EMPTY_SENTINEL = '__careos_empty__';

	let {
		id,
		name,
		form,
		required = false,
		disabled = false,
		placeholder = '',
		ariaLabel = '',
		options,
		value = $bindable<string | number>(''),
		onchange,
		class: className = ''
	}: {
		id?: string;
		name?: string;
		form?: string;
		required?: boolean;
		disabled?: boolean;
		placeholder?: string;
		ariaLabel?: string;
		options: readonly SelectOption[];
		value?: string | number;
		onchange?: (next: string | number) => void;
		class?: ClassValue;
	} = $props();

	let invalid = $state(false);
	let triggerEl = $state<HTMLButtonElement | null>(null);

	function encode(v: string | number): string {
		const str = String(v);
		return str === '' ? EMPTY_SENTINEL : str;
	}

	const matched = $derived(options.find((option) => String(option.value) === String(value)));
	const resolved = $derived(matched ?? (placeholder ? undefined : options[0]));
	const shown = $derived(resolved?.label || placeholder || 'Select');
	const submitted = $derived(resolved == null ? '' : String(resolved.value));
	const showInvalid = $derived(invalid && !submitted);
	const bitsValue = $derived(resolved == null ? undefined : encode(resolved.value));
	const bitsItems = $derived(
		options.map((option) => ({
			value: encode(option.value),
			label: option.label,
			disabled: option.disabled
		}))
	);

	function handleValueChange(nextEncoded: string) {
		const raw = nextEncoded === EMPTY_SENTINEL ? '' : nextEncoded;
		const found = options.find((option) => String(option.value) === raw);
		if (!found || found.disabled) return;
		value = found.value;
		invalid = false;
		onchange?.(found.value);
	}
</script>

<div class={['relative min-w-0 w-full', className]}>
	<BitsSelect.Root
		type="single"
		value={bitsValue}
		onValueChange={handleValueChange}
		items={bitsItems}
		{disabled}
		{required}
		loop
	>
		<BitsSelect.Trigger
			bind:ref={triggerEl}
			{id}
			aria-label={ariaLabel || undefined}
			aria-invalid={showInvalid || undefined}
			class={[
				'picker-trigger',
				showInvalid && 'border-danger',
				!resolved && 'text-muted'
			]}
		>
			<span class="picker-label">{shown}</span>
			<Icon name="expand_more" class="picker-chevron" />
		</BitsSelect.Trigger>

		<BitsSelect.Portal>
			<BitsSelect.Content
				sideOffset={4}
				avoidCollisions={true}
				collisionPadding={8}
				class="z-popover max-h-[min(18rem,var(--bits-select-content-available-height))] min-w-[var(--bits-select-anchor-width)] max-w-[calc(100vw-1rem)] overflow-hidden rounded-lg border border-line-strong bg-surface p-1 text-ink shadow-lg animate-slide-in motion-reduce:animate-none"
			>
				<BitsSelect.Viewport class="max-h-[min(17.25rem,var(--bits-select-content-available-height))] overflow-y-auto">
					{#each options as option (String(option.value))}
						{@const itemVal = encode(option.value)}
						<BitsSelect.Item
							value={itemVal}
							label={option.label}
							disabled={option.disabled}
							class="flex min-h-10 cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-2 text-sm text-ink-secondary outline-none select-none data-[highlighted]:bg-brand-wash data-[highlighted]:text-ink data-[selected]:font-semibold data-[selected]:text-brand-strong data-[disabled]:cursor-not-allowed data-[disabled]:text-disabled-fg pointer-coarse:min-h-11"
						>
							{#snippet children({ selected })}
								<span class="min-w-0 truncate">{option.label}</span>
								{#if selected}
									<Icon name="check" class="shrink-0 text-[18px] text-brand" />
								{/if}
							{/snippet}
						</BitsSelect.Item>
					{:else}
						<p class="px-2.5 py-2 text-sm text-muted">No options available</p>
					{/each}
				</BitsSelect.Viewport>
			</BitsSelect.Content>
		</BitsSelect.Portal>
	</BitsSelect.Root>

	{#if name}
		<input
			class="picker-native"
			type="text"
			{name}
			{form}
			{required}
			{disabled}
			value={submitted}
			tabindex="-1"
			aria-hidden="true"
			oninvalid={(event) => {
				event.preventDefault();
				invalid = true;
				triggerEl?.focus();
			}}
		/>
	{/if}
</div>
