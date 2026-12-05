<script lang="ts">
	import type { ClassValue } from 'svelte/elements';
	import Calendar from '#lib/components/ui/Calendar.svelte';
	import Popover from '#lib/components/ui/Popover.svelte';
	import Icon from '#lib/components/Icon.svelte';

	let {
		id,
		name,
		form,
		value = $bindable(''),
		min = '',
		max = '',
		required = false,
		disabled = false,
		placeholder = 'Select date',
		ariaLabel = '',
		onchange,
		class: className = '',
		triggerClass = ''
	}: {
		id?: string;
		name?: string;
		form?: string;
		value?: string;
		min?: string;
		max?: string;
		required?: boolean;
		disabled?: boolean;
		placeholder?: string;
		ariaLabel?: string;
		onchange?: (iso: string) => void;
		class?: ClassValue;
		triggerClass?: ClassValue;
	} = $props();

	let open = $state(false);
	let invalid = $state(false);
	let triggerEl = $state<HTMLButtonElement | null>(null);

	function formatIso(iso: string): string {
		if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
		const [y, m, d] = iso.split('-').map(Number);
		const dt = new Date(y, m - 1, d);
		if (Number.isNaN(dt.getTime())) return iso;
		return new Intl.DateTimeFormat('en-US', {
			month: 'short',
			day: 'numeric',
			year: 'numeric'
		}).format(dt);
	}

	const todayIso = $derived.by(() => {
		const now = new Date();
		const y = now.getFullYear();
		const m = String(now.getMonth() + 1).padStart(2, '0');
		const d = String(now.getDate()).padStart(2, '0');
		return `${y}-${m}-${d}`;
	});

	const canPickToday = $derived(
		(!min || todayIso >= min) && (!max || todayIso <= max)
	);

	const formatted = $derived(formatIso(value));
	const showInvalid = $derived(invalid && !value);

	function handleSelect(iso: string) {
		value = iso;
		invalid = false;
		open = false;
		onchange?.(iso);
		triggerEl?.focus();
	}

	function clearDate() {
		value = '';
		invalid = false;
		open = false;
		onchange?.('');
		triggerEl?.focus();
	}
</script>

<div class={['relative min-w-0 w-full', className]}>
	<Popover bind:open align="start" side="bottom" sideOffset={4} contentClass="p-0 w-auto">
		{#snippet trigger({ props })}
			<button
				bind:this={triggerEl}
				{...props}
				{id}
				{disabled}
				type="button"
				aria-label={ariaLabel || undefined}
				data-invalid={showInvalid || undefined}
				class={[
					'picker-trigger',
					showInvalid && 'border-danger',
					!formatted && 'text-muted',
					triggerClass
				]}
			>
				<span class={['picker-label', formatted && 'nums']}>
					{formatted || placeholder}
				</span>
				<Icon name="calendar_month" class="picker-chevron" />
			</button>
		{/snippet}

		<Calendar
			bind:value
			{min}
			{max}
			{disabled}
			onselect={handleSelect}
		/>
		<div class="flex items-center justify-between gap-2 border-t border-line bg-surface-subtle px-3 py-2">
			{#if canPickToday}
				<button
					class="min-h-8 rounded-md px-2 text-xs font-semibold text-brand hover:bg-brand-wash pointer-coarse:min-h-10"
					type="button"
					onclick={() => handleSelect(todayIso)}
				>
					Today
				</button>
			{:else}
				<span></span>
			{/if}
			{#if !required && value}
				<button
					class="min-h-8 rounded-md px-2 text-xs font-semibold text-muted hover:bg-surface-muted hover:text-ink pointer-coarse:min-h-10"
					type="button"
					onclick={clearDate}
				>
					Clear
				</button>
			{/if}
		</div>
	</Popover>

	{#if name}
		<input
			class="picker-native"
			type="text"
			{name}
			{form}
			{required}
			{disabled}
			value={value}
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
