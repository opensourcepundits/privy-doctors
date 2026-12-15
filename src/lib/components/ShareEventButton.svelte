<script lang="ts">
	import { enhance } from '$app/forms';
	import type { ClassValue } from 'svelte/elements';
	import Icon from '#lib/components/Icon.svelte';
	import { formatExactDate } from '#lib/format';

	let {
		kind,
		id,
		pid = '',
		title = '',
		label = '',
		class: className = ''
	}: {
		kind: 'encounter' | 'consultation' | 'report' | 'monitoring';
		id: number;
		pid?: string;
		title?: string;
		label?: string;
		class?: ClassValue;
	} = $props();

	const uid = $props.id();
	const headingId = `share-event-title-${uid}`;
	const linkInputId = `share-event-link-${uid}`;

	let open = $state(false);
	let busy = $state(false);
	let revoking = $state(false);
	let link = $state('');
	let expiresAt = $state<string | null>(null);
	let eventTitle = $state('');
	let copied = $state(false);
	let revokedNotice = $state('');
	let errorMessage = $state('');

	let dialogEl = $state<HTMLDialogElement | null>(null);
	let triggerEl = $state<HTMLButtonElement | null>(null);
	let linkInputEl = $state<HTMLInputElement | null>(null);

	const canNativeShare = $derived(
		typeof navigator !== 'undefined' && typeof navigator.share === 'function'
	);
	const kindLabel = $derived(
		kind === 'report'
			? 'self report'
			: kind === 'monitoring'
				? 'tracking task'
				: 'consultation'
	);
	const displayTitle = $derived(
		eventTitle ||
			title ||
			(kind === 'report'
				? 'Self report'
				: kind === 'monitoring'
					? 'Tracking task'
					: 'Consultation')
	);
	const ariaLabel = $derived(
		title ? `Share ${kindLabel}: ${title}` : `Share ${kindLabel}`
	);

	function shareText() {
		return `View this shared ${kindLabel} (${displayTitle}) on careOS:\n${link}`;
	}

	$effect(() => {
		const el = dialogEl;
		if (!el) return;
		if (open && !el.open) {
			el.showModal();
			linkInputEl?.focus();
		} else if (!open && el.open) {
			el.close();
		}
	});

	function close() {
		open = false;
		triggerEl?.focus();
	}

	function onBackdropClick(event: MouseEvent) {
		event.stopPropagation();
		if (event.target === dialogEl) close();
	}

	function selectInput(event: FocusEvent) {
		if (event.currentTarget instanceof HTMLInputElement) event.currentTarget.select();
	}

	async function copyLink() {
		if (!link) return;
		errorMessage = '';
		try {
			await navigator.clipboard.writeText(link);
			copied = true;
			return;
		} catch {
			const area = document.createElement('textarea');
			area.value = link;
			area.setAttribute('readonly', '');
			area.style.position = 'fixed';
			area.style.left = '-9999px';
			document.body.append(area);
			area.select();
			const ok = document.execCommand('copy');
			area.remove();
			if (ok) {
				copied = true;
				return;
			}
		}
		copied = false;
		linkInputEl?.select();
		errorMessage = 'Select the link and copy it from there.';
	}

	async function nativeShare() {
		if (!link) return;
		errorMessage = '';
		if (!canNativeShare) {
			await copyLink();
			return;
		}
		try {
			await navigator.share({
				title: `Shared ${kindLabel} · careOS`,
				text: `Shared ${kindLabel}: ${displayTitle}`,
				url: link
			});
		} catch (error) {
			if (error instanceof DOMException && error.name === 'AbortError') return;
			await copyLink();
		}
	}

	function openChannel(href: string) {
		if (href.startsWith('http')) {
			window.open(href, '_blank', 'noopener,noreferrer');
			return;
		}
		window.location.href = href;
	}

	function deviceLocalStamp(date = new Date()) {
		const pad = (n: number) => String(n).padStart(2, '0');
		return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
	}

	function enhanceCreate({ formData }: { formData: FormData }) {
		formData.set('device_now', deviceLocalStamp());
		busy = true;
		errorMessage = '';
		revokedNotice = '';
		copied = false;
		return async ({ result }: { result: { type: string; data?: Record<string, unknown> } }) => {
			try {
				if (result.type === 'success' && result.data && typeof result.data.link === 'string') {
					link = result.data.link;
					expiresAt = typeof result.data.expiresAt === 'string' ? result.data.expiresAt : null;
					eventTitle = typeof result.data.eventTitle === 'string' ? result.data.eventTitle : '';
					open = true;
					return;
				}
				if (result.type === 'failure' && result.data && typeof result.data.message === 'string') {
					errorMessage = result.data.message;
					open = true;
					return;
				}
				errorMessage = 'The share link could not be created.';
				open = true;
			} finally {
				busy = false;
			}
		};
	}

	function enhanceRevoke({ formData }: { formData: FormData }) {
		formData.set('device_now', deviceLocalStamp());
		revoking = true;
		errorMessage = '';
		copied = false;
		return async ({ result }: { result: { type: string; data?: Record<string, unknown> } }) => {
			try {
				if (result.type === 'success') {
					link = '';
					expiresAt = null;
					revokedNotice = 'This share link has been revoked and no longer works.';
					return;
				}
				if (result.type === 'failure' && result.data && typeof result.data.message === 'string') {
					errorMessage = result.data.message;
					return;
				}
				errorMessage = 'The share link could not be revoked.';
			} finally {
				revoking = false;
			}
		};
	}
