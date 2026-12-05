<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';

	let { name, class: className = '' }: { name: string; class?: string } = $props();

	let open = $state(false);
	let busy = $state(false);
	let link = $state('');
	let message = $state('');
	let copied = $state<'message' | 'link' | ''>('');
	let errorMessage = $state('');
	const canShare = $derived(typeof navigator !== 'undefined' && typeof navigator.share === 'function');
	let dialogEl = $state<HTMLDialogElement | null>(null);
	let triggerEl = $state<HTMLButtonElement | null>(null);
	let messageEl = $state<HTMLTextAreaElement | null>(null);

	function draft(colleague: string, href: string) {
		return `${colleague} invited you to careOS.\n\nJoin as a colleague with this link:\n${href}`;
	}

	function outgoing() {
		const text = message.trim();
		if (!link || text.includes(link)) return text;
		return `${text}\n\n${link}`.trim();
	}

	$effect(() => {
		const el = dialogEl;
		if (!el) return;
		if (open && !el.open) {
			el.showModal();
			messageEl?.focus();
		} else if (!open && el.open) {
			el.close();
		}
	});

	function close() {
		open = false;
		triggerEl?.focus();
	}

	function onBackdropClick(event: MouseEvent) {
		if (event.target === dialogEl) close();
	}

	async function load(rotate = false) {
		if (busy) return;
		busy = true;
		errorMessage = '';
		copied = '';
		try {
			const body = new FormData();
			if (rotate) body.set('rotate', '1');
			const response = await fetch('/doctor/invite', { method: 'POST', body });
			const payload = (await response.json().catch(() => null)) as { link?: string; message?: string } | null;
			if (!response.ok || !payload?.link) {
				errorMessage = payload?.message || 'The invite could not be prepared.';
				return;
			}
			const next = payload.link;
			const previous = link;
			if (previous && message.includes(previous)) message = message.replaceAll(previous, next);
			else if (!message || message === draft(name, previous)) message = draft(name, next);
			else message = `${message.trim()}\n\n${next}`;
			link = next;
			open = true;
		} catch {
			errorMessage = 'The invite could not be prepared.';
		} finally {
			busy = false;
		}
	}

	async function copy(value: string, kind: 'message' | 'link') {
		errorMessage = '';
		try {
			await navigator.clipboard.writeText(value);
			copied = kind;
			return;
		} catch {
			const area = document.createElement('textarea');
			area.value = value;
			area.setAttribute('readonly', '');
			area.style.position = 'fixed';
			area.style.left = '-9999px';
			document.body.append(area);
			area.select();
			const ok = document.execCommand('copy');
			area.remove();
			if (ok) {
				copied = kind;
				return;
			}
		}
		copied = '';
		if (kind === 'message') messageEl?.select();
		errorMessage = 'Select the message and copy it from there.';
	}

	async function share() {
		const text = outgoing();
		errorMessage = '';
		if (!canShare) {
			await copy(text, 'message');
			return;
		}
		try {
			await navigator.share({ title: 'Join careOS', text });
		} catch (error) {
			if (error instanceof DOMException && error.name === 'AbortError') return;
			await copy(text, 'message');
		}
	}

	function openChannel(href: string) {
		if (href.startsWith('http')) {
			window.open(href, '_blank', 'noopener,noreferrer');
			return;
		}
		window.location.href = href;
	}

	function select(event: FocusEvent) {
		if (event.currentTarget instanceof HTMLInputElement) event.currentTarget.select();
	}
</script>

<div class={className}>
	<button
		bind:this={triggerEl}
		class="btn-line"
		type="button"
		aria-haspopup="dialog"
		aria-expanded={open}
		disabled={busy}
		onclick={() => load(false)}
	>
		<Icon name={busy && !open ? 'progress_activity' : 'person_add'} class="text-lg" />
		Invite a Colleague
	</button>
	{#if errorMessage && !open}
		<p class="mt-2 text-sm text-danger-fg" role="alert">{errorMessage}</p>
	{/if}

	<dialog
		bind:this={dialogEl}
		class="dialog-panel max-w-lg"
		aria-labelledby="invite-colleague-title"
		onclick={onBackdropClick}
		oncancel={() => (open = false)}
		onclose={() => {
			open = false;
			triggerEl?.focus();
		}}
	>
		<p class="kicker">Colleague</p>
		<h2 id="invite-colleague-title" class="display mt-1 text-xl text-ink">Invite a Colleague</h2>
		<p class="mt-1 text-sm text-muted">
			This message is ready to send. The link opens a colleague account directly and works once.
		</p>
		<label class="mt-4 block text-sm font-semibold text-ink" for="invite-message">
			Message
			<textarea class="field mt-1" id="invite-message" bind:this={messageEl} bind:value={message}></textarea>
		</label>
		<label class="mt-3 block text-sm font-semibold text-ink" for="invite-link">
			Direct link
			<input class="field mt-1" id="invite-link" readonly value={link} aria-label="Direct invite link" onfocus={select} />
		</label>
		<div class={['mt-3 grid gap-2', canShare && 'sm:grid-cols-2']}>
			{#if canShare}
				<button class="btn" type="button" onclick={share}>
					<Icon name="ios_share" class="text-lg" />
					Share message
				</button>
			{/if}
			<button class={canShare ? 'btn-line' : 'btn'} type="button" onclick={() => copy(outgoing(), 'message')}>
				<Icon name={copied === 'message' ? 'check' : 'content_copy'} class="text-lg" />
				{copied === 'message' ? 'Message copied' : 'Copy message'}
			</button>
		</div>
		<div class="mt-2 flex flex-wrap gap-2">
			<button class="btn-sm" type="button" onclick={() => copy(link, 'link')}>
				{copied === 'link' ? 'Link copied' : 'Copy link'}
			</button>
			<button class="btn-sm" type="button" onclick={() => openChannel(`https://wa.me/?text=${encodeURIComponent(outgoing())}`)}>
				WhatsApp
			</button>
			<button
				class="btn-sm"
				type="button"
				onclick={() => openChannel(`mailto:?subject=${encodeURIComponent(`${name} invited you to careOS`)}&body=${encodeURIComponent(outgoing())}`)}
			>
				Email
			</button>
			<button class="btn-sm" type="button" onclick={() => openChannel(`sms:?body=${encodeURIComponent(outgoing())}`)}>
				Text message
			</button>
		</div>
		{#if errorMessage}
			<p class="mt-3 text-sm text-danger-fg" role="alert">{errorMessage}</p>
		{/if}
		<div class="mt-4 border-t border-line pt-3">
			<button class="text-sm font-semibold text-brand hover:underline" type="button" disabled={busy} onclick={() => load(true)}>
				{busy ? 'Preparing a new link…' : 'Generate a new link'}
			</button>
			<p class="mt-1 text-xs text-muted">
				A new link replaces this one. A link you already sent will stop working.
			</p>
		</div>
		<button class="btn-line mt-4" type="button" onclick={close}>Close</button>
	</dialog>
</div>
