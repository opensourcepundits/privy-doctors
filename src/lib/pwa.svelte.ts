import { browser } from '$app/environment';
import { invalidateAll } from '$app/navigation';
import type { OfflineMeta, OfflineManifest } from '#lib/offline';

export type MobilePlatform = 'android' | 'ios' | 'other';

interface BeforeInstallPromptEvent extends Event {
	prompt: () => Promise<void>;
	userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const DISMISS_KEY = 'careos-pwa-install-dismissed-at';
const LAST_SYNC_KEY = 'careos-pwa-last-synced-at';
const DISMISS_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const SILENT_REFRESH_COOLDOWN_MS = 5000;

function detectPlatform(): { platform: MobilePlatform; isIosSafari: boolean } {
	if (!browser) return { platform: 'other', isIosSafari: false };
	const ua = navigator.userAgent || '';
	const isIos =
		/iPhone|iPad|iPod/i.test(ua) ||
		(navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
	if (isIos) {
		const isOtherIosBrowser = /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/i.test(ua);
		return { platform: 'ios', isIosSafari: !isOtherIosBrowser };
	}
	if (/Android/i.test(ua)) {
		return { platform: 'android', isIosSafari: false };
	}
	return { platform: 'other', isIosSafari: false };
}

function detectStandalone(): boolean {
	if (!browser) return false;
	const nav = navigator as Navigator & { standalone?: boolean };
	return (
		window.matchMedia('(display-mode: standalone)').matches ||
		window.matchMedia('(display-mode: fullscreen)').matches ||
		nav.standalone === true ||
		document.referrer.startsWith('android-app://')
	);
}

function isDismissedRecently(): boolean {
	if (!browser) return true;
	try {
		const raw = localStorage.getItem(DISMISS_KEY);
		if (!raw) return false;
		const at = Number(raw);
		if (!Number.isFinite(at)) return false;
		return Date.now() - at < DISMISS_TTL_MS;
	} catch {
		return false;
	}
}

class PwaController {
	ready = $state(false);
	online = $state(true);
	installed = $state(false);
	platform = $state<MobilePlatform>('other');
	isIosSafari = $state(false);
	dismissed = $state(false);
	installing = $state(false);
	syncing = $state(false);
	silentRefreshing = $state(false);
	offlineMeta = $state<OfflineMeta | null>(null);
	private deferredPrompt = $state.raw<BeforeInstallPromptEvent | null>(null);
	private initialized = false;
	private lastSilentRefreshAt = 0;

	canPromptInstall = $derived(this.deferredPrompt !== null);

	showBanner = $derived(
		this.ready &&
			!this.installed &&
			!this.dismissed &&
			(this.platform === 'android' || this.platform === 'ios')
	);

	init() {
		if (!browser || this.initialized) return;
		this.initialized = true;

		const detected = detectPlatform();
		this.platform = detected.platform;
		this.isIosSafari = detected.isIosSafari;
		this.installed = detectStandalone();
		this.online = navigator.onLine;
		this.dismissed = isDismissedRecently();
		this.ready = true;

		window.addEventListener('beforeinstallprompt', (event) => {
			event.preventDefault();
			this.deferredPrompt = event as BeforeInstallPromptEvent;
		});

		window.addEventListener('appinstalled', () => {
			this.installed = true;
			this.deferredPrompt = null;
			this.dismissed = true;
		});

		const standaloneMq = window.matchMedia('(display-mode: standalone)');
		standaloneMq.addEventListener?.('change', (event) => {
			if (event.matches) {
				this.installed = true;
				this.deferredPrompt = null;
			}
		});

		window.addEventListener('online', () => {
			this.online = true;
		});

		window.addEventListener('offline', () => {
			this.online = false;
		});

		if ('serviceWorker' in navigator) {
			navigator.serviceWorker.addEventListener('message', (event) => {
				const msg = event.data as
					| { type: 'SYNC_COMPLETE'; meta: OfflineMeta | null }
					| { type: 'OFFLINE_META'; meta: OfflineMeta | null }
					| { type: 'DATA_UPDATED'; pathname: string }
					| { type: 'PUSH_RECEIVED'; url?: string }
					| { type: 'CACHE_CLEARED' }
					| undefined;
				if (!msg?.type) return;
				if (msg.type === 'SYNC_COMPLETE' || msg.type === 'OFFLINE_META') {
					this.offlineMeta = msg.meta ?? null;
					this.syncing = false;
				} else if (msg.type === 'CACHE_CLEARED') {
					this.offlineMeta = null;
					this.syncing = false;
				} else if (msg.type === 'DATA_UPDATED' && msg.pathname) {
					void this.handleBackgroundUpdate(msg.pathname);
				} else if (msg.type === 'PUSH_RECEIVED') {
					void this.handleBackgroundUpdate(window.location.pathname);
				}
			});

			void this.refreshMeta();
		}
	}

	async promptInstall(): Promise<boolean> {
		if (!browser || !this.deferredPrompt || this.installing) return false;
		this.installing = true;
		try {
			await this.deferredPrompt.prompt();
			const choice = await this.deferredPrompt.userChoice;
			this.deferredPrompt = null;
			if (choice.outcome === 'accepted') {
				this.installed = true;
				this.dismissed = true;
				return true;
			}
			return false;
		} catch {
			return false;
		} finally {
			this.installing = false;
		}
	}

	dismissBanner() {
		if (!browser) return;
		this.dismissed = true;
		try {
			localStorage.setItem(DISMISS_KEY, String(Date.now()));
		} catch {
			// Ignore storage errors in private browsing
		}
	}

	reopenBanner() {
		if (!browser) return;
		this.dismissed = false;
		try {
			localStorage.removeItem(DISMISS_KEY);
		} catch {
			// Ignore storage errors
		}
	}

	private async activeWorker(): Promise<ServiceWorker | null> {
		if (!browser || !('serviceWorker' in navigator)) return null;
		if (navigator.serviceWorker.controller) return navigator.serviceWorker.controller;
		try {
			const registration = await navigator.serviceWorker.ready;
			return registration.active ?? navigator.serviceWorker.controller ?? null;
		} catch {
			return null;
		}
	}

	async refreshMeta() {
		const worker = await this.activeWorker();
		if (!worker) return;
		try {
			const channel = new MessageChannel();
			const meta = await new Promise<OfflineMeta | null>((resolve) => {
				const timer = setTimeout(() => resolve(null), 2000);
				channel.port1.onmessage = (event) => {
					clearTimeout(timer);
					resolve((event.data as { meta?: OfflineMeta | null })?.meta ?? null);
				};
				worker.postMessage({ type: 'GET_OFFLINE_META' }, [channel.port2]);
			});
			if (meta) this.offlineMeta = meta;
		} catch {
			// Ignore if worker is cycling
		}
	}

	async clearOfflineData() {
		if (!browser) return;
		this.offlineMeta = null;
		try {
			localStorage.removeItem(LAST_SYNC_KEY);
		} catch {
			// Ignore storage errors
		}
		const worker = await this.activeWorker();
		if (!worker) return;
		try {
			worker.postMessage({ type: 'CLEAR_USER_CACHE' });
		} catch {
			// Ignore
		}
	}

	async unsubscribePush() {
		if (!browser || !('serviceWorker' in navigator) || !('PushManager' in window)) return;
		try {
			const registration = await navigator.serviceWorker.getRegistration();
			const subscription = await registration?.pushManager.getSubscription();
			if (!subscription) return;
			const endpoint = subscription.endpoint;
			await fetch('/api/push/subscription', {
				method: 'DELETE',
				credentials: 'same-origin',
				keepalive: true,
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ endpoint })
			}).catch(() => null);
			await subscription.unsubscribe().catch(() => null);
		} catch {
			// Ignore browser push teardown errors on sign-out
		}
	}

