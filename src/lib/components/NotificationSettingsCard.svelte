<script lang="ts">
	import { browser } from '$app/environment';
	import { enhance } from '$app/forms';
	import { onMount } from 'svelte';
	import Badge from '#lib/components/Badge.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import {
		DOCTOR_NOTIFICATION_OPTIONS,
		PATIENT_NOTIFICATION_OPTIONS,
		type PushCategory,
		type PushSettingsState
	} from '#lib/notifications';
	import { pwa } from '#lib/pwa.svelte';

	let {
		scheme,
		settings,
		formMessage = '',
		open = $bindable(false)
	}: {
		scheme: 'doctor' | 'patient';
		settings: PushSettingsState;
		formMessage?: string;
		open?: boolean;
	} = $props();

	const options = $derived(
		scheme === 'doctor' ? DOCTOR_NOTIFICATION_OPTIONS : PATIENT_NOTIFICATION_OPTIONS
	);

	let supported = $state(false);
	let checkedBrowser = $state(false);
	let permission = $state<NotificationPermission>('default');
	let deviceSubscribed = $state(false);
	let deviceBusy = $state(false);
	let deviceError = $state('');
	let deviceNotice = $state('');
	let deviceCountOverride = $state<number | null>(null);
	let savingPrefs = $state(false);

	$effect(() => {
		if (formMessage) open = true;
	});

	let pushEnabled = $derived(settings.preferences.push_enabled);
	let tasksAssigned = $derived(settings.preferences.tasks_assigned);
	let appointmentRequested = $derived(settings.preferences.appointment_requested);
	let appointmentApproved = $derived(settings.preferences.appointment_approved);
	let appointmentCancelled = $derived(settings.preferences.appointment_cancelled);
	let chartAccessRequested = $derived(settings.preferences.chart_access_requested);
	let invoiceIssued = $derived(settings.preferences.invoice_issued);
	let consultationFinalized = $derived(settings.preferences.consultation_finalized);
	let chartAccessApproved = $derived(settings.preferences.chart_access_approved);
	let selfReportAlert = $derived(settings.preferences.self_report_alert);
	let colleagueJoined = $derived(settings.preferences.colleague_joined);

	const uid = $props.id();
	const panelId = `notification-settings-panel-${uid}`;

	const deviceCount = $derived(deviceCountOverride ?? settings.deviceCount);
	const needsIosInstall = $derived(pwa.ready && pwa.platform === 'ios' && !pwa.installed);
	const canManageDevice = $derived(
		checkedBrowser && supported && settings.configured && Boolean(settings.publicKey) && !needsIosInstall
	);
	const enabledCount = $derived(
		options.filter((item: { key: PushCategory }) => categoryValue(item.key)).length
	);

	type StatusTone = 'brand' | 'urgent' | 'warning' | 'success' | 'muted';

	const status = $derived.by((): { tone: StatusTone; icon: string; label: string; summary: string } => {
		if (!settings.configured) {
			return {
				tone: 'muted',
				icon: 'notifications_off',
				label: 'Unavailable',
				summary: 'Push alerts are not configured on this server'
			};
		}
		if (!settings.tablesReady) {
			return {
				tone: 'warning',
				icon: 'warning',
				label: 'Setup needed',
				summary: 'Database setup required before enabling alerts'
			};
		}
		if (needsIosInstall) {
			return {
				tone: 'muted',
				icon: 'install_mobile',
				label: 'Install app',
				summary: 'Add careOS to Home Screen for iOS alerts'
			};
		}
		if (checkedBrowser && !supported) {
			return {
				tone: 'muted',
				icon: 'notifications_off',
				label: 'Unsupported',
				summary: 'Not supported here · In-app bell active'
			};
		}
		if (checkedBrowser && permission === 'denied') {
			return {
				tone: 'urgent',
				icon: 'notifications_off',
				label: 'Blocked',
				summary: 'Blocked in browser settings · In-app bell active'
			};
		}
		if (!pushEnabled) {
			return {
				tone: 'warning',
				icon: 'notifications_paused',
				label: 'Paused',
				summary: 'All push alerts paused · In-app bell active'
			};
		}

		const alertSummary =
			enabledCount === 0
				? 'No alert types selected'
				: `${enabledCount} of ${options.length} alert types on`;

		if (deviceSubscribed) {
			const devicePart =
				deviceCount > 1 ? `${deviceCount} devices active` : 'This device';
			return {
				tone: 'success',
				icon: 'notifications_active',
				label: 'Active',
				summary: `${devicePart} · ${alertSummary}`
			};
		}
		if (deviceCount > 0) {
			return {
				tone: 'brand',
				icon: 'devices',
				label: `${deviceCount} ${deviceCount === 1 ? 'device' : 'devices'}`,
				summary: `Off on this browser · ${alertSummary}`
			};
		}
		return {
			tone: 'muted',
			icon: 'notifications_off',
			label: 'Off',
			summary: 'Browser & mobile alerts · Not enabled yet'
		};
	});

	function categoryValue(key: PushCategory) {
		switch (key) {
			case 'tasks_assigned':
				return tasksAssigned;
			case 'appointment_requested':
				return appointmentRequested;
			case 'appointment_approved':
				return appointmentApproved;
			case 'appointment_cancelled':
				return appointmentCancelled;
			case 'chart_access_requested':
				return chartAccessRequested;
			case 'invoice_issued':
				return invoiceIssued;
			case 'consultation_finalized':
				return consultationFinalized;
			case 'chart_access_approved':
				return chartAccessApproved;
			case 'self_report_alert':
				return selfReportAlert;
			case 'colleague_joined':
				return colleagueJoined;
		}
	}

	function setCategoryValue(key: PushCategory, value: boolean) {
		switch (key) {
			case 'tasks_assigned':
				tasksAssigned = value;
				break;
			case 'appointment_requested':
				appointmentRequested = value;
				break;
			case 'appointment_approved':
				appointmentApproved = value;
				break;
			case 'appointment_cancelled':
				appointmentCancelled = value;
				break;
			case 'chart_access_requested':
				chartAccessRequested = value;
				break;
			case 'invoice_issued':
				invoiceIssued = value;
				break;
			case 'consultation_finalized':
				consultationFinalized = value;
				break;
			case 'chart_access_approved':
				chartAccessApproved = value;
				break;
			case 'self_report_alert':
				selfReportAlert = value;
				break;
			case 'colleague_joined':
				colleagueJoined = value;
				break;
		}
	}

	function urlBase64ToUint8Array(base64String: string) {
		const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
		const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
		const raw = atob(base64);
		const output = new Uint8Array(raw.length);
		for (let i = 0; i < raw.length; i += 1) {
			output[i] = raw.charCodeAt(i);
		}
		return output;
	}

	function keysEqual(a: ArrayBuffer | null | undefined, b: Uint8Array) {
		if (!a) return false;
		const view = new Uint8Array(a);
		if (view.length !== b.length) return false;
		for (let i = 0; i < view.length; i += 1) {
			if (view[i] !== b[i]) return false;
		}
		return true;
	}

	async function inspectSubscription() {
		if (!browser) return;
		const hasApis =
			'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
		supported = hasApis;
		if (!hasApis) {
			checkedBrowser = true;
			return;
		}
		permission = Notification.permission;
		try {
			const registration = await navigator.serviceWorker.getRegistration();
			if (registration) {
				void registration.update().catch(() => null);
			}
			const existing = await registration?.pushManager.getSubscription();
			if (!existing || !settings.publicKey) {
				deviceSubscribed = false;
				return;
			}
			const expectedKey = urlBase64ToUint8Array(settings.publicKey);
			const keyMatches = keysEqual(existing.options?.applicationServerKey, expectedKey);
			if (!keyMatches) {
				deviceSubscribed = false;
				return;
			}
			const check = await fetch(
				`/api/push/subscription?endpoint=${encodeURIComponent(existing.endpoint)}`,
				{ credentials: 'same-origin', cache: 'no-store' }
			).catch(() => null);
			if (check?.ok) {
				const data = (await check.json().catch(() => null)) as
					| { subscribed?: boolean; deviceCount?: number }
					| null;
				deviceSubscribed = Boolean(data?.subscribed);
				if (typeof data?.deviceCount === 'number') deviceCountOverride = data.deviceCount;
			} else {
				deviceSubscribed = settings.deviceCount > 0;
			}
		} catch {
			deviceSubscribed = false;
		} finally {
			checkedBrowser = true;
		}
	}

	onMount(() => {
		void inspectSubscription();
	});

	async function enableDevicePush() {
		if (!browser || !settings.publicKey || deviceBusy) return;
		deviceBusy = true;
		deviceError = '';
		deviceNotice = '';
		try {
			const result = await Notification.requestPermission();
			permission = result;
			if (result !== 'granted') {
				deviceError =
					result === 'denied'
						? 'Notifications are blocked for this site. Allow them in your browser settings, then try again.'
						: 'Notification permission was not granted.';
				return;
			}
			const registration = await navigator.serviceWorker.ready;
			await registration.update().catch(() => null);
			const expectedKey = urlBase64ToUint8Array(settings.publicKey);
			let subscription = await registration.pushManager.getSubscription();
			if (subscription) {
				const jsonExisting = subscription.toJSON();
				const validKeys = Boolean(jsonExisting.keys?.p256dh && jsonExisting.keys?.auth);
				const sameAppKey = keysEqual(subscription.options?.applicationServerKey, expectedKey);
				if (!validKeys || !sameAppKey) {
					await subscription.unsubscribe().catch(() => null);
					subscription = null;
				}
			}
			if (!subscription) {
				subscription = await registration.pushManager.subscribe({
					userVisibleOnly: true,
					applicationServerKey: expectedKey
				});
			}
			const json = subscription.toJSON();
			const response = await fetch('/api/push/subscription', {
				method: 'POST',
				credentials: 'same-origin',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					endpoint: subscription.endpoint,
					keys: {
						p256dh: json.keys?.p256dh ?? '',
						auth: json.keys?.auth ?? ''
					}
				})
			});
			const body = (await response.json().catch(() => null)) as
				| { ok?: boolean; deviceCount?: number; error?: string }
				| null;
			if (!response.ok || !body?.ok) {
				deviceError = body?.error ?? 'Could not save push subscription on the server.';
				return;
			}
			deviceSubscribed = true;
			if (typeof body.deviceCount === 'number') deviceCountOverride = body.deviceCount;
			deviceNotice = 'Push notifications are enabled on this device.';
		} catch (error) {
			deviceError =
				error instanceof Error && error.message
					? error.message
					: 'Push notifications could not be enabled on this device.';
		} finally {
			deviceBusy = false;
		}
	}

	async function disableDevicePush() {
		if (!browser || deviceBusy) return;
		deviceBusy = true;
		deviceError = '';
		deviceNotice = '';
		try {
			const registration = await navigator.serviceWorker.getRegistration();
			const subscription = await registration?.pushManager.getSubscription();
			if (subscription) {
				const endpoint = subscription.endpoint;
				const response = await fetch('/api/push/subscription', {
					method: 'DELETE',
					credentials: 'same-origin',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ endpoint })
				});
				const body = (await response.json().catch(() => null)) as
					| { ok?: boolean; deviceCount?: number }
					| null;
				await subscription.unsubscribe().catch(() => null);
				if (typeof body?.deviceCount === 'number') deviceCountOverride = body.deviceCount;
			}
			deviceSubscribed = false;
			deviceNotice = 'Push notifications disabled on this device.';
		} catch {
			deviceError = 'Could not disable push notifications on this device.';
		} finally {
			deviceBusy = false;
		}
	}
