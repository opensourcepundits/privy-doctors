<script lang="ts">
	import { enhance } from '$app/forms';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { isoDate } from '#lib/format';

	type Shot = {
		id: number;
		name: string;
		given_on: Date | string | null;
		source: string;
		note: string | null;
		lot: string | null;
		site: string | null;
		proof_name: string | null;
		doctor_name: string | null;
		credentials: string | null;
	};

	let {
		shots,
		viewer = 'patient',
		removable = false,
		fileBase = '/files'
	}: {
		shots: Shot[];
		viewer?: 'patient' | 'doctor';
		removable?: boolean;
		fileBase?: string;
	} = $props();

	let confirmOpen = $state(false);
	let removing = $state(false);
	let pendingShot = $state<{ id: number; name: string } | null>(null);
	let removeForm = $state<HTMLFormElement | null>(null);

	function askRemove(shot: { id: number; name: string }) {
		pendingShot = shot;
		confirmOpen = true;
	}

	function confirmRemove() {
		if (!pendingShot) return;
		removeForm?.requestSubmit();
	}

	function calendarDate(value: Date | string | null) {
		const iso = isoDate(value);
		if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
		const [year, month, day] = iso.split('-').map(Number);
		return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(year, month - 1, day));
	}

	function sourceLabel(source: string) {
		if (source === 'given') return 'Given in clinic';
		if (source === 'self') return viewer === 'doctor' ? 'Added by the patient' : 'Added by you';
		if (source === 'ordered') return 'Ordered, then recorded';
		return 'Recorded';
	}
</script>

{#if shots.length}
	<ul class="space-y-3">
		{#each shots as shot (shot.id)}
			<li class="card">
				<div class="flex items-start justify-between gap-3">
					<div>
						<p class="font-semibold text-ink">{shot.name}</p>
						<p class="text-sm text-muted">
							{sourceLabel(shot.source)}{#if shot.given_on} · <span class="nums">{calendarDate(shot.given_on)}</span>{/if}
						</p>
					</div>
					<Icon name="vaccines" class="text-brand" />
				</div>
				{#if shot.doctor_name}
					<p class="mt-2 text-sm text-ink">{shot.doctor_name}{shot.credentials ? `, ${shot.credentials}` : ''}</p>
				{/if}
				{#if shot.site || shot.lot}
					<p class="nums mt-1 text-sm text-muted">{[shot.site, shot.lot ? `Lot ${shot.lot}` : ''].filter(Boolean).join(' · ')}</p>
				{/if}
				{#if shot.note}<p class="mt-1 text-sm text-ink-secondary">{shot.note}</p>{/if}
				{#if shot.proof_name}
					<a class="mt-3 block overflow-hidden rounded-lg border border-line" href="{fileBase}/vaccinations/{shot.id}" target="_blank" rel="noreferrer">
						<img class="max-h-64 w-full bg-surface object-contain" src="{fileBase}/vaccinations/{shot.id}" alt="Proof for {shot.name}" loading="lazy" decoding="async" />
						<span class="block px-3 py-2 text-xs text-muted">{shot.proof_name}</span>
					</a>
				{/if}
				{#if removable && shot.source === 'self'}
					<div class="mt-3">
						<button
							class="btn-icon-danger"
							type="button"
							aria-label="Remove from chart"
							title="Remove from chart"
							onclick={() => askRemove({ id: shot.id, name: shot.name })}
						>
							<Icon name="delete_outline" class="text-[18px]" />
						</button>
					</div>
				{/if}
			</li>
		{/each}
	</ul>
{:else}
	<p class="text-sm text-muted">No vaccinations recorded yet.</p>
{/if}

<form
	bind:this={removeForm}
	class="hidden"
	method="POST"
	action="?/remove"
	use:enhance={() => {
		removing = true;
		return async ({ update }) => {
			try {
				await update();
			} finally {
				removing = false;
				confirmOpen = false;
				pendingShot = null;
			}
		};
	}}
>
	<input type="hidden" name="id" value={pendingShot?.id ?? ''} />
</form>

<ConfirmDialog
	bind:open={confirmOpen}
	title="Remove vaccination record?"
	description={pendingShot ? `Remove "${pendingShot.name}" from your chart?` : 'Remove this vaccination record from your chart?'}
	confirmLabel="Remove from chart"
	cancelLabel="Keep"
	tone="danger"
	busy={removing}
	onconfirm={confirmRemove}
	oncancel={() => (pendingShot = null)}
/>
