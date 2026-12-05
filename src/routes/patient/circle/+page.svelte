<script lang="ts">
	import { enhance } from '$app/forms';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import EyesOnly from '#lib/components/EyesOnly.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import SegmentedControl from '#lib/components/SegmentedControl.svelte';
	import Select from '#lib/components/Select.svelte';
	import { formatDate } from '#lib/format';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let view = $state<'shared' | 'granted'>('shared');
	let moved = $state(false);
	let pickedPrefix = $state('');
	let code = $state('');
	let candidate = $state<{ pid: string; name: string; age: string } | null>(null);
	let candidateDialog = $state<HTMLDialogElement | null>(null);
	let lookingUp = $state(false);
	let granting = $state(false);

	let pendingRemove = $state<{ id: number; name: string } | null>(null);
	let removeOpen = $state(false);
	let removing = $state(false);
	let removeForm = $state<HTMLFormElement | null>(null);

	const activePrefix = $derived(pickedPrefix || data.prefixes[0] || 'PID-');
	const prefixOptions = $derived([
		...data.prefixes.map((prefix) => ({ value: prefix, label: prefix })),
		{ value: 'EMAIL', label: 'Email' }
	]);
	const circleTabs = [
		{ value: 'shared', label: 'I have access' },
		{ value: 'granted', label: 'I granted access' }
	] as const;
	const switches = [
		['view_chart', 'View chart'],
		['accept_access', 'Accept doctor requests'],
		['add_records', 'Add treatments and scans']
	] as const;

	$effect(() => {
		const el = candidateDialog;
		if (!el) return;
		if (candidate && !el.open) el.showModal();
		else if (!candidate && el.open) el.close();
	});

	function closeModal() {
		if (granting) return;
		candidate = null;
	}

	function onCandidateBackdropClick(event: MouseEvent) {
		if (event.target === candidateDialog) closeModal();
	}

	function onCandidateCancel(event: Event) {
		if (granting) {
			event.preventDefault();
			return;
		}
		candidate = null;
	}

	function show(next: 'shared' | 'granted') {
		if (next === view) return;
		moved = true;
		view = next;
	}

	function powersOn(person: { view_chart: boolean; accept_access: boolean; add_records: boolean }) {
		return switches.filter(([power]) => person[power]).map(([, label]) => label);
	}

	function askRemove(person: { id: number; name: string }) {
		pendingRemove = person;
		removeOpen = true;
	}

	function confirmRemove() {
		if (!pendingRemove || !removeForm) return;
		removeForm.requestSubmit();
	}
</script>

<div class="sticky top-14 z-sticky border-b border-line bg-canvas px-4 py-2.5 lg:hidden">
	<SegmentedControl
		mode="tablist"
		tone="brand"
		size="md"
		fullWidth
		ariaLabel="Circle lists"
		options={circleTabs}
		value={view}
		onchange={show}
	/>
</div>

<header class="px-4 pt-4 lg:px-0 lg:pt-6">
	<a class="inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-brand hover:underline pointer-coarse:min-h-11" href="/patient/profile">
		<Icon name="arrow_back" class="text-[18px]" />
		Profile
	</a>
	<h1 class="display mt-1 text-2xl font-bold text-ink lg:text-3xl">My circle</h1>
	<p class="mt-1 max-w-2xl text-sm text-muted">
		Open charts other patients have shared with you, and choose who can open yours.
	</p>
</header>

