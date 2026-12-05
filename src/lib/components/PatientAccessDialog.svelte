<script lang="ts">
	import { applyAction, enhance } from '$app/forms';
	import { onMount, tick } from 'svelte';
	import jsQR from 'jsqr';
	import Badge from '#lib/components/Badge.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import SegmentedControl from '#lib/components/SegmentedControl.svelte';
	import { ageLabel, initials } from '#lib/format';
	import type { PidPatientResult } from '#lib/server/doctor-patient-access';

	type AccessMode = 'pid' | 'code' | 'qr';
	type CodeDetector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue?: string }[]> };

	let {
		variant = 'line',
		label = 'Find new patient',
		class: className = ''
	}: {
		variant?: 'primary' | 'line';
		label?: string;
		class?: string;
	} = $props();

	const uid = $props.id();
	const titleId = `${uid}-title`;
	const pidInputId = `${uid}-pid`;
	const codeInputId = `${uid}-code`;

	const modeTabs = [
		{ value: 'pid', label: 'Search PID', icon: 'badge' },
		{ value: 'code', label: 'Access code', icon: 'pin' },
		{ value: 'qr', label: 'Scan QR', icon: 'qr_code_scanner' }
	] as const;

	let open = $state(false);
	let mode = $state<AccessMode>('pid');

	let pidQuery = $state('');
	let codeInput = $state('');
	let found = $state<PidPatientResult | null>(null);

	let lookingUp = $state(false);
	let requesting = $state(false);
	let submittingCode = $state(false);

	let pidError = $state('');
	let pidNotice = $state('');
	let codeError = $state('');
	let scanError = $state('');

	let dialogEl = $state<HTMLDialogElement | null>(null);
	let triggerEl = $state<HTMLButtonElement | null>(null);
	let pidInputEl = $state<HTMLInputElement | null>(null);
	let codeInputEl = $state<HTMLInputElement | null>(null);
	let videoEl = $state<HTMLVideoElement | null>(null);
	let scanFormEl = $state<HTMLFormElement | null>(null);

	let scanning = $state(false);
	let shown = $state(false);
	let opening = $state(false);
	let cameraError = $state('');
	let payload = $state('');

	let stream: MediaStream | null = null;
	let scanCanvas: HTMLCanvasElement | null = null;
	let timer = 0;
	let sent = false;
	let lastRead = '';

	const statusBadge = $derived.by(() => {
		if (!found) return null;
		if (found.access === 'granted') return { label: 'Access granted', tone: 'success' as const };
		if (found.access === 'pending') return { label: 'Request pending', tone: 'warning' as const };
		if (found.access === 'revoked') return { label: 'Access revoked', tone: 'urgent' as const };
		if (!found.has_portal) return { label: 'No portal account', tone: 'muted' as const };
		if (found.access === 'denied') return { label: 'Previously declined', tone: 'muted' as const };
		return { label: 'Record locked', tone: 'muted' as const };
	});

	function stopCamera() {
		window.clearTimeout(timer);
		stream?.getTracks().forEach((track) => track.stop());
		stream = null;
		if (videoEl) videoEl.srcObject = null;
		scanning = false;
		shown = false;
		lastRead = '';
	}

	async function openDialog() {
		pidError = '';
		pidNotice = '';
		codeError = '';
		scanError = '';
		cameraError = '';
		open = true;
		if (dialogEl && !dialogEl.open) dialogEl.showModal();
		await tick();
		if (mode === 'pid') pidInputEl?.focus();
		else if (mode === 'code') codeInputEl?.focus();
	}

	function closeDialog() {
		stopCamera();
		opening = false;
		sent = false;
		open = false;
		if (dialogEl?.open) dialogEl.close();
		triggerEl?.focus();
	}

	function onBackdropClick(event: MouseEvent) {
		if (event.target === dialogEl) closeDialog();
	}

	async function switchMode(next: AccessMode) {
		if (mode === 'qr' && next !== 'qr') stopCamera();
		mode = next;
		cameraError = '';
		await tick();
		if (next === 'pid') pidInputEl?.focus();
		else if (next === 'code') codeInputEl?.focus();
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
			return 'No camera was found. Use an access code instead.';
		}
		return 'The camera did not open. Allow camera access, then try again.';
	}

	async function openCamera() {
		if (scanning || sent) return;
		const secure = phoneSecureUrl();
		if (secure) {
			location.assign(secure);
			return;
		}
		cameraError = '';
		scanError = '';
		if (!videoEl || !navigator.mediaDevices?.getUserMedia) {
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
		shown = true;
		videoEl.muted = true;
		videoEl.playsInline = true;
		videoEl.srcObject = stream;
		try {
			await videoEl.play();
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
		if (!scanning || !videoEl || sent) return;
		const value = await readCode(detector);
		if (value && value === lastRead) {
			void submitPayload(value);
			return;
		}
		lastRead = value;
		timer = window.setTimeout(() => void watch(detector), 200);
	}

	async function readCode(detector: CodeDetector | null) {
		if (!videoEl || videoEl.readyState < 2 || videoEl.videoWidth < 2) return '';
		if (detector) {
			try {
				const codes = await detector.detect(videoEl);
				const value = codes[0]?.rawValue?.trim();
				if (value) return value;
			} catch {
				/* Frame not ready or detector cannot read it. */
			}
		}
		const scale = Math.min(1, 720 / videoEl.videoWidth);
		const width = Math.max(1, Math.floor(videoEl.videoWidth * scale));
		const height = Math.max(1, Math.floor(videoEl.videoHeight * scale));
		if (!scanCanvas) scanCanvas = document.createElement('canvas');
		scanCanvas.width = width;
		scanCanvas.height = height;
		const ctx = scanCanvas.getContext('2d', { willReadFrequently: true });
		if (!ctx) return '';
		ctx.drawImage(videoEl, 0, 0, width, height);
		const image = ctx.getImageData(0, 0, width, height);
		return jsQR(image.data, width, height, { inversionAttempts: 'attemptBoth' })?.data.trim() ?? '';
	}

	async function submitPayload(value: string) {
		const next = value.trim();
		if (!next || sent) return;
		sent = true;
		opening = true;
		payload = next;
		stopCamera();
		await tick();
		scanFormEl?.requestSubmit();
	}

	onMount(() => () => stopCamera());
</script>

<div class={['min-w-0', className]}>
	<button
		bind:this={triggerEl}
		class={variant === 'primary' ? 'btn' : 'btn-line'}
		type="button"
		aria-haspopup="dialog"
		aria-expanded={open}
		onclick={openDialog}
	>
		<Icon name="person_search" class="text-lg" />
		{label}
	</button>

	<dialog
		bind:this={dialogEl}
		class="dialog-panel max-w-lg"
		aria-labelledby={titleId}
		onclick={onBackdropClick}
		oncancel={() => {
			stopCamera();
			opening = false;
			sent = false;
			open = false;
		}}
		onclose={() => {
			stopCamera();
			opening = false;
			sent = false;
			open = false;
			triggerEl?.focus();
		}}
	>
		<div class="flex items-start justify-between gap-3">
			<div class="min-w-0">
				<p class="kicker">Patient access</p>
				<h2 id={titleId} class="display mt-1 text-xl font-bold text-ink">Find or unlock a patient</h2>
			</div>
			<button class="btn-icon" type="button" aria-label="Close dialog" onclick={closeDialog}>
				<Icon name="close" class="text-[20px]" />
			</button>
		</div>

		<p class="mt-1 text-sm text-muted">
			Search by PID to check status or request access, or open a record immediately with an access code or QR code.
		</p>

		<div class="mt-4">
			<SegmentedControl
				mode="tablist"
				tone="brand"
				size="sm"
				fullWidth
				ariaLabel="Patient access method"
				options={modeTabs}
				value={mode}
				onchange={switchMode}
			/>
		</div>

		{#if mode === 'pid'}
			<div class="mt-4 space-y-3" role="tabpanel" aria-label="Search by PID">
				<p class="text-xs leading-relaxed text-muted">
					Searching by PID lets you check whether you already have access or send a request to the patient. It does not unlock a locked chart on its own.
				</p>

				<form
					class="space-y-3"
					method="POST"
					action="?/lookupPid"
					use:enhance={() => {
						lookingUp = true;
						pidError = '';
						pidNotice = '';
						return async ({ result }) => {
							lookingUp = false;
							if (result.type === 'success' && result.data) {
								const data = result.data as { patient?: PidPatientResult };
								found = data.patient ?? null;
							} else if (result.type === 'failure') {
								found = null;
								const data = result.data as { message?: string } | undefined;
								pidError = data?.message ?? 'No patient matches that PID.';
							} else if (result.type === 'error') {
								pidError = 'Could not look up that PID right now.';
							}
						};
					}}
				>
					<label class="block text-sm font-semibold text-ink" for={pidInputId}>
						Patient ID (PID)
						<span class="relative mt-1 block">
							<Icon name="badge" class="field-icon text-muted" />
							<input
								bind:this={pidInputEl}
								class="field field-search font-mono uppercase"
								id={pidInputId}
								name="pid"
								bind:value={pidQuery}
								required
								autocomplete="off"
								spellcheck="false"
								placeholder="PID-4089"
							/>
							<button class="field-search-btn" type="submit" disabled={lookingUp}>
								{lookingUp ? 'Finding…' : 'Find'}
							</button>
						</span>
					</label>
				</form>

				{#if pidError}
					<p class="rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-sm text-danger-fg" role="alert">
						{pidError}
					</p>
				{/if}

				{#if pidNotice}
					<p class="rounded-lg border border-success-border bg-success-soft px-3 py-2 text-sm text-success-fg" role="status">
						{pidNotice}
					</p>
				{/if}

				{#if found}
					<article class="rounded-lg border border-line bg-surface-subtle p-3.5">
						<div class="flex items-start gap-3">
							<div class="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-soft text-sm font-bold text-brand">
								{initials(found.first_name, found.last_name)}
							</div>
							<div class="min-w-0 flex-1">
								<div class="flex flex-wrap items-center justify-between gap-2">
									<p class="truncate font-semibold text-ink">{found.first_name} {found.last_name}</p>
									{#if statusBadge}
										<Badge tone={statusBadge.tone}>{statusBadge.label}</Badge>
									{/if}
								</div>
								<p class="nums mt-0.5 text-xs text-muted">
									{[found.pid, ageLabel(found.dob, 'years'), found.sex].filter(Boolean).join(' · ')}
								</p>
							</div>
						</div>

						{#if found.access === 'granted'}
							<p class="mt-3 text-sm text-ink-secondary">
								You already have access to {found.first_name}'s medical record.
							</p>
							<div class="mt-3">
								<a class="btn btn-block" href="/doctor/patients/{found.pid}" onclick={closeDialog}>
									<Icon name="folder_open" class="text-lg" />
									Open chart
								</a>
							</div>
						{:else if found.access === 'pending'}
							<p class="mt-3 text-sm text-ink-secondary">
								Waiting for {found.first_name} to allow access. They have a notification in the patient portal.
							</p>
							<div class="mt-3 flex flex-wrap gap-2">
								<button class="btn-sm-line" type="button" onclick={() => switchMode('code')}>
									<Icon name="pin" class="text-base" />
									Enter access code
								</button>
								<button class="btn-sm-line" type="button" onclick={() => switchMode('qr')}>
									<Icon name="qr_code_scanner" class="text-base" />
									Scan QR
								</button>
							</div>
						{:else if found.access === 'revoked'}
							<p class="mt-3 text-sm text-ink-secondary">
								{found.first_name} turned off your access to this record, so a new request cannot be sent. Enter their access code or scan their QR code to unlock it immediately, or ask them to turn access back on from My physicians.
							</p>
							<div class="mt-3 flex flex-wrap gap-2">
								<button class="btn-sm" type="button" onclick={() => switchMode('code')}>
									<Icon name="pin" class="text-base" />
									Enter access code
								</button>
								<button class="btn-sm-line" type="button" onclick={() => switchMode('qr')}>
									<Icon name="qr_code_scanner" class="text-base" />
									Scan QR
								</button>
							</div>
						{:else if found.has_portal}
							<p class="mt-3 text-sm text-ink-secondary">
								Ask {found.first_name} to allow access through their portal, or unlock the chart immediately with an access code or QR code.
							</p>
							<form
								class="mt-3"
								method="POST"
								action="?/requestAccess"
								use:enhance={() => {
									requesting = true;
									pidError = '';
									pidNotice = '';
									return async ({ result }) => {
										requesting = false;
										if (result.type === 'redirect') {
											closeDialog();
											await applyAction(result);
											return;
										}
										if (result.type === 'success' && result.data) {
											const data = result.data as { patient?: PidPatientResult; notice?: string };
											if (data.patient) found = data.patient;
											if (data.notice) pidNotice = data.notice;
										} else if (result.type === 'failure') {
											const data = result.data as { patient?: PidPatientResult; message?: string } | undefined;
											if (data?.patient) found = data.patient;
											pidError = data?.message ?? 'Could not send access request.';
										} else if (result.type === 'error') {
											pidError = 'Could not send access request right now.';
										}
									};
								}}
							>
								<input type="hidden" name="pid" value={found.pid} />
								<button class="btn btn-block" type="submit" disabled={requesting}>
									<Icon name="lock_open" class="text-lg" />
									{requesting ? 'Sending request…' : `Request access from ${found.first_name}`}
								</button>
							</form>
							<div class="mt-2.5 flex flex-wrap items-center gap-2">
								<span class="text-xs text-muted">Need immediate access?</span>
								<button class="btn-sm-line" type="button" onclick={() => switchMode('code')}>
									Access code
								</button>
								<button class="btn-sm-line" type="button" onclick={() => switchMode('qr')}>
									Scan QR
								</button>
							</div>
						{:else}
							<p class="mt-3 text-sm text-ink-secondary">
								{found.first_name} has no portal account, so an access request cannot be approved online. Enter their access code or scan their QR code instead.
							</p>
							<div class="mt-3 flex flex-wrap gap-2">
								<button class="btn-sm" type="button" onclick={() => switchMode('code')}>
									<Icon name="pin" class="text-base" />
									Enter access code
								</button>
								<button class="btn-sm-line" type="button" onclick={() => switchMode('qr')}>
									<Icon name="qr_code_scanner" class="text-base" />
									Scan QR
								</button>
							</div>
						{/if}
					</article>
				{/if}
			</div>
		{:else if mode === 'code'}
			<div class="mt-4 space-y-3" role="tabpanel" aria-label="Enter access code">
				<p class="text-xs leading-relaxed text-muted">
					An active 8-character access code from the patient grants immediate access to their record and opens their chart.
				</p>

				{#if codeError}
					<p class="rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-sm text-danger-fg" role="alert">
						{codeError}
					</p>
				{/if}

				<form
					class="space-y-3"
					method="POST"
					action="?/accessCode"
					use:enhance={() => {
						submittingCode = true;
						codeError = '';
						return async ({ result }) => {
							submittingCode = false;
							if (result.type === 'redirect') {
								closeDialog();
								await applyAction(result);
								return;
							}
							if (result.type === 'failure') {
								const data = result.data as { message?: string } | undefined;
								codeError = data?.message ?? 'That access code is not active.';
							} else if (result.type === 'error') {
								codeError = 'Could not verify that access code right now.';
							}
						};
					}}
				>
					<label class="block text-sm font-semibold text-ink" for={codeInputId}>
						Access code
						<input
							bind:this={codeInputEl}
							class="field mt-1 text-center font-mono text-lg tracking-widest uppercase"
							id={codeInputId}
							name="code"
							bind:value={codeInput}
							required
							autocomplete="off"
							spellcheck="false"
							placeholder="XXXX-XXXX"
						/>
					</label>
					<button class="btn btn-block" type="submit" disabled={submittingCode}>
						<Icon name="key" class="text-lg" />
						{submittingCode ? 'Opening record…' : 'Unlock and open chart'}
					</button>
				</form>
			</div>
		{:else}
			<div class="relative mt-4 space-y-3" role="tabpanel" aria-label="Scan QR code">
				<p class="text-xs leading-relaxed text-muted">
					Point the camera at the QR code on the patient's profile. Scanning grants immediate access and opens their chart.
				</p>

				{#if scanError}
					<p class="rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-sm text-danger-fg" role="alert">
						{scanError}
					</p>
				{/if}

				{#if cameraError}
					<p class="rounded-lg border border-warning-border bg-warning-soft px-3 py-2 text-sm text-warning-fg" role="alert">
						{cameraError}
					</p>
				{/if}

				<div class={['scan-stage', !shown && 'scan-idle']}>
					<video
						bind:this={videoEl}
						class="aspect-[4/3] w-full rounded-lg bg-ink object-cover sm:aspect-video"
						autoplay
						muted
						playsinline
					></video>
					{#if scanning}
						<div class="scan-shade" aria-hidden="true"></div>
						<p class="scan-status">Hold the patient QR code in the frame</p>
					{/if}
				</div>

				{#if opening}
					<p class="text-sm font-semibold text-brand" role="status">Opening the record…</p>
				{:else if scanning}
					<button class="btn-line btn-block" type="button" onclick={stopCamera}>Stop camera</button>
				{:else}
					<button class="btn btn-block" type="button" onclick={openCamera}>
						<Icon name="qr_code_scanner" class="text-lg" />
						Start camera scan
					</button>
				{/if}

				<p class="text-xs text-muted">
					Camera unavailable?
					<button class="font-semibold text-brand hover:underline" type="button" onclick={() => switchMode('code')}>
						Enter an access code instead
					</button>
				</p>

				<form
					bind:this={scanFormEl}
					class="hidden"
					method="POST"
					action="?/scanQr"
					use:enhance={() => {
						opening = true;
						scanError = '';
						return async ({ result }) => {
							if (result.type === 'redirect') {
								opening = false;
								sent = false;
								closeDialog();
								await applyAction(result);
								return;
							}
							opening = false;
							sent = false;
							if (result.type === 'failure') {
								const data = result.data as { message?: string } | undefined;
								scanError = data?.message ?? 'That QR code is not a careOS record.';
							} else if (result.type === 'error') {
								scanError = 'Could not verify that QR code right now.';
							}
						};
					}}
				>
					<input type="hidden" name="payload" value={payload} />
				</form>
			</div>
		{/if}

		<div class="mt-5 border-t border-line pt-3">
			<button class="btn-line btn-block" type="button" onclick={closeDialog}>Close</button>
		</div>
	</dialog>
</div>

<style>
	.scan-stage {
		position: relative;
		overflow: hidden;
		border-radius: var(--radius-lg);
	}

	.scan-stage.scan-idle {
		position: absolute;
		width: 1px;
		height: 1px;
		opacity: 0;
		pointer-events: none;
	}

	.scan-shade {
		position: absolute;
		inset: 14%;
		border: 2px solid var(--color-surface);
		border-radius: 0.75rem;
		box-shadow: 0 0 0 999px rgb(15 31 38 / 0.35);
	}

	.scan-status {
		position: absolute;
		right: 0.75rem;
		bottom: 0.75rem;
		left: 0.75rem;
		border-radius: 999px;
		background: rgb(15 31 38 / 0.78);
		padding: 0.35rem 0.75rem;
		color: var(--color-surface);
		font-size: 0.8rem;
		font-weight: 600;
		text-align: center;
	}
</style>
