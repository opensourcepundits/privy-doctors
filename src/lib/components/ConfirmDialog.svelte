<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		open = $bindable(false),
		title,
		description = '',
		confirmLabel = 'Confirm',
		cancelLabel = 'Cancel',
		tone = 'danger',
		busy = false,
		onconfirm,
		oncancel,
		children
	}: {
		open: boolean;
		title: string;
		description?: string;
		confirmLabel?: string;
		cancelLabel?: string;
		tone?: 'danger' | 'brand';
		busy?: boolean;
		onconfirm?: () => void;
		oncancel?: () => void;
		children?: Snippet;
	} = $props();

	let dialogEl = $state<HTMLDialogElement | null>(null);
	const uid = $props.id();
	const titleId = `${uid}-title`;
	const descId = `${uid}-desc`;

	$effect(() => {
		const el = dialogEl;
		if (!el) return;
		if (open && !el.open) el.showModal();
		else if (!open && el.open) el.close();
	});

	function close() {
		if (busy) return;
		open = false;
		oncancel?.();
	}

	function onBackdropClick(event: MouseEvent) {
		if (event.target === dialogEl) close();
	}

	function onDialogCancel(event: Event) {
		if (busy) {
			event.preventDefault();
			return;
		}
		open = false;
		oncancel?.();
	}
</script>

<dialog
	bind:this={dialogEl}
	class="dialog-panel"
	aria-labelledby={titleId}
	aria-describedby={description ? descId : undefined}
	onclick={onBackdropClick}
	oncancel={onDialogCancel}
>
	<h2 id={titleId} class="display text-lg text-ink">{title}</h2>
	{#if description}
		<p id={descId} class="mt-2 text-sm leading-relaxed text-muted">{description}</p>
	{/if}
	{#if children}
		<div class="mt-3 text-sm text-ink-secondary">
			{@render children()}
		</div>
	{/if}
	<div class="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
		<button class="btn-line btn-compact sm:w-auto" type="button" disabled={busy} onclick={close}>
			{cancelLabel}
		</button>
		<button
			class={[tone === 'danger' ? 'btn-danger' : 'btn', 'btn-compact sm:w-auto']}
			type="button"
			disabled={busy}
			onclick={() => onconfirm?.()}
		>
			{busy ? 'Working…' : confirmLabel}
		</button>
	</div>
</dialog>