<div class="grid items-start gap-6 px-4 py-4 lg:grid-cols-2 lg:px-0">
	{#if form?.message}
		<p class="rounded-lg border border-danger-border bg-danger-soft px-4 py-3 text-sm text-danger-fg lg:col-span-2" role="alert">
			{form.message}
		</p>
	{/if}

	<section class="space-y-3 {view === 'shared' ? (moved ? 'circle-swap' : '') : 'max-lg:hidden'}">
		<div>
			<h2 class="display text-lg font-semibold text-ink">Charts you can open</h2>
			<p class="mt-1 text-sm text-muted">Patients who added you to their circle.</p>
		</div>
		{#if data.preview}
			<p class="text-sm text-muted">Charts shared with you appear when the patient is signed in.</p>
		{:else if data.sharedWithMe.length}
			{#each data.sharedWithMe as person (person.pid)}
				{@const on = powersOn(person)}
				<article class="card flex items-start justify-between gap-3">
					<div class="min-w-0">
						<p class="font-semibold text-ink">{person.name}</p>
						<p class="nums text-sm text-muted">{person.pid}</p>
						<p class="mt-2 text-sm {on.length ? 'text-success-fg' : 'text-muted'}">
							{on.length ? on.join(' · ') : 'No permissions are turned on'}
						</p>
					</div>
					<a class="btn-sm shrink-0" href="/patient/circle/{person.pid}">Open</a>
				</article>
			{/each}
		{:else}
			<p class="text-sm text-muted">No charts are shared with you yet.</p>
		{/if}
	</section>

	<section class="space-y-3 {view === 'granted' ? (moved ? 'circle-swap' : '') : 'max-lg:hidden'}">
		<div>
			<h2 class="display text-lg font-semibold text-ink">Who can open your chart</h2>
			<p class="mt-1 text-sm text-muted">Each switch controls what that person can do. You can remove a treatment or scan they added.</p>
		</div>
		{#if data.preview}
			<p class="text-sm text-muted">Trustees are managed when the patient is signed in.</p>
		{:else}
			<form
				class="card space-y-3"
				method="POST"
				action="?/lookup"
				use:enhance={() => {
					lookingUp = true;
					return async ({ result, update }) => {
						lookingUp = false;
						if (result.type === 'success' && result.data && 'candidate' in result.data && result.data.candidate) {
							candidate = result.data.candidate as { pid: string; name: string; age: string };
						}
						await update({ reset: false });
					};
				}}
			>
				<div>
					<label class="block text-sm font-semibold text-ink" for="circle-code">Add a trusted person</label>
					<p class="mt-0.5 text-xs text-muted">
						{#if activePrefix === 'EMAIL'}
							Enter their email address to look up their account before granting access.
						{:else}
							Choose the prefix and enter the number (for example, <span class="nums font-medium text-ink">1001</span>).
						{/if}
					</p>
					<div class="mt-2 grid grid-cols-[7.5rem_minmax(0,1fr)] gap-2">
						<Select
							id="circle-prefix"
							name="prefix"
							bind:value={pickedPrefix}
							options={prefixOptions}
						/>
						<input
							class="field"
							id="circle-code"
							name="code"
							type={activePrefix === 'EMAIL' ? 'email' : 'text'}
							inputmode={activePrefix === 'EMAIL' ? 'email' : 'numeric'}
							required
							autocomplete="off"
							bind:value={code}
							placeholder={activePrefix === 'EMAIL' ? 'name@example.com' : '1001'}
						/>
					</div>
				</div>
				<button class="btn" type="submit" disabled={lookingUp}>
					{lookingUp ? 'Looking up…' : 'Add to my circle'}
				</button>
			</form>

			{#if data.trustees.length}
				{#each data.trustees as person (person.id)}
					<article class="card space-y-3">
						<div class="flex items-start justify-between gap-3">
							<div class="min-w-0">
								<p class="font-semibold text-ink">{person.name}</p>
								<p class="nums text-sm text-muted">{person.pid}</p>
							</div>
							<button
								class="btn-sm-line shrink-0"
								type="button"
								onclick={() => askRemove({ id: person.id, name: person.name })}
							>
								Remove
							</button>
						</div>
						<ul class="space-y-2">
							{#each switches as [power, label] (power)}
								{@const on = person[power]}
								<li class="flex items-center justify-between gap-3">
									<span class="text-sm font-semibold text-ink">{label}</span>
									<form method="POST" action="?/power" use:enhance>
										<input type="hidden" name="id" value={person.id} />
										<input type="hidden" name="power" value={power} />
										<input type="hidden" name="allow" value={on ? 'no' : 'yes'} />
										<button
											class="inline-flex min-h-9 shrink-0 items-center justify-center rounded-full pointer-coarse:min-h-11"
											type="submit"
											role="switch"
											aria-checked={on}
											aria-label="{on ? 'Turn off' : 'Turn on'} {label} for {person.name}"
										>
											<span class="relative block h-8 w-14 rounded-full transition-colors motion-reduce:transition-none {on ? 'bg-brand' : 'bg-line-strong'}">
												<span class="absolute top-1 h-6 w-6 rounded-full bg-surface shadow-sm transition-all motion-reduce:transition-none {on ? 'left-7' : 'left-1'}"></span>
											</span>
										</button>
									</form>
								</li>
							{/each}
						</ul>
					</article>
				{/each}
			{:else}
				<p class="text-sm text-muted">Nobody can open your chart yet.</p>
			{/if}

			{#if data.added.reports.length || data.added.scans.length}
				<article class="card space-y-3">
					<h3 class="display text-sm font-semibold text-ink">Added by your circle</h3>
					{#each data.added.reports as item (item.id)}
						<div class="flex items-start justify-between gap-3">
							<div class="min-w-0">
								<p class="font-semibold text-ink">{item.title}</p>
								<p class="text-sm text-muted">Treatment · {formatDate(item.when)} · Added by {item.addedBy}</p>
							</div>
							<div class="flex shrink-0 items-center gap-2">
								<EyesOnly kind="report" id={item.id} on={item.eyesOnly} back="/patient/circle" />
								<form method="POST" action="?/removeReport" use:enhance>
									<input type="hidden" name="id" value={item.id} />
									<button class="btn-sm-line" type="submit">Remove</button>
								</form>
							</div>
						</div>
					{/each}
					{#each data.added.scans as item (item.id)}
						<div class="flex items-start justify-between gap-3">
							<div class="min-w-0">
								<p class="font-semibold text-ink">{item.title}</p>
								<p class="text-sm text-muted">Scan · {formatDate(item.when)} · Added by {item.addedBy}</p>
							</div>
							<form method="POST" action="?/removeScan" use:enhance>
								<input type="hidden" name="id" value={item.id} />
								<button class="btn-sm-line" type="submit">Remove</button>
							</form>
						</div>
					{/each}
				</article>
			{/if}
		{/if}
	</section>
</div>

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
				removeOpen = false;
				pendingRemove = null;
			}
		};
	}}
>
	<input type="hidden" name="id" value={pendingRemove?.id ?? ''} />
</form>

<ConfirmDialog
	bind:open={removeOpen}
	title={pendingRemove ? `Remove ${pendingRemove.name} from your circle?` : 'Remove trusted person?'}
	description={pendingRemove
		? `${pendingRemove.name} will no longer be able to view your chart, approve clinician requests, or add records.`
		: ''}
	confirmLabel="Remove access"
	tone="danger"
	busy={removing}
	onconfirm={confirmRemove}
	oncancel={() => {
		pendingRemove = null;
	}}
/>

<dialog
	bind:this={candidateDialog}
	class="dialog-panel"
	aria-labelledby="grant-access-title"
	onclick={onCandidateBackdropClick}
	oncancel={onCandidateCancel}
>
	{#if candidate}
		<div class="flex items-start justify-between gap-3">
			<h2 id="grant-access-title" class="display text-xl font-bold text-ink">
				Grant access to {candidate.name}?
			</h2>
			<button
				class="grid h-9 w-9 shrink-0 place-items-center rounded-md text-muted hover:bg-surface-subtle hover:text-ink pointer-coarse:min-h-11 pointer-coarse:min-w-11"
				type="button"
				aria-label="Close confirmation"
				disabled={granting}
				onclick={closeModal}
			>
				<Icon name="close" class="text-[20px]" />
			</button>
		</div>

		<dl class="mt-4 space-y-2 rounded-lg border border-line bg-surface-subtle p-3.5 text-sm">
			<div class="flex items-baseline justify-between gap-3">
				<dt class="text-muted">Name</dt>
				<dd class="font-semibold text-ink">{candidate.name}</dd>
			</div>
			<div class="flex items-baseline justify-between gap-3 border-t border-line pt-2">
				<dt class="text-muted">Age</dt>
				<dd class="nums font-semibold text-ink">{candidate.age || 'Not on file'}</dd>
			</div>
			<div class="flex items-baseline justify-between gap-3 border-t border-line pt-2">
				<dt class="text-muted">Patient ID</dt>
				<dd class="nums font-semibold text-ink">{candidate.pid}</dd>
			</div>
		</dl>

		<p class="mt-3 text-xs leading-relaxed text-muted">
			This adds {candidate.name} to your circle with access to view your chart. You can change or turn off permissions at any time.
		</p>

		<form
			class="mt-4 grid grid-cols-2 gap-2"
			method="POST"
			action="?/add"
			use:enhance={() => {
				granting = true;
				return async ({ result, update }) => {
					granting = false;
					if (result.type === 'redirect' || result.type === 'success') {
						candidate = null;
						code = '';
					}
					await update();
				};
			}}
		>
			<input type="hidden" name="query" value={candidate.pid} />
			<button class="btn-line" type="button" disabled={granting} onclick={closeModal}>Cancel</button>
			<button class="btn" type="submit" disabled={granting}>
				{granting ? 'Granting…' : 'Grant access'}
			</button>
		</form>
	{/if}
</dialog>

<style>
	@media (max-width: 1023px) {
		.circle-swap {
			animation: circle-swap 220ms ease;
		}
	}

	@keyframes circle-swap {
		from {
			opacity: 0;
			transform: translateY(6px);
		}
		to {
			opacity: 1;
			transform: none;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.circle-swap {
			animation: none;
		}
	}
</style>
