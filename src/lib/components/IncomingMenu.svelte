<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import type { IncomingReferral } from '#lib/server/clinic';

	let {
		href = '',
		label = 'Start new consultation',
		referrals
	}: {
		href?: string;
		label?: string;
		referrals: IncomingReferral[];
	} = $props();

	let open = $state(false);
	let root = $state<HTMLDivElement | null>(null);
	let trigger = $state<HTMLButtonElement | null>(null);
	const menuId = $props.id();
	const waiting = $derived(referrals.filter((item) => item.status !== 'completed'));

	function close(returnFocus = false) {
		if (!open) return;
		open = false;
		if (returnFocus) trigger?.focus();
	}

	function onPointerDown(event: PointerEvent) {
		if (!open || !root) return;
		if (event.target instanceof Node && root.contains(event.target)) return;
		close(false);
	}

	function onKeyDown(event: KeyboardEvent) {
		if (open && event.key === 'Escape') {
			event.preventDefault();
			close(true);
		}
	}
</script>

<svelte:window onpointerdown={onPointerDown} onkeydown={onKeyDown} />

<div class="relative h-full w-full min-w-0" bind:this={root}>
	<div class="flex h-full w-full min-w-0">
		{#if href}
			<a class="btn btn-split" {href}>
				<Icon name="add" class="text-lg" />
				{label}
			</a>
		{/if}
		<button
			bind:this={trigger}
			class={href ? 'btn-caret' : 'btn min-w-0 flex-1'}
			type="button"
			aria-haspopup="menu"
			aria-expanded={open}
			aria-controls={open ? menuId : undefined}
			aria-label={waiting.length
				? `Incoming referrals, ${waiting.length} waiting`
				: 'Start a consultation from an incoming referral'}
			onclick={() => (open = !open)}
		>
			{#if !href}<span>Incoming referrals</span>{/if}
			{#if waiting.length}
				<span class="nums rounded-sm bg-surface/20 px-1.5 text-xs leading-5 font-semibold text-surface">{waiting.length}</span>
			{/if}
			<Icon name={open ? 'expand_less' : 'expand_more'} />
		</button>
	</div>
	{#if open}
		<div
			id={menuId}
			class="absolute right-0 left-0 z-30 mt-1.5 min-w-full rounded-lg border border-line-strong bg-surface p-2 shadow-lg"
			role="menu"
		>
			<p class="kicker px-2 py-1">Incoming referrals</p>
			{#each waiting as referral (referral.id)}
				<form method="POST" action="/doctor/referrals?/start" role="none">
					<input type="hidden" name="id" value={referral.id} />
					<button
						class="w-full rounded-md px-2 py-2 text-left transition-colors hover:bg-brand-soft motion-reduce:transition-none"
						type="submit"
						role="menuitem"
					>
						<span class="block text-sm font-semibold text-ink">{referral.first_name} {referral.last_name}</span>
						<span class="block text-xs text-muted">
							{referral.status === 'in_session' ? 'Continue' : 'Start'} · from {referral.from_name} · <span class="nums">{referral.pid}</span>
						</span>
					</button>
				</form>
			{:else}
				<p class="px-2 py-2 text-sm text-muted">No referrals are waiting.</p>
			{/each}
			<a class="btn-sm mt-1" href="/doctor/referrals" role="menuitem" onclick={() => close(false)}>
				All incoming referrals
			</a>
		</div>
	{/if}
</div>
