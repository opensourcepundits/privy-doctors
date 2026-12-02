<script lang="ts">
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
</script>

<form method="POST" action="/patient/privacy">
	<input type="hidden" name="kind" value={kind} />
	{#if kind === 'procedure'}
		<input type="hidden" name="year" value={year} />
		<input type="hidden" name="name" value={name} />
	{:else}
		<input type="hidden" name="id" value={id} />
	{/if}
	<input type="hidden" name="on" value={on ? 'no' : 'yes'} />
	<input type="hidden" name="back" value={back} />
	<button
		class="pointer-events-auto relative z-10 grid h-8 w-8 shrink-0 place-items-center rounded-lg border {on
			? 'border-brand bg-brand-wash text-brand'
			: 'border-[#E2E8F0] bg-white text-[#64748B]'} hover:bg-brand-soft"
		type="submit"
		onclick={(event) => event.stopPropagation()}
		aria-pressed={on}
		title={on ? 'My eyes only. Hidden from your circle.' : 'My eyes only. Your circle can see this.'}
		aria-label={on ? 'My eyes only, hidden from your circle' : 'My eyes only, visible to your circle'}
	>
		<span class="material-symbols-outlined text-[18px]">{on ? 'visibility_off' : 'visibility'}</span>
	</button>
</form>
