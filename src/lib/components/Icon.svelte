<script lang="ts">
	import type { ClassValue } from 'svelte/elements';

	let {
		name,
		filled = false,
		label = '',
		class: className = ''
	}: {
		name: string;
		filled?: boolean;
		label?: string;
		class?: ClassValue;
	} = $props();
</script>

<span
	class={['material-symbols-outlined', filled && 'fill', className]}
	aria-hidden={label ? undefined : 'true'}
	role={label ? 'img' : undefined}
	aria-label={label || undefined}
>{name}</span>
