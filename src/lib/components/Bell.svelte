<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '#lib/components/Icon.svelte';
	import Mention from '#lib/components/Mention.svelte';
	import { formatDate, formatTime } from '#lib/format';

	type Note = {
		id: number;
		title: string;
		body: string;
		created_at: Date | string;
		seen_at: Date | string | null;
		link?: string | null;
	};

	let {
		notes,
		markSeen = ''
	}: {
		notes: Note[];
		markSeen?: string;
	} = $props();

	let open = $state(false);
	let root = $state<HTMLDivElement | null>(null);
	let trigger = $state<HTMLButtonElement | null>(null);
	let formEl = $state<HTMLFormElement | null>(null);
	let markedIds = $state<number[]>([]);
	let freshOnOpenIds = $state<number[]>([]);
	let markedAt = $state<string | null>(null);
	const panelId = $props.id();

	const rows = $derived(
		notes.map((note) => (note.seen_at || !markedIds.includes(note.id) ? note : { ...note, seen_at: markedAt }))
	);
	const unseen = $derived(rows.filter((note) => !note.seen_at).length);

	function commitSeen() {
		const fresh = notes.filter((note) => !note.seen_at && !markedIds.includes(note.id));
		if (!fresh.length || !markSeen) return;
		markedAt = new Date().toISOString();
		markedIds = [...markedIds, ...fresh.map((note) => note.id)];
		formEl?.requestSubmit();
	}

	function close(returnFocus = false) {
		if (!open) return;
		open = false;
		freshOnOpenIds = [];
		commitSeen();
		if (returnFocus) trigger?.focus();
	}

	function toggle() {
		if (open) {
			close(false);
			return;
		}
		freshOnOpenIds = rows.filter((note) => !note.seen_at).map((note) => note.id);
		open = true;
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

	function when(value: Date | string) {
		return `${formatDate(value)} · ${formatTime(value)}`;
	}
</script>

<svelte:window onpointerdown={onPointerDown} onkeydown={onKeyDown} />

<div class={['relative', open && 'z-50']} bind:this={root}>
	<button
		bind:this={trigger}
		class={[
			'relative z-50 grid h-10 w-10 place-items-center rounded-md border bg-surface text-ink transition-colors motion-reduce:transition-none pointer-coarse:h-11 pointer-coarse:w-11',
			open ? 'border-brand bg-brand-wash text-brand' : 'border-line hover:border-line-strong'
		]}
		type="button"
		aria-label={unseen ? `Notifications, ${unseen} unseen` : 'Notifications'}
		aria-expanded={open}
		aria-controls={open ? panelId : undefined}
		onclick={toggle}
	>
		<Icon name={open ? 'notifications_active' : 'notifications'} filled={open} />
		{#if unseen}
			<span class="nums absolute -top-1 -right-1 grid min-w-4 place-items-center rounded-sm bg-brand px-1 text-[10px] leading-4 font-semibold text-surface">
				{unseen > 9 ? '9+' : unseen}
			</span>
		{/if}
	</button>
	{#if markSeen}
		<form
			class="hidden"
			method="POST"
			action={markSeen}
			bind:this={formEl}
			use:enhance={() => {
				return async ({ result }) => {
					if (result.type === 'success') return;
					markedIds = [];
					markedAt = null;
				};
			}}
		></form>
	{/if}
	{#if open}
		<div
			id={panelId}
			role="region"
			aria-label="Notifications"
			class="absolute right-0 z-50 mt-2 w-[min(24rem,calc(100vw-1.5rem))] overflow-hidden rounded-lg border border-line-strong bg-surface shadow-xl"
		>
			<div class="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
				<div>
					<p class="font-semibold text-ink">Notifications</p>
					<p class="text-xs text-muted">
						{freshOnOpenIds.length ? `${freshOnOpenIds.length} new` : 'All caught up'}
					</p>
				</div>
				{#if freshOnOpenIds.length && markSeen}
					<button
						class="text-xs font-semibold text-brand hover:underline"
						type="button"
						onclick={() => {
							freshOnOpenIds = [];
							commitSeen();
						}}
					>
						Mark all read
					</button>
				{/if}
			</div>
			<div class="max-h-96 overflow-y-auto">
				{#each rows as note (note.id)}
					{@const isNew = !note.seen_at || freshOnOpenIds.includes(note.id)}
					<article
						class={[
							'relative border-b border-line px-4 py-3 last:border-b-0',
							isNew && 'bg-brand-wash/60',
							note.link && 'hover:bg-brand-wash'
						]}
					>
						<div class="flex items-start justify-between gap-3">
							<p class="font-semibold text-ink">{note.title}</p>
							<span
								class={[
									'shrink-0 rounded-sm px-1.5 py-0.5 font-mono text-[10px] font-medium tracking-wide uppercase',
									isNew ? 'bg-brand-soft text-brand' : 'bg-surface-muted text-ink-secondary'
								]}
							>
								{isNew ? 'New' : 'Seen'}
							</span>
						</div>
						<p class="mt-1 text-sm text-ink-secondary"><Mention text={note.body} /></p>
						<p class="nums mt-1.5 text-xs text-muted">{when(note.created_at)}</p>
						{#if note.link}
							<a class="absolute inset-0" href={note.link} onclick={() => close(false)} aria-label="Open {note.title}"></a>
							<p class="mt-1.5 inline-flex items-center gap-0.5 text-xs font-semibold text-brand" aria-hidden="true">
								Open
								<Icon name="chevron_right" class="text-[14px]" />
							</p>
						{/if}
					</article>
				{:else}
					<p class="px-4 py-6 text-sm text-muted">No notifications yet.</p>
				{/each}
			</div>
		</div>
	{/if}
</div>
