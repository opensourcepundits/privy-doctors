<script lang="ts">
	import { enhance } from '$app/forms';
	import EyesOnly from '#lib/components/EyesOnly.svelte';
	import Select from '#lib/components/Select.svelte';
	import { formatDate } from '#lib/format';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let view = $state<'shared' | 'granted'>('shared');
	let moved = $state(false);
	let pickedPrefix = $state('');
	let code = $state('');
	let candidate = $state<{ pid: string; name: string; age: string } | null>(null);
	let lookingUp = $state(false);
	let granting = $state(false);

	const activePrefix = $derived(pickedPrefix || data.prefixes[0] || 'PID-');
	const prefixOptions = $derived([
		...data.prefixes.map((prefix) => ({ value: prefix, label: prefix })),
		{ value: 'EMAIL', label: 'Email' }
	]);
	const switches = [
		['view_chart', 'View chart'],
		['accept_access', 'Accept doctor requests'],
		['add_records', 'Add treatments and scans']
	] as const;

	function closeModal() {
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
</script>

<div class="sticky top-14 z-20 bg-canvas/95 px-4 pt-3 pb-2 backdrop-blur lg:hidden">
	<div class="relative grid grid-cols-2 rounded-full bg-[#E2E8F0] p-1" role="tablist" aria-label="Circle lists">
		<span
			class="circle-pill absolute top-1 bottom-1 left-1 w-[calc(50%-0.25rem)] rounded-full bg-white shadow-sm transition-transform duration-200 ease-out motion-reduce:transition-none {view === 'granted' ? 'translate-x-full' : ''}"
			aria-hidden="true"
		></span>
		<button
			class="relative z-10 rounded-full px-2 py-2 text-sm font-semibold {view === 'shared' ? 'text-brand' : 'text-[#64748B]'}"
			type="button"
			role="tab"
			aria-selected={view === 'shared'}
			onclick={() => show('shared')}
		>
			I have access
		</button>
		<button
			class="relative z-10 rounded-full px-2 py-2 text-sm font-semibold {view === 'granted' ? 'text-brand' : 'text-[#64748B]'}"
			type="button"
			role="tab"
			aria-selected={view === 'granted'}
			onclick={() => show('granted')}
		>
			I granted access
		</button>
	</div>
</div>

<header class="px-4 pt-4 lg:px-0 lg:pt-6">
	<a class="text-sm font-semibold text-brand" href="/patient/profile">Profile</a>
	<h1 class="display mt-2 text-2xl font-bold lg:text-3xl">My circle</h1>
	<p class="mt-1 max-w-2xl text-sm text-[#64748B]">
		Open charts other patients have shared with you, and choose who can open yours.
	</p>
</header>

<div class="grid items-start gap-6 px-4 py-4 lg:grid-cols-2 lg:px-0">
	{#if form?.message}
		<p class="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 lg:col-span-2">{form.message}</p>
	{/if}

	<section class="space-y-3 {view === 'shared' ? (moved ? 'circle-swap' : '') : 'max-lg:hidden'}">
		<div>
			<h2 class="display text-lg font-semibold">Charts you can open</h2>
			<p class="mt-1 text-sm text-[#64748B]">Patients who added you to their circle.</p>
		</div>
		{#if data.preview}
			<p class="text-sm text-[#64748B]">Charts shared with you appear when the patient is signed in.</p>
		{:else if data.sharedWithMe.length}
			{#each data.sharedWithMe as person (person.pid)}
				{@const on = powersOn(person)}
				<article class="card flex items-start justify-between gap-3">
					<div class="min-w-0">
						<p class="font-semibold">{person.name}</p>
						<p class="text-sm text-[#64748B]">{person.pid}</p>
						<p class="mt-2 text-sm {on.length ? 'text-emerald-700' : 'text-[#64748B]'}">
							{on.length ? on.join(' · ') : 'No permissions are turned on'}
						</p>
					</div>
					<a class="btn-sm shrink-0" href="/patient/circle/{person.pid}">Open</a>
				</article>
			{/each}
		{:else}
			<p class="text-sm text-[#64748B]">No charts are shared with you yet.</p>
		{/if}
	</section>

	<section class="space-y-3 {view === 'granted' ? (moved ? 'circle-swap' : '') : 'max-lg:hidden'}">
		<div>
			<h2 class="display text-lg font-semibold">Who can open your chart</h2>
			<p class="mt-1 text-sm text-[#64748B]">Each switch controls what that person can do. You can remove a treatment or scan they added.</p>
		</div>
		{#if data.preview}
			<p class="text-sm text-[#64748B]">Trustees are managed when the patient is signed in.</p>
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
					<label class="block text-sm font-semibold" for="circle-code">Add a patient</label>
					<p class="mt-0.5 text-xs text-[#64748B]">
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
							<div>
								<p class="font-semibold">{person.name}</p>
								<p class="text-sm text-[#64748B]">{person.pid}</p>
							</div>
							<form method="POST" action="?/remove" use:enhance>
								<input type="hidden" name="id" value={person.id} />
								<button class="btn-sm-line" type="submit">Remove</button>
							</form>
						</div>
						<ul class="space-y-2">
							{#each switches as [power, label] (power)}
								{@const on = person[power]}
								<li class="flex items-center justify-between gap-3">
									<span class="text-sm font-semibold">{label}</span>
									<form method="POST" action="?/power" use:enhance>
										<input type="hidden" name="id" value={person.id} />
										<input type="hidden" name="power" value={power} />
										<input type="hidden" name="allow" value={on ? 'no' : 'yes'} />
										<button
											class="relative h-8 w-14 shrink-0 rounded-full {on ? 'bg-brand' : 'bg-[#CBD5E1]'}"
											type="submit"
											role="switch"
											aria-checked={on}
											aria-label="{on ? 'Turn off' : 'Turn on'} {label} for {person.name}"
										>
											<span class="absolute top-1 h-6 w-6 rounded-full bg-white shadow {on ? 'left-7' : 'left-1'}"></span>
										</button>
									</form>
								</li>
							{/each}
						</ul>
					</article>
				{/each}
			{:else}
				<p class="text-sm text-[#64748B]">Nobody can open your chart yet.</p>
			{/if}

			{#if data.added.reports.length || data.added.scans.length}
				<article class="card space-y-3">
					<p class="kicker">Added by your circle</p>
					{#each data.added.reports as item (item.id)}
						<div class="flex items-start justify-between gap-3">
							<div>
								<p class="font-semibold">{item.title}</p>
								<p class="text-sm text-[#64748B]">Treatment · {formatDate(item.when)} · Added by {item.addedBy}</p>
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
							<div>
								<p class="font-semibold">{item.title}</p>
								<p class="text-sm text-[#64748B]">Scan · {formatDate(item.when)} · Added by {item.addedBy}</p>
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

{#if candidate}
	<div
		class="fixed inset-0 z-50 grid place-items-center bg-[#0F172A]/50 p-4"
		role="dialog"
		aria-modal="true"
		aria-labelledby="grant-access-title"
	>
		<div class="w-full max-w-md rounded-xl border border-line bg-white p-5 shadow-xl">
			<div class="flex items-start justify-between gap-3">
				<div>
					<p class="kicker !text-brand">Confirm chart access</p>
					<h2 id="grant-access-title" class="display mt-1 text-xl font-bold text-ink">Grant access to {candidate.name}?</h2>
				</div>
				<button
					class="grid h-8 w-8 shrink-0 place-items-center rounded-md text-muted hover:bg-canvas hover:text-ink"
					type="button"
					aria-label="Close confirmation"
					onclick={closeModal}
				>
					<span class="material-symbols-outlined text-[20px]">close</span>
				</button>
			</div>

			<dl class="mt-4 space-y-2 rounded-lg border border-line bg-canvas p-3.5 text-sm">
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
		</div>
	</div>
{/if}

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
