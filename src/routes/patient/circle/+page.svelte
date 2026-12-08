<script lang="ts">
	import { applyAction, enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { onMount, tick } from 'svelte';
	import jsQR from 'jsqr';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import EyesOnly from '#lib/components/EyesOnly.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import SegmentedControl from '#lib/components/SegmentedControl.svelte';
	import { formatDate } from '#lib/format';
	import type { PageProps } from './$types';

	type Candidate = {
		pid: string;
		name: string;
		age: string;
		method: 'qr' | 'code';
		token: string;
	};

	type CodeDetector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue?: string }[]> };

	let { data, form }: PageProps = $props();
	let view = $state<'shared' | 'granted'>('shared');
	let moved = $state(false);
	let code = $state('');
	let candidate = $state<Candidate | null>(null);
	let candidateDialog = $state<HTMLDialogElement | null>(null);
	let lookingUpCode = $state(false);
	let lookingUpScan = $state(false);
	let granting = $state(false);

	let stage = $state<HTMLDivElement | null>(null);
	let video = $state<HTMLVideoElement | null>(null);
	let scanForm = $state<HTMLFormElement | null>(null);
	let scanning = $state(false);
	let shown = $state(false);
	let cameraError = $state('');
	let payload = $state('');
	let stream: MediaStream | null = null;
	let scanCanvas: HTMLCanvasElement | null = null;
	let timer = 0;
	let sent = false;
	let lastRead = '';

	let pendingRemove = $state<{ id: number; name: string } | null>(null);
	let removeOpen = $state(false);
	let removing = $state(false);
	let removeForm = $state<HTMLFormElement | null>(null);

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

	function stopCamera() {
		window.clearTimeout(timer);
		stream?.getTracks().forEach((track) => track.stop());
		stream = null;
		if (video) video.srcObject = null;
		scanning = false;
		shown = false;
		lastRead = '';
		stage?.classList.add('scan-idle');
	}

	function phoneSecureUrl() {
		if (window.isSecureContext) return '';
		const host = location.hostname;
		const isLocalDev =
			host === 'localhost' ||
			host === '127.0.0.1' ||
			/^10\./.test(host) ||
			/^192\.168\./.test(host) ||
			/^172\.(1[6-9]|2\d|3[0-1])\./.test(host);
		if (!isLocalDev || !location.port) return '';
		const port = Number(location.port);
		return `https://${host}:${port + 1}${location.pathname}${location.search}${location.hash}`;
	}

	function cameraMessage(error: unknown) {
		const name = error instanceof DOMException ? error.name : '';
		if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
			return 'Camera permission was blocked. Allow the camera for this site, then start scanning again.';
		}
		if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
			return 'No camera was found. Enter their one-time access code below instead.';
		}
		return 'The camera did not open. Allow camera access, or enter their one-time access code below.';
	}

	async function openCamera() {
		if (scanning || sent || lookingUpScan) return;
		const secure = phoneSecureUrl();
		if (secure) {
			location.assign(secure);
			return;
		}
		cameraError = '';
		if (!video || !navigator.mediaDevices?.getUserMedia) {
			cameraError = cameraMessage(new Error('missing'));
			return;
		}
		let next: MediaStream;
		try {
			next = await navigator.mediaDevices.getUserMedia({
				audio: false,
				video: { facingMode: { ideal: 'environment' } }
			});
		} catch (error) {
			const name = error instanceof DOMException ? error.name : '';
			if (name !== 'OverconstrainedError') {
				cameraError = cameraMessage(error);
				return;
			}
			try {
				next = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
			} catch (again) {
				cameraError = cameraMessage(again);
				return;
			}
		}

		stream = next;
		stage?.classList.remove('scan-idle');
		shown = true;
		video.muted = true;
		video.playsInline = true;
		video.srcObject = stream;
		try {
			await video.play();
		} catch {
			stopCamera();
			cameraError = 'The camera did not start. Allow camera access, then try again.';
			return;
		}
		scanning = true;

		const Detector = (
			window as Window & { BarcodeDetector?: new (options: { formats: string[] }) => CodeDetector }
		).BarcodeDetector;
		let detector: CodeDetector | null = null;
		if (Detector) {
			try {
				detector = new Detector({ formats: ['qr_code'] });
			} catch {
				detector = null;
			}
		}
		timer = window.setTimeout(() => void watch(detector), 200);
	}

	async function watch(detector: CodeDetector | null) {
		if (!scanning || !video || sent) return;
		const value = await readCode(detector);
		if (value && value === lastRead) {
			void submitPayload(value);
			return;
		}
		lastRead = value;
		timer = window.setTimeout(() => void watch(detector), 200);
	}

	async function readCode(detector: CodeDetector | null) {
		if (!video || video.readyState < 2 || video.videoWidth < 2) return '';
		if (detector) {
			try {
				const codes = await detector.detect(video);
				const value = codes[0]?.rawValue?.trim();
				if (value) return value;
			} catch {
				/* The frame was not ready, or this detector cannot read it. */
			}
		}
		const scale = Math.min(1, 720 / video.videoWidth);
		const width = Math.max(1, Math.floor(video.videoWidth * scale));
		const height = Math.max(1, Math.floor(video.videoHeight * scale));
		if (!scanCanvas) scanCanvas = document.createElement('canvas');
		scanCanvas.width = width;
		scanCanvas.height = height;
		const ctx = scanCanvas.getContext('2d', { willReadFrequently: true });
		if (!ctx) return '';
		ctx.drawImage(video, 0, 0, width, height);
		const image = ctx.getImageData(0, 0, width, height);
		return jsQR(image.data, width, height, { inversionAttempts: 'attemptBoth' })?.data.trim() ?? '';
	}

	async function submitPayload(value: string) {
		const next = value.trim();
		if (!next || sent) return;
		sent = true;
		lookingUpScan = true;
		payload = next;
		stopCamera();
		await tick();
		scanForm?.requestSubmit();
	}

	onMount(() => () => stopCamera());

	function closeModal() {
		if (granting) return;
		candidate = null;
		sent = false;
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
		sent = false;
	}

	function show(next: 'shared' | 'granted') {
		if (next === view) return;
		if (next !== 'granted') stopCamera();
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
					<form
						method="POST"
						action="?/open"
						class="shrink-0"
						use:enhance={() => {
							return async ({ result }) => {
								if (result.type === 'redirect') {
									await goto(result.location, { invalidateAll: true });
								} else {
									await applyAction(result);
								}
							};
						}}
					>
						<input type="hidden" name="pid" value={person.pid} />
						<button class="btn-sm shrink-0" type="submit">Open</button>
					</form>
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
			<article class="card space-y-4">
				<div>
					<h3 class="display text-base font-semibold text-ink">Add a trusted person</h3>
					<p class="mt-0.5 text-xs leading-relaxed text-muted">
						Scan the QR code on their profile, or enter a one-time code they created with <strong class="font-semibold text-ink">Generate code</strong>.
					</p>
				</div>

				{#if cameraError}
					<p class="rounded-lg border border-warning-border bg-warning-soft px-3 py-2 text-xs text-warning-fg" role="alert">
						{cameraError}
					</p>
				{/if}

				<div class="space-y-2.5">
					<div bind:this={stage} class={['scan-stage', !shown && 'scan-idle']}>
						<video bind:this={video} class="aspect-[3/4] w-full rounded-xl bg-ink object-cover sm:aspect-video" autoplay muted playsinline></video>
						{#if scanning}
							<div class="scan-shade" aria-hidden="true"></div>
							<p class="scan-status">Hold their profile QR code in the frame</p>
						{/if}
					</div>

					{#if lookingUpScan}
						<p class="text-sm font-semibold text-brand" role="status">Checking QR code…</p>
					{:else if scanning}
						<button class="btn-line" type="button" onclick={stopCamera}>Stop camera</button>
					{:else}
						<button class="btn" type="button" onclick={openCamera}>
							<Icon name="qr_code_scanner" class="text-lg" />
							Scan profile QR code
						</button>
					{/if}
				</div>

				<form
					bind:this={scanForm}
					class="hidden"
					method="POST"
					action="?/lookupScan"
					use:enhance={() => {
						lookingUpScan = true;
						return async ({ result, update }) => {
							lookingUpScan = false;
							sent = false;
							if (result.type === 'success' && result.data && 'candidate' in result.data && result.data.candidate) {
								candidate = result.data.candidate as Candidate;
							}
							await update({ reset: false });
						};
					}}
				>
					<input type="hidden" name="payload" value={payload} />
				</form>

				<form
					class="space-y-3 border-t border-line pt-4"
					method="POST"
					action="?/lookupCode"
					use:enhance={() => {
						lookingUpCode = true;
						return async ({ result, update }) => {
							lookingUpCode = false;
							if (result.type === 'success' && result.data && 'candidate' in result.data && result.data.candidate) {
								candidate = result.data.candidate as Candidate;
							}
							await update({ reset: false });
						};
					}}
				>
					<label class="block text-sm font-semibold text-ink" for="circle-access-code">
						Or enter their one-time access code
						<input
							class="field mt-1 text-center font-mono text-lg tracking-widest uppercase"
							id="circle-access-code"
							name="code"
							type="text"
							required
							autocomplete="off"
							spellcheck="false"
							bind:value={code}
							placeholder="XXXX-XXXX"
						/>
					</label>
					<p class="text-xs text-muted">
						They can find this under <strong class="font-medium text-ink">Clinic check-in &amp; record access</strong> on their profile by tapping <strong class="font-medium text-ink">Generate code</strong>.
					</p>
					<button class="btn-line" type="submit" disabled={lookingUpCode}>
						{lookingUpCode ? 'Checking code…' : 'Use access code'}
					</button>
				</form>
			</article>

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
						payload = '';
					}
					await update();
				};
			}}
		>
			<input type="hidden" name="method" value={candidate.method} />
			<input type="hidden" name="token" value={candidate.token} />
			<button class="btn-line" type="button" disabled={granting} onclick={closeModal}>Cancel</button>
			<button class="btn" type="submit" disabled={granting}>
				{granting ? 'Granting…' : 'Grant access'}
			</button>
		</form>
	{/if}
</dialog>

<style>
	.scan-stage {
		position: relative;
	}

	.scan-stage.scan-idle {
		position: fixed;
		left: 0;
		top: 0;
		z-index: -1;
		width: min(100%, 36rem);
		opacity: 0;
		pointer-events: none;
	}

	.scan-shade {
		position: absolute;
		inset: 14%;
		border: 2px solid var(--color-surface);
		border-radius: 1rem;
		box-shadow: 0 0 0 999px rgb(15 31 38 / 0.35);
	}

	.scan-status {
		position: absolute;
		right: 0.75rem;
		bottom: 0.75rem;
		left: 0.75rem;
		border-radius: 999px;
		background: rgb(15 31 38 / 0.78);
		padding: 0.4rem 0.75rem;
		color: var(--color-surface);
		font-size: 0.8rem;
		font-weight: 650;
		text-align: center;
	}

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