</script>

<div class={['pointer-events-auto relative z-raised inline-flex', className]}>
	<form method="POST" action="/share?/create" use:enhance={enhanceCreate}>
		<input type="hidden" name="kind" value={kind} />
		<input type="hidden" name="id" value={id} />
		{#if pid}
			<input type="hidden" name="pid" value={pid} />
		{/if}
		<button
			bind:this={triggerEl}
			class={label
				? 'btn-sm-line cursor-pointer disabled:cursor-wait disabled:opacity-60'
				: 'grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-md border border-line bg-surface text-brand transition-colors duration-150 hover:border-brand hover:bg-brand-soft disabled:cursor-wait disabled:opacity-60 motion-reduce:transition-none pointer-coarse:h-11 pointer-coarse:w-11'}
			type="submit"
			onclick={(event) => event.stopPropagation()}
			aria-label={ariaLabel}
			aria-haspopup="dialog"
			aria-expanded={open}
			aria-busy={busy}
			title="Share link"
			disabled={busy}
		>
			<Icon
				name={busy && !open ? 'progress_activity' : 'share'}
				class={[label ? 'text-[15px]' : 'text-[18px]', busy && !open && 'animate-spin motion-reduce:animate-none']}
			/>
			{#if label}
				<span>{label}</span>
			{/if}
		</button>
	</form>

	<dialog
		bind:this={dialogEl}
		class="dialog-panel max-w-lg"
		aria-labelledby={headingId}
		onclick={onBackdropClick}
		oncancel={() => (open = false)}
		onclose={() => {
			open = false;
			triggerEl?.focus();
		}}
	>
		<div class="flex items-start justify-between gap-3">
			<div class="min-w-0">
				<p class="kicker text-brand">Share {kindLabel}</p>
				<h2 id={headingId} class="display mt-0.5 text-xl font-bold text-ink">{displayTitle}</h2>
			</div>
			<button
				class="btn-icon shrink-0"
				type="button"
				aria-label="Close share dialog"
				onclick={close}
			>
				<Icon name="close" class="text-[20px]" />
			</button>
		</div>

		<p class="mt-2 text-sm text-muted">
			Anyone with this link can view this single {kindLabel}. People without a careOS account will be prompted to create one for full history access.
		</p>

		{#if errorMessage}
			<p class="mt-3 rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-sm text-danger-fg" role="alert">
				{errorMessage}
			</p>
		{/if}

		{#if revokedNotice}
			<p class="mt-3 rounded-lg border border-line bg-surface-subtle px-3 py-2 text-sm text-ink-secondary" role="status">
				{revokedNotice}
			</p>
		{/if}

		{#if link}
			<label class="mt-4 block text-sm font-semibold text-ink" for={linkInputId}>
				Share link
				<input
					bind:this={linkInputEl}
					class="field mt-1 font-mono text-xs"
					id={linkInputId}
					readonly
					value={link}
					aria-label="Share link"
					onfocus={selectInput}
				/>
			</label>
			{#if expiresAt}
				<p class="mt-1.5 text-xs text-muted">
					Active until <span class="nums font-medium text-ink-secondary">{formatExactDate(expiresAt)}</span>.
				</p>
			{/if}

			<div class={['mt-3 grid gap-2', canNativeShare && 'sm:grid-cols-2']}>
				<button class="btn" type="button" onclick={copyLink}>
					<Icon name={copied ? 'check' : 'content_copy'} class="text-[18px]" />
					{copied ? 'Link copied' : 'Copy link'}
				</button>
				{#if canNativeShare}
					<button class="btn-line" type="button" onclick={nativeShare}>
						<Icon name="ios_share" class="text-[18px]" />
						Share…
					</button>
				{/if}
			</div>

			<div class="mt-2 flex flex-wrap gap-2">
				<button
					class="btn-sm-line"
					type="button"
					onclick={() => openChannel(`https://wa.me/?text=${encodeURIComponent(shareText())}`)}
				>
					WhatsApp
				</button>
				<button
					class="btn-sm-line"
					type="button"
					onclick={() =>
						openChannel(
							`mailto:?subject=${encodeURIComponent(`Shared ${kindLabel}: ${displayTitle}`)}&body=${encodeURIComponent(shareText())}`
						)}
				>
					Email
				</button>
				<button
					class="btn-sm-line"
					type="button"
					onclick={() => openChannel(`sms:?body=${encodeURIComponent(shareText())}`)}
				>
					Text message
				</button>
			</div>

			<div class="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
				<form method="POST" action="/share?/create" use:enhance={enhanceCreate}>
					<input type="hidden" name="kind" value={kind} />
					<input type="hidden" name="id" value={id} />
					{#if pid}
						<input type="hidden" name="pid" value={pid} />
					{/if}
					<input type="hidden" name="rotate" value="1" />
					<button class="text-sm font-semibold text-brand hover:underline disabled:opacity-50" type="submit" disabled={busy || revoking}>
						{busy ? 'Generating…' : 'Generate a new link'}
					</button>
				</form>

				<form method="POST" action="/share?/revoke" use:enhance={enhanceRevoke}>
					<input type="hidden" name="kind" value={kind} />
					<input type="hidden" name="id" value={id} />
					{#if pid}
						<input type="hidden" name="pid" value={pid} />
					{/if}
					<button class="text-sm font-semibold text-danger-fg hover:underline disabled:opacity-50" type="submit" disabled={busy || revoking}>
						{revoking ? 'Revoking…' : 'Revoke link'}
					</button>
				</form>
			</div>
			<p class="mt-1 text-xs text-muted">
				Generating a new link or revoking stops any earlier link from working.
			</p>
		{:else}
			<form class="mt-4" method="POST" action="/share?/create" use:enhance={enhanceCreate}>
				<input type="hidden" name="kind" value={kind} />
				<input type="hidden" name="id" value={id} />
				{#if pid}
					<input type="hidden" name="pid" value={pid} />
				{/if}
				<button class="btn btn-block" type="submit" disabled={busy}>
					{busy ? 'Creating link…' : 'Create a new share link'}
				</button>
			</form>
		{/if}

		<button class="btn-line mt-4" type="button" onclick={close}>Close</button>
	</dialog>
</div>
