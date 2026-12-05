<script lang="ts">
	import { DropdownMenu as BitsDropdownMenu } from 'bits-ui';
	import Icon from '#lib/components/Icon.svelte';
	import DropdownMenu from '#lib/components/ui/DropdownMenu.svelte';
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
	let startForm = $state<HTMLFormElement | null>(null);
	let startIdInput = $state<HTMLInputElement | null>(null);
	const waiting = $derived(referrals.filter((item) => item.status !== 'completed'));

	function startReferral(id: number) {
		if (!startForm || !startIdInput) return;
		startIdInput.value = String(id);
		startForm.requestSubmit();
	}
</script>

<div class="relative h-full w-full min-w-0">
	<div class="flex h-full w-full min-w-0">
		{#if href}
			<a class="btn btn-split" {href}>
				<Icon name="add" class="text-lg" />
				{label}
			</a>
		{/if}

		<DropdownMenu
			bind:open
			align="end"
			side="bottom"
			sideOffset={6}
			contentClass="min-w-[16rem] p-2"
		>
			{#snippet trigger({ props })}
				<button
					{...props}
					class={href ? 'btn-caret' : 'btn min-w-0 flex-1'}
					type="button"
					aria-label={waiting.length
						? `Incoming referrals, ${waiting.length} waiting`
						: 'Start a consultation from an incoming referral'}
				>
					{#if !href}<span>Incoming referrals</span>{/if}
					{#if waiting.length}
						<span class="nums rounded-sm bg-surface/20 px-1.5 text-xs leading-5 font-semibold text-surface">{waiting.length}</span>
					{/if}
					<Icon name={open ? 'expand_less' : 'expand_more'} />
				</button>
			{/snippet}

			<p class="kicker px-2 py-1">Incoming referrals</p>
				{#each waiting as referral (referral.id)}
					<BitsDropdownMenu.Item
						textValue={`${referral.first_name} ${referral.last_name} ${referral.pid}`}
						onSelect={() => startReferral(referral.id)}
						class="w-full cursor-pointer rounded-md px-2 py-2 text-left outline-none transition-colors data-[highlighted]:bg-brand-soft motion-reduce:transition-none"
					>
						<span class="block text-sm font-semibold text-ink">{referral.first_name} {referral.last_name}</span>
						<span class="block text-xs text-muted">
							{referral.status === 'in_session' ? 'Continue' : 'Start'} · from {referral.from_name} · <span class="nums">{referral.pid}</span>
						</span>
					</BitsDropdownMenu.Item>
				{:else}
					<p class="px-2 py-2 text-sm text-muted">No referrals are waiting.</p>
				{/each}
				<BitsDropdownMenu.Separator class="my-1.5 h-px bg-line" />
				<BitsDropdownMenu.Item textValue="All incoming referrals">
					{#snippet child({ props })}
						<a
							{...props}
							class="btn-sm w-full justify-center outline-none data-[highlighted]:bg-brand-strong"
							href="/doctor/referrals"
						>
							All incoming referrals
						</a>
					{/snippet}
			</BitsDropdownMenu.Item>
		</DropdownMenu>
	</div>

	<form class="hidden" method="POST" action="/doctor/referrals?/start" bind:this={startForm}>
		<input type="hidden" name="id" bind:this={startIdInput} value="" />
	</form>
</div>
