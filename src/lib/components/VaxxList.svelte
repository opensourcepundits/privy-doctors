<script lang="ts">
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
		removable = false
	}: {
		shots: Shot[];
		viewer?: 'patient' | 'doctor';
		removable?: boolean;
	} = $props();

	let confirmOpen = $state(false);
	let confirmShotName = $state('');
	let pendingForm = $state<HTMLFormElement | null>(null);
	let confirmedForm: HTMLFormElement | null = null;

	function handleRemoveSubmit(event: SubmitEvent & { currentTarget: HTMLFormElement }, name: string) {
		if (confirmedForm === event.currentTarget) {
			confirmedForm = null;
			return;
		}
		event.preventDefault();
		pendingForm = event.currentTarget;
		confirmShotName = name;
		confirmOpen = true;
	}

	function confirmRemove() {
		const target = pendingForm;
		confirmOpen = false;
		if (!target) return;
		confirmedForm = target;
		target.requestSubmit();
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
					<a class="mt-3 block overflow-hidden rounded-lg border border-line" href="/files/vaccinations/{shot.id}" target="_blank" rel="noreferrer">
						<img class="max-h-64 w-full bg-surface object-contain" src="/files/vaccinations/{shot.id}" alt="Proof for {shot.name}" loading="lazy" decoding="async" />
						<span class="block px-3 py-2 text-xs text-muted">{shot.proof_name}</span>
					</a>
				{/if}
				{#if removable && shot.source === 'self'}
					<form
						class="mt-3"
						method="POST"
						action="?/remove"
						onsubmit={(event) => handleRemoveSubmit(event, shot.name)}
					>
						<input type="hidden" name="id" value={shot.id} />
						<button class="btn-sm-danger" type="submit">
							<Icon name="delete_outline" class="text-[15px]" />
							Remove from chart
						</button>
					</form>
				{/if}
			</li>
		{/each}
	</ul>
{:else}
	<p class="text-sm text-muted">No vaccinations recorded yet.</p>
{/if}

<ConfirmDialog
	bind:open={confirmOpen}
	title="Remove vaccination record?"
	description="Remove {confirmShotName} from your chart?"
	confirmLabel="Remove"
	cancelLabel="Keep"
	tone="danger"
	onconfirm={confirmRemove}
	oncancel={() => (pendingForm = null)}
/>