	private async handleBackgroundUpdate(pathname: string) {
		if (!browser || document.visibilityState !== 'visible' || !navigator.onLine) return;
		if (window.location.pathname !== pathname) return;
		const active = document.activeElement;
		if (
			active instanceof HTMLInputElement ||
			active instanceof HTMLTextAreaElement ||
			active instanceof HTMLSelectElement ||
			(active instanceof HTMLElement && active.isContentEditable)
		) {
			return;
		}
		const now = Date.now();
		if (this.silentRefreshing || now - this.lastSilentRefreshAt < SILENT_REFRESH_COOLDOWN_MS) return;
		this.lastSilentRefreshAt = now;
		this.silentRefreshing = true;
		try {
			await invalidateAll();
		} catch {
			// Ignore transient refresh failures
		} finally {
			this.silentRefreshing = false;
		}
	}

	async syncOfflineData() {
		if (!browser || !navigator.onLine || this.syncing) return;
		if (!('serviceWorker' in navigator)) return;

		this.syncing = true;
		try {
			const response = await fetch('/api/offline/manifest', {
				credentials: 'same-origin',
				cache: 'no-store'
			});

			if (response.status === 401) {
				await this.clearOfflineData();
				this.syncing = false;
				return;
			}
			if (!response.ok) {
				this.syncing = false;
				return;
			}

			const payload = (await response.json()) as OfflineManifest | { authenticated: false };
			if (!payload || !('authenticated' in payload) || !payload.authenticated) {
				await this.clearOfflineData();
				this.syncing = false;
				return;
			}

			const worker = await this.activeWorker();
			if (!worker) {
				this.syncing = false;
				return;
			}

			try {
				localStorage.setItem(LAST_SYNC_KEY, String(Date.now()));
			} catch {
				// Ignore storage errors
			}
			const channel = new MessageChannel();
			const meta = await new Promise<OfflineMeta | null>((resolve) => {
				const timer = setTimeout(() => resolve(this.offlineMeta), 45_000);
				channel.port1.onmessage = (event) => {
					clearTimeout(timer);
					resolve((event.data as { meta?: OfflineMeta | null })?.meta ?? null);
				};
				worker.postMessage({ type: 'SYNC_USER_DATA', manifest: payload }, [channel.port2]);
			});
			if (meta) this.offlineMeta = meta;
		} catch {
			// Offline or aborted; keep existing cached copy intact
		} finally {
			this.syncing = false;
		}
	}
}

export const pwa = new PwaController();
