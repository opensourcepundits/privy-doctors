<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';

	let {
		id,
		name = 'password',
		autocomplete = 'current-password',
		required = false,
		minlength,
		describedBy,
		placeholder,
		class: className = ''
	}: {
		id: string;
		name?: string;
		autocomplete?: 'current-password' | 'new-password';
		required?: boolean;
		minlength?: number;
		describedBy?: string;
		placeholder?: string;
		class?: string;
	} = $props();

	let shown = $state(false);
</script>

<div class={['relative', className]}>
	<input
		class="field pr-12"
		{id}
		{name}
		type={shown ? 'text' : 'password'}
		{autocomplete}
		{required}
		{minlength}
		{placeholder}
		aria-describedby={describedBy}
	/>
	<button
		class="absolute top-1/2 right-1.5 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-md text-muted transition-colors hover:bg-surface-muted hover:text-ink motion-reduce:transition-none pointer-coarse:h-11 pointer-coarse:w-11"
		type="button"
		aria-label={shown ? 'Hide password' : 'Show password'}
		aria-pressed={shown}
		onclick={() => (shown = !shown)}
	>
		<Icon name={shown ? 'visibility_off' : 'visibility'} class="text-[20px]" />
	</button>
</div>
