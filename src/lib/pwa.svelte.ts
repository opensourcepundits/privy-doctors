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
const SYNC_COOLDOWN_MS = 30 * 60 * 1000;
const SYNC_START_DELAY_MS = 20_000;
const TAB_WARM_COOLDOWN_MS = 2 * 60 * 1000;
const TAB_WARM_DELAY_MS = 1200;
const SILENT_REFRESH_COOLDOWN_MS = 5000;

// Skip background downloads on data saver or very slow connections.
function constrainedConnection(): boolean {
	const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } })
		.connection;
	return Boolean(connection?.saveData) || connection?.effectiveType === 'slow-2g' || connection?.effectiveType === '2g';
}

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
	private lastSyncedAt = 0;
	private lastWarmedAt = 0;
	private lastSilentRefreshAt = 0;
	private scheduledSyncTimer: ReturnType<typeof setTimeout> | null = null;
	private scheduledWarmTimer: ReturnType<typeof setTimeout> | null = null;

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
		try {
			const storedSync = Number(localStorage.getItem(LAST_SYNC_KEY) ?? 0);
			if (Number.isFinite(storedSync) && storedSync > 0) this.lastSyncedAt = storedSync;
		} catch {
			// Ignore storage errors
		}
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
			if (
				window.location.pathname.startsWith('/patient') ||
				window.location.pathname.startsWith('/doctor')
			) {
				void this.syncOfflineData({ force: true });
			}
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
		this.lastSyncedAt = 0;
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

	warmTabs(routes: string[]) {
		if (!browser || !navigator.onLine || !('serviceWorker' in navigator)) return;
		if (constrainedConnection() || document.visibilityState !== 'visible') return;
		if (Date.now() - this.lastWarmedAt < TAB_WARM_COOLDOWN_MS) return;
		if (this.scheduledWarmTimer !== null) clearTimeout(this.scheduledWarmTimer);
		const currentPath = `${window.location.pathname}${window.location.search}`;
		const targets = routes.filter((href) => href && href !== currentPath && href !== window.location.pathname);
		if (!targets.length) return;
		this.scheduledWarmTimer = setTimeout(async () => {
			this.scheduledWarmTimer = null;
			if (!navigator.onLine || document.visibilityState !== 'visible' || constrainedConnection()) return;
			const worker = await this.activeWorker();
			if (!worker) return;
			this.lastWarmedAt = Date.now();
			try {
				worker.postMessage({ type: 'WARM_ROUTES', routes: targets });
			} catch {
				// Ignore if worker is cycling
			}
		}, TAB_WARM_DELAY_MS);
	}

	scheduleSync(delayMs = SYNC_START_DELAY_MS) {
		if (!browser || !navigator.onLine || this.syncing) return;
		if (Date.now() - this.lastSyncedAt < SYNC_COOLDOWN_MS) return;
		if (this.scheduledSyncTimer !== null) return;
		this.scheduledSyncTimer = setTimeout(() => {
			this.scheduledSyncTimer = null;
			// Retry on a later navigation instead of syncing in a hidden tab or on a metered link.
			if (document.visibilityState !== 'visible' || constrainedConnection()) return;
			const run = () => void this.syncOfflineData();
			if ('requestIdleCallback' in window) {
				window.requestIdleCallback(run, { timeout: 5000 });
			} else {
				run();
			}
		}, delayMs);
	}

	async syncOfflineData(options?: { force?: boolean }) {
		if (!browser || !navigator.onLine) return;
		if (!options?.force && (this.syncing || Date.now() - this.lastSyncedAt < SYNC_COOLDOWN_MS)) {
			return;
		}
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

			this.lastSyncedAt = Date.now();
			try {
				localStorage.setItem(LAST_SYNC_KEY, String(this.lastSyncedAt));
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
