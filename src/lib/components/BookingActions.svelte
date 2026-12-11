<script lang="ts">
	import { enhance } from '$app/forms';
	import Badge from '#lib/components/Badge.svelte';
	import Select from '#lib/components/Select.svelte';
	import { dayRelation, formatLongDate, formatTime } from '#lib/format';

	type Slot = { startsAt: string; label: string };

	let {
		id,
		status,
		mode = 'doctor',
		solo = false,
		note = '',
		slots = []
	}: {
		id: number;
		status: string;
		mode?: 'doctor' | 'patient';
		solo?: boolean;
		note?: string | null;
		slots?: Slot[];
	} = $props();

	const days = $derived.by(() => {
		const seen = new Map<string, string>();
		for (const slot of slots) {
			const day = slot.startsAt.slice(0, 10);
			if (!seen.has(day)) seen.set(day, `${dayRelation(day)} · ${formatLongDate(day)}`);
		}
		return [...seen].map(([value, label]) => ({ value, label }));
	});

	let day = $state('');
	let submitting = $state<'accept' | 'decline' | 'cancel' | 'reschedule' | ''>('');
	const chosen = $derived(days.some((item) => item.value === day) ? day : (days[0]?.value ?? ''));
	const times = $derived(slots.filter((slot) => slot.startsAt.slice(0, 10) === chosen));

	let override = $state<'decline' | 'cancel' | 'reschedule' | '' | null>(null);
	const picked = $derived(
		override ?? (status === 'rescheduled' ? 'reschedule' : status === 'declined' ? 'decline' : '')
	);

	function choose(kind: 'decline' | 'cancel' | 'reschedule') {
		override = picked === kind ? '' : kind;
	}

	const approved = $derived(status === 'accepted' || status === 'confirmed');
	const movable = $derived(approved || status === 'rescheduled');
	const cancelable = $derived(status !== 'declined' && status !== 'cancelled');
	const doctorCancelLabel = $derived(status === 'requested' ? 'Decline' : 'Cancel visit');

	function tone(kind: 'approve' | 'decline' | 'reschedule', on: boolean) {
		const base =
			'inline-flex min-h-9 items-center justify-center rounded-md border px-3 py-1.5 text-sm font-semibold transition-colors motion-reduce:transition-none pointer-coarse:min-h-11';
		if (!on) return `${base} border-line-strong bg-surface-muted text-ink-secondary hover:border-field-border hover:text-ink`;
		if (kind === 'approve') return `${base} border-transparent bg-success text-surface hover:bg-success-fg`;
		if (kind === 'decline') return `${base} border-transparent bg-danger text-surface hover:bg-danger-strong`;
		return `${base} border-transparent bg-brand text-surface hover:bg-brand-strong`;
	}
</script>

{#if note}
	<p class="mt-2 text-sm text-muted">{note}</p>
{/if}

{#snippet rescheduleForm()}
	<form
		class="mt-3 grid gap-2"
		method="POST"
		action="?/reschedule"
		use:enhance={() => {
			submitting = 'reschedule';
			return async ({ update }) => {
				try {
					await update();
				} finally {
					submitting = '';
				}
			};
		}}
	>
		<input name="id" type="hidden" value={id} />
		<label class="grid gap-1 text-sm font-medium text-ink-secondary">
			Day
			<Select name="day" bind:value={day} options={days} />
		</label>
		<label class="grid gap-1 text-sm font-medium text-ink-secondary">
			Time
			{#key chosen}
				<Select
					name="starts_at"
					required
					disabled={!times.length}
					placeholder={times.length ? '' : 'No open times'}
					options={times.map((slot) => ({ value: slot.startsAt, label: formatTime(slot.startsAt) }))}
				/>
			{/key}
		</label>
		{#if !times.length}
			<p class="text-xs text-muted">No open times in the next three weeks.</p>
		{/if}
		<button class="btn-sm justify-self-start" type="submit" disabled={!times.length || submitting !== ''}>
			{submitting === 'reschedule' ? 'Moving visit…' : 'Move visit'}
		</button>
	</form>
{/snippet}

{#if mode === 'patient' && cancelable}
	<div class="mt-3 flex flex-wrap items-center gap-2">
		{#if movable}
			<button class={tone('reschedule', picked === 'reschedule')} type="button" aria-expanded={picked === 'reschedule'} onclick={() => choose('reschedule')}>
				Reschedule
			</button>
		{/if}
		<button class={tone('decline', picked === 'cancel')} type="button" aria-expanded={picked === 'cancel'} onclick={() => choose('cancel')}>
			Cancel visit
		</button>
	</div>
	{#if picked === 'reschedule' && movable}
		{@render rescheduleForm()}
	{/if}
	{#if picked === 'cancel'}
		<form
			class="mt-3 grid gap-2"
			method="POST"
			action="?/cancel"
			use:enhance={() => {
				submitting = 'cancel';
				return async ({ update }) => {
					try {
						await update();
					} finally {
						submitting = '';
					}
				};
			}}
		>
			<input name="id" type="hidden" value={id} />
			<label class="grid gap-1 text-sm font-medium text-ink-secondary">
				Note for the clinic
				<textarea class="field min-h-16" name="note" maxlength="240" placeholder="Optional"></textarea>
			</label>
			<button class="btn-sm-danger justify-self-start" type="submit" disabled={submitting !== ''}>
				{submitting === 'cancel' ? 'Cancelling…' : 'Confirm cancellation'}
			</button>
		</form>
	{/if}
{:else if mode === 'doctor' && status !== 'declined' && status !== 'cancelled'}
	<div class="mt-3 flex flex-wrap items-center gap-2">
		{#if approved}
			<Badge tone="success">Approved</Badge>
		{:else}
			<form
				method="POST"
				action="?/accept"
				use:enhance={() => {
					submitting = 'accept';
					return async ({ update }) => {
						try {
							await update();
						} finally {
							submitting = '';
						}
					};
				}}
			>
				<input name="id" type="hidden" value={id} />
				<button class={tone('approve', true)} type="submit" disabled={submitting !== ''}>
					{submitting === 'accept' ? 'Approving…' : 'Approve'}
				</button>
			</form>
		{/if}
		<button class={tone('decline', picked === 'decline')} type="button" aria-expanded={picked === 'decline'} onclick={() => choose('decline')}>
			{doctorCancelLabel}
		</button>
		<button class={tone('reschedule', picked === 'reschedule')} type="button" aria-expanded={picked === 'reschedule'} onclick={() => choose('reschedule')}>
			Reschedule
		</button>
	</div>
	{#if picked === 'decline'}
		<form
			class="mt-3 grid gap-2"
			method="POST"
			action="?/decline"
			use:enhance={() => {
				submitting = 'decline';
				return async ({ update }) => {
					try {
						await update();
					} finally {
						submitting = '';
					}
				};
			}}
		>
			<input name="id" type="hidden" value={id} />
			<label class="grid gap-1 text-sm font-medium text-ink-secondary">
				{solo ? 'Cancellation note' : 'Note for the patient'}
				<textarea class="field min-h-16" name="note" maxlength="240" placeholder="Optional"></textarea>
			</label>
			<button class="btn-sm-danger justify-self-start" type="submit" disabled={submitting !== ''}>
				{submitting === 'decline'
					? status === 'requested'
						? 'Declining…'
						: 'Cancelling…'
					: status === 'requested'
						? 'Decline visit'
						: 'Cancel visit'}
			</button>
		</form>
	{/if}
	{#if picked === 'reschedule'}
		{@render rescheduleForm()}
	{/if}
{/if}
