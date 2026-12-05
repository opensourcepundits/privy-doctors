<script lang="ts">
	import type { ClassValue } from 'svelte/elements';
	import UiSelect, { type SelectOption } from '#lib/components/ui/Select.svelte';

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
</script>

<UiSelect
	{id}
	{name}
	{form}
	{required}
	{disabled}
	{placeholder}
	{ariaLabel}
	{options}
	bind:value
	{onchange}
	class={className}
/>