</script>

<article
	class={[
		'card w-full overflow-hidden p-0',
		scheme === 'patient' ? 'span-2' : 'lg:col-span-2'
	]}
	aria-labelledby="notification-settings-heading"
>
	<h2 id="notification-settings-heading" class="m-0">
		<button
			type="button"
			class={[
				'grid min-h-12 w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-3.5 text-left transition-colors duration-150 hover:bg-surface-subtle active:bg-surface-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:gap-x-2',
				open ? 'rounded-t-lg' : 'rounded-lg'
			]}
			aria-expanded={open}
			aria-controls={panelId}
			onclick={() => (open = !open)}
		>
			<span class="col-start-1 row-start-1 flex flex-wrap items-center gap-x-2 gap-y-1 sm:contents">
				<span class="kicker sm:col-start-1 sm:row-start-1 sm:pr-1">Notifications</span>
				<span class="inline-flex items-center sm:col-start-2 sm:row-start-1 sm:row-span-3 sm:self-center sm:justify-self-end">
					<Badge tone={status.tone}>
						<span class="inline-flex items-center gap-1 whitespace-nowrap">
							<Icon name={status.icon} class="text-[13px]" />
							<span>{status.label}</span>
						</span>
					</Badge>
				</span>
			</span>
			<span class="display col-start-1 row-start-2 mt-1 block text-base font-semibold text-ink sm:mt-0.5 sm:pr-1">
				Push notification settings
			</span>
			<span class="col-start-1 row-start-3 mt-0.5 block font-sans text-xs font-normal leading-relaxed text-muted sm:pr-1">
				{status.summary}
			</span>
			<Icon
				name="expand_more"
				class={[
					'col-start-2 row-start-1 row-span-3 shrink-0 self-center text-[20px] text-muted transition-transform duration-150 motion-reduce:transition-none sm:col-start-3',
					open && 'rotate-180'
				]}
			/>
		</button>
	</h2>

	{#if open}
		<div id={panelId} class="border-t border-line p-4">
			<p class="mb-3 text-xs leading-relaxed text-muted">
				{scheme === 'doctor'
					? 'Receive browser and mobile alerts for appointments, chart access approvals, patient self-reports, and colleague invites.'
					: 'Receive browser and mobile alerts for tasks, appointments, chart access requests, finalized consultations, and invoices.'}
			</p>

	{#if !settings.configured}
		<p class="mb-3 rounded-lg border border-line bg-surface-subtle px-3 py-2 text-xs text-muted">
			Web Push is not configured on this deployment yet. Add <code class="font-mono text-ink">VAPID_PUBLIC_KEY</code>, <code class="font-mono text-ink">VAPID_PRIVATE_KEY</code>, and <code class="font-mono text-ink">VAPID_SUBJECT</code> in Vercel environment variables to enable device push alerts. You can still configure your preferences below.
		</p>
	{:else if !settings.tablesReady}
		<p class="mb-3 rounded-lg border border-warning-border bg-warning-soft px-3 py-2 text-xs text-warning-fg" role="alert">
			Notification database tables have not been created yet. Run the SQL migration before subscribing devices or saving preferences.
		</p>
	{:else if needsIosInstall}
		<p class="mb-3 rounded-lg border border-line bg-surface-subtle px-3 py-2 text-xs text-ink-secondary">
			On iPhone and iPad, install careOS to your Home Screen first so Safari can deliver push notifications.
		</p>
	{:else if checkedBrowser && !supported}
		<p class="mb-3 rounded-lg border border-line bg-surface-subtle px-3 py-2 text-xs text-muted">
			This browser does not support Web Push notifications. In-app bell notifications remain active.
		</p>
	{:else if checkedBrowser && permission === 'denied'}
		<p class="mb-3 rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-xs text-danger-fg" role="alert">
			Notifications are blocked in your browser settings for this site. Re-enable permission in site settings to receive push alerts here.
		</p>
	{/if}

	{#if deviceError}
		<p class="mb-3 rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-xs text-danger-fg" role="alert">
			{deviceError}
		</p>
	{/if}
	{#if deviceNotice}
		<p class="mb-3 rounded-lg border border-success-border bg-success-soft px-3 py-2 text-xs text-success-fg" role="status">
			{deviceNotice}
		</p>
	{/if}
	{#if formMessage}
		<p class="mb-3 rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-xs text-danger-fg" role="alert">
			{formMessage}
		</p>
	{/if}

	<div class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface-subtle px-3.5 py-3">
		<div class="min-w-0 flex-1">
			<p class="text-sm font-semibold text-ink">This device</p>
			<p class="mt-0.5 text-xs text-muted">
				{#if deviceSubscribed}
					Subscribed for push alerts{#if deviceCount > 1} · {deviceCount} devices linked to your account{/if}.
				{:else if deviceCount > 0}
					Not enabled on this browser · {deviceCount} other {deviceCount === 1 ? 'device' : 'devices'} subscribed.
				{:else}
					Enable alerts on this browser or installed app. Unsubscribed automatically on sign out.
				{/if}
			</p>
		</div>
		<div class="flex flex-wrap items-center gap-2">
			{#if deviceSubscribed}
				<button
					class="btn-sm-line"
					type="button"
					disabled={deviceBusy}
					onclick={() => void disableDevicePush()}
				>
					<Icon name="notifications_off" class="text-[16px]" />
					{deviceBusy ? 'Updating…' : 'Disable on this device'}
				</button>
			{:else}
				<button
					class="btn-sm"
					type="button"
					disabled={!canManageDevice || deviceBusy || !settings.tablesReady}
					onclick={() => void enableDevicePush()}
				>
					<Icon name="notifications_active" class="text-[16px]" />
					{deviceBusy ? 'Enabling…' : 'Enable on this device'}
				</button>
			{/if}
		</div>
	</div>

	<form
		class="mt-4 space-y-3 border-t border-line pt-4"
		method="POST"
		action="?/notifications"
		use:enhance={() => {
			savingPrefs = true;
			return async ({ update }) => {
				savingPrefs = false;
				await update({ reset: false });
			};
		}}
	>
		<label class="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-line bg-surface-subtle px-3.5 py-2.5">
			<input
				class="mt-0.5 h-4 w-4 shrink-0 accent-[var(--color-brand)]"
				type="checkbox"
				name="push_enabled"
				value="yes"
				bind:checked={pushEnabled}
			/>
			<span class="min-w-0 flex-1">
				<span class="block text-sm font-semibold text-ink">Allow push notifications</span>
				<span class="block text-xs text-muted">Pause or resume all push alerts across your subscribed devices.</span>
			</span>
		</label>

		<fieldset class="space-y-2" disabled={!pushEnabled}>
			<legend class="text-xs font-semibold tracking-wide text-muted uppercase">Alert types</legend>
			{#each options as item (item.key)}
				<label
					class={[
						'flex min-h-11 items-start gap-3 rounded-lg border border-line px-3.5 py-2.5 transition-colors',
						pushEnabled ? 'cursor-pointer hover:bg-surface-subtle' : 'cursor-not-allowed opacity-60'
					]}
				>
					<input
						class="mt-0.5 h-4 w-4 shrink-0 accent-[var(--color-brand)]"
						type="checkbox"
						name={item.key}
						value="yes"
						checked={categoryValue(item.key)}
						onchange={(event) => setCategoryValue(item.key, event.currentTarget.checked)}
					/>
					<span class="min-w-0 flex-1">
						<span class="block text-sm font-semibold text-ink">{item.label}</span>
						<span class="block text-xs text-muted">{item.description}</span>
					</span>
				</label>
			{/each}
		</fieldset>

		<div class="flex flex-wrap items-center justify-between gap-2 pt-1">
			<p class="text-xs text-muted">In-app bell notifications always remain recorded in your account.</p>
			<button class="btn-sm" type="submit" disabled={savingPrefs || !settings.tablesReady}>
				{savingPrefs ? 'Saving…' : 'Save preferences'}
			</button>
		</div>
	</form>
		</div>
	{/if}
</article>
