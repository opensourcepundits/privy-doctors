<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '#lib/components/Icon.svelte';

	let {
		kind,
		id = 0,
		year = '',
		name = '',
		on,
		back
	}: {
		kind: 'encounter' | 'prescription' | 'report' | 'lab' | 'imaging' | 'vaccination' | 'procedure' | 'monitoring';
		id?: number;
		year?: string;
		name?: string;
		on: boolean;
		back: string;
	} = $props();

	let pending = $state(false);
	let active = $derived(on);
</script>

<form
	method="POST"
	action="/patient/privacy"
	use:enhance={() => {
		pending = true;
		active = !active;
		return async ({ update }) => {
			try {
				await update({ reset: false });
			} finally {
				pending = false;
			}
		};
	}}
>
	<input type="hidden" name="kind" value={kind} />
	{#if kind === 'procedure'}
		<input type="hidden" name="year" value={year} />
		<input type="hidden" name="name" value={name} />
	{:else}
		<input type="hidden" name="id" value={id} />
	{/if}
	<input type="hidden" name="on" value={active ? 'no' : 'yes'} />
	<input type="hidden" name="back" value={back} />
	<button
		class={[
			'pointer-events-auto relative z-raised inline-flex min-h-9 shrink-0 items-center gap-1 rounded-md border px-2 text-xs font-semibold transition-colors motion-reduce:transition-none pointer-coarse:min-h-11 pointer-coarse:px-2.5',
			active
				? 'border-brand bg-brand-wash text-brand-strong'
				: 'border-field-border bg-surface text-ink-secondary hover:border-brand hover:bg-brand-wash hover:text-brand'
		]}
		type="submit"
		disabled={pending}
		onclick={(event) => event.stopPropagation()}
		aria-pressed={active}
		title={active ? 'Hidden from My Circle (only you and your doctors can see this).' : 'Visible to My Circle (click to hide from family/caregivers).'}
		aria-label={active ? 'Hidden from My Circle. Activate to share with your circle.' : 'Visible to My Circle. Activate to hide from your circle.'}
	>
		<Icon name={active ? 'lock' : 'group'} class="text-[16px]" />
		<span>{active ? 'Private' : 'Circle'}</span>
	</button>
</form>
