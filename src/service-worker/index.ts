/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />

import { self } from '$app/service-worker';
import { version } from '$app/env';
import { assets, immutable } from '$app/manifest';
import type { OfflineManifest, OfflineMeta } from '../lib/offline';

const STATIC_CACHE = `careos-static-${version}`;
const FONTS_CACHE = 'careos-fonts-v1';
const USER_CACHE = 'careos-user-data-v1';
const META_PATH = '/__careos_offline_meta__';
const MAX_FILE_BYTES = 8 * 1024 * 1024;

// Mutation-aware stale-while-revalidate for instant mobile PWA screen switches.
const CACHED_AT_HEADER = 'X-CareOS-Cached-At';
const FULL_SNAPSHOT_HEADER = 'X-CareOS-Full';
const SWR_MAX_AGE_MS = 3 * 60 * 1000;
const SWR_MIN_REVALIDATE_MS = 15_000;

// Background sync is best-effort: it yields to the user and stops after a fixed budget.
const SYNC_QUIET_MS = 2500;
const WARM_QUIET_MS = 900;
const SYNC_BUDGET_MS = 4 * 60 * 1000;
const ROUTE_FRESH_MS = 30 * 60 * 1000;
const MAX_SYNC_ROUTES = 30;
const MAX_SYNC_FILES = 20;

// Any fetch event is page activity (the worker's own fetches never reach this handler).
let lastActivityAt = 0;
// Any POST/PUT/PATCH/DELETE bumps this so post-mutation navigations always fetch fresh data.
let lastMutationAt = 0;

function toPathname(path: string): string {
	return path.startsWith('/') ? path : `/${path}`;
}

// Precache Vite build output and public app shell assets only.
// Exclude static/records/* so patient-specific record files are never cached across users.
const STATIC_ASSETS: string[] = [
	...immutable.map((asset) => toPathname(asset.path)),
	...assets.map((asset) => toPathname(asset.path)).filter((path) => !path.startsWith('/records/'))
];
const STATIC_ASSET_SET = new Set<string>(STATIC_ASSETS);

function canonicalUrl(pathname: string, search = '') {
	return new URL(`${pathname}${search}`, self.location.origin).href;
}

function toDataPathname(routePath: string) {
	const clean = routePath.endsWith('/') && routePath.length > 1 ? routePath.slice(0, -1) : routePath;
	return clean === '/' ? '/__data.json' : `${clean}/__data.json`;
}

function stripSvelteKitParams(url: URL) {
	const clean = new URL(url.href);
	clean.searchParams.delete('x-sveltekit-invalidated');
	clean.searchParams.delete('x-sveltekit-trailing-slash');
	clean.searchParams.delete('notice');
	return clean;
}

function normalizedDataUrl(url: URL) {
	const normalized = new URL(url.href);
	normalized.searchParams.delete('notice');
	return normalized;
}

function warmDataUrl(route: string) {
	const parsed = new URL(route, self.location.origin);
	parsed.pathname = toDataPathname(parsed.pathname);
	parsed.searchParams.delete('notice');
	parsed.searchParams.set('x-sveltekit-invalidated', '001');
	return parsed.href;
}

function isFullDataRequest(url: URL) {
	const inv = url.searchParams.get('x-sveltekit-invalidated');
	return !inv || !inv.includes('0');
}

// Only normal leaf navigations inside an already-loaded portal (e.g. 001) use SWR.
// Full invalidations (011/111), layout-only invalidations (010), and post-action ?notice= redirects always hit network.
function isSwrEligible(url: URL) {
	if (url.searchParams.has('notice')) return false;
	const inv = url.searchParams.get('x-sveltekit-invalidated');
	if (!inv) return false;
	return inv.startsWith('00') && inv.endsWith('1');
}

async function storeDataResponse(cache: Cache, key: string, response: Response, full: boolean): Promise<string | null> {
	const body = await response.text();
	if (body.trimStart().startsWith('{"type":"redirect"')) return null;
	const headers = new Headers(response.headers);
	headers.set(CACHED_AT_HEADER, String(Date.now()));
	headers.set(FULL_SNAPSHOT_HEADER, full ? '1' : '0');
	await cache.put(
		key,
		new Response(body, {
			status: response.status,
			statusText: response.statusText,
			headers
		})
	);
	return body;
}

function cachedTimestamp(response: Response | undefined) {
	if (!response) return 0;
	const parsed = Number(response.headers.get(CACHED_AT_HEADER) ?? 0);
	return Number.isFinite(parsed) ? parsed : 0;
}

function isFreshForSwr(response: Response | undefined) {
	const at = cachedTimestamp(response);
	return at > lastMutationAt && Date.now() - at < SWR_MAX_AGE_MS;
}

function isCacheablePortalPath(pathname: string) {
	return (
		pathname === '/patient' ||
		pathname.startsWith('/patient/') ||
		pathname === '/doctor' ||
		pathname.startsWith('/doctor/')
	);
}

function isUserFilePath(pathname: string) {
	return pathname.startsWith('/files/') || pathname.startsWith('/records/');
}

async function readMeta(): Promise<OfflineMeta | null> {
	try {
		const cache = await caches.open(USER_CACHE);
		const res = await cache.match(canonicalUrl(META_PATH));
		if (!res) return null;
		return (await res.json()) as OfflineMeta;
	} catch {
		return null;
	}
}

async function writeMeta(cache: Cache, meta: OfflineMeta) {
	await cache.put(
		canonicalUrl(META_PATH),
		new Response(JSON.stringify(meta), {
			headers: { 'Content-Type': 'application/json' }
		})
	);
}

async function broadcast(message: unknown) {
	const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
	for (const client of clients) {
		client.postMessage(message);
	}
}

async function clearUserCacheAndNotify() {
	await caches.delete(USER_CACHE);
	await broadcast({ type: 'CACHE_CLEARED' });
}

function sleep(ms: number) {
	return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

// Resolves true once the page has been quiet for quietMs, false if the deadline passes first.
async function waitForQuiet(deadline: number, quietMs = SYNC_QUIET_MS) {
	while (Date.now() - lastActivityAt < quietMs) {
		if (Date.now() > deadline) return false;
		await sleep(300);
	}
	return Date.now() <= deadline;
}

let activeWarm: Promise<void> | null = null;

async function warmPortalRoutes(routes: string[]) {
	const cache = await caches.open(USER_CACHE);
	const deadline = Date.now() + 20_000;
	const unique = [...new Set(routes)].filter((route) => {
		try {
			const parsed = new URL(route, self.location.origin);
			return parsed.origin === self.location.origin && isCacheablePortalPath(parsed.pathname);
		} catch {
			return false;
		}
	});

	for (const route of unique.slice(0, 6)) {
		if (Date.now() > deadline) return;
		const target = warmDataUrl(route);
		const clean = stripSvelteKitParams(new URL(target)).href;
		const existing = (await cache.match(target)) ?? (await cache.match(clean));
		if (isFreshForSwr(existing)) continue;

		if (!(await waitForQuiet(deadline, WARM_QUIET_MS))) return;
		const res = await fetch(target, {
			credentials: 'same-origin',
			headers: { Accept: 'application/json' }
		}).catch(() => null);
		if (
			res &&
			res.ok &&
			!res.redirected &&
			res.headers.get('content-type')?.includes('application/json')
		) {
			await storeDataResponse(cache, target, res, false).catch(() => null);
		}
	}
}

async function runPool<T>(items: T[], limit: number, worker: (item: T) => Promise<void>) {
	let index = 0;
	const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
		while (index < items.length) {
			const current = items[index++];
			try {
				await worker(current);
			} catch {
				// Ignore individual item failures so the rest of the snapshot succeeds
			}
		}
	});
	await Promise.all(runners);
}

let activeSync: Promise<OfflineMeta | null> | null = null;

async function syncUserData(manifest: OfflineManifest): Promise<OfflineMeta | null> {
	const existing = await readMeta();
	if (existing && (existing.userId !== manifest.userId || existing.role !== manifest.role)) {
		await caches.delete(USER_CACHE);
	}

	const cache = await caches.open(USER_CACHE);
	let cachedRoutes = 0;
	let cachedFiles = 0;

	const deadline = Date.now() + SYNC_BUDGET_MS;
	const sameUser = existing && existing.userId === manifest.userId && existing.role === manifest.role;
	const previousTimes = sameUser ? (existing?.routeTimes ?? {}) : {};
	const routeTimes: Record<string, number> = {};

	// One request at a time, only while the page is quiet. Core routes come first in the manifest.
	await runPool(manifest.routes.slice(0, MAX_SYNC_ROUTES), 1, async (route) => {
		if (Date.now() > deadline) return;
		const routeUrl = canonicalUrl(route);
		const dataUrl = canonicalUrl(toDataPathname(route));
		let stored = false;

		const lastSynced = previousTimes[route];
		if (lastSynced && Date.now() - lastSynced < ROUTE_FRESH_MS && (await cache.match(dataUrl))) {
			routeTimes[route] = lastSynced;
			cachedRoutes += 1;
			return;
		}

		if (!(await waitForQuiet(deadline))) return;
		const htmlRes = await fetch(routeUrl, {
			credentials: 'same-origin',
			headers: { Accept: 'text/html' }
		}).catch(() => null);
		if (
			htmlRes &&
			htmlRes.ok &&
			!htmlRes.redirected &&
			htmlRes.headers.get('content-type')?.includes('text/html')
		) {
			await cache.put(routeUrl, htmlRes);
			stored = true;
		}

		if (!(await waitForQuiet(deadline))) return;
		const dataRes = await fetch(dataUrl, {
			credentials: 'same-origin',
			headers: { Accept: 'application/json' }
		}).catch(() => null);
		if (
			dataRes &&
			dataRes.ok &&
			!dataRes.redirected &&
			dataRes.headers.get('content-type')?.includes('application/json')
		) {
			const saved = await storeDataResponse(cache, dataUrl, dataRes, true).catch(() => null);
			if (saved !== null) stored = true;
		}

		if (stored) {
			cachedRoutes += 1;
			routeTimes[route] = Date.now();
		}
	});

	// Record files never change once saved, so only fetch the ones this device doesn't have yet.
	await runPool(manifest.files.slice(0, MAX_SYNC_FILES), 1, async (filePath) => {
		if (Date.now() > deadline) return;
		const fileUrl = canonicalUrl(filePath);
		if (await cache.match(fileUrl)) {
			cachedFiles += 1;
			return;
		}
		if (!(await waitForQuiet(deadline))) return;
		const res = await fetch(fileUrl, { credentials: 'same-origin' }).catch(() => null);
		if (!res || !res.ok || res.redirected) return;
		const length = Number(res.headers.get('content-length') ?? 0);
		if (length > MAX_FILE_BYTES) return;
		await cache.put(fileUrl, res.clone());
		cachedFiles += 1;
	});

	const meta: OfflineMeta = {
		userId: manifest.userId,
		role: manifest.role,
		home: manifest.home,
		label: manifest.label,
		scopeLabel: manifest.scopeLabel,
		summary: manifest.summary,
		syncedAt: new Date().toISOString(),
		routeCount: cachedRoutes,
		fileCount: cachedFiles,
		routeTimes
	};

	await writeMeta(cache, meta);
	await broadcast({ type: 'SYNC_COMPLETE', meta });
	return meta;
}

function offlineFallbackHtml(meta: OfflineMeta | null) {
	const homeHref = meta?.home ?? '/';
	const brand = meta?.role === 'patient' ? '#26487a' : '#17605a';
	const homeLabel =
		meta?.role === 'patient'
			? 'Open saved patient portal'
			: meta?.role === 'doctor'
				? 'Open saved clinic schedule'
				: 'Try again';
	const description =
		meta?.role === 'patient'
			? 'This page has not been saved for offline reading yet. Your medical record, prescriptions, visits, and results remain available offline.'
			: meta?.role === 'doctor'
				? 'This page requires a connection. Your upcoming schedule, referrals, and upcoming patient charts remain available offline.'
				: 'You appear to be offline and this page has not been saved on this device yet.';

	return `<!doctype html>
<html lang="en">
<head>
	<meta charset="utf-8" />
	<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
	<title>Offline · careOS</title>
	<style>
		body { margin: 0; font-family: 'IBM Plex Sans', system-ui, sans-serif; background: #f3f4f2; color: #16191b; min-height: 100dvh; display: grid; place-items: center; padding: 1.5rem; }
		main { width: 100%; max-width: 26rem; background: #fff; border: 1px solid #dcdfdc; border-radius: 0.5rem; padding: 1.5rem; }
		.brand { font-size: 1.125rem; font-weight: 600; letter-spacing: -0.01em; margin: 0; }
		.brand span { font-family: ui-monospace, monospace; color: ${brand}; }
		.kicker { font-family: ui-monospace, monospace; font-size: 0.7rem; letter-spacing: 0.06em; text-transform: uppercase; color: #5d6562; margin: 1.25rem 0 0.25rem; }
		h1 { font-size: 1.35rem; margin: 0; }
		p { font-size: 0.92rem; line-height: 1.5; color: #5d6562; margin: 0.65rem 0 0; }
		.actions { display: grid; gap: 0.5rem; margin-top: 1.25rem; }
		a, button { display: flex; align-items: center; justify-content: center; min-height: 2.85rem; padding: 0.5rem 1rem; border-radius: 0.375rem; font: inherit; font-weight: 600; font-size: 0.92rem; text-decoration: none; cursor: pointer; }
		.primary { background: ${brand}; color: #fff; border: 0; }
		.secondary { background: #fff; color: #16191b; border: 1px solid #c3c8c5; }
	</style>
</head>
<body>
	<main>
		<p class="brand">care<span>OS</span></p>
		<p class="kicker">Offline mode</p>
		<h1>Page unavailable offline</h1>
		<p>${description}</p>
		<div class="actions">
			${meta ? `<a class="primary" href="${homeHref}">${homeLabel}</a>` : ''}
			<button class="secondary" type="button" onclick="location.reload()">Retry connection</button>
		</div>
	</main>
</body>
</html>`;
}

self.addEventListener('install', (event) => {
	event.waitUntil(
		(async () => {
			const cache = await caches.open(STATIC_CACHE);
			await Promise.all(
				STATIC_ASSETS.map((asset) =>
					cache.add(asset).catch(() => {
						// Avoid failing install if an optional asset fails during dev
					})
				)
			);
			await self.skipWaiting();
		})()
	);
});

self.addEventListener('activate', (event) => {
	event.waitUntil(
		(async () => {
			const keys = await caches.keys();
			await Promise.all(
				keys.map((key) => {
					if (key !== STATIC_CACHE && key !== FONTS_CACHE && key !== USER_CACHE) {
						return caches.delete(key);
					}
					return Promise.resolve(false);
				})
			);
			await self.clients.claim();
		})()
	);
});

self.addEventListener('message', (event) => {
	const data = event.data as
		| { type: 'SYNC_USER_DATA'; manifest: OfflineManifest }
		| { type: 'WARM_ROUTES'; routes: string[] }
		| { type: 'CLEAR_USER_CACHE' }
		| { type: 'GET_OFFLINE_META' }
		| { type: 'SKIP_WAITING' }
		| undefined;

	if (!data?.type) return;

	if (data.type === 'SKIP_WAITING') {
		event.waitUntil(self.skipWaiting());
		return;
	}

	if (data.type === 'CLEAR_USER_CACHE') {
		event.waitUntil(
			(async () => {
				await clearUserCacheAndNotify();
				event.ports[0]?.postMessage({ ok: true });
			})()
		);
		return;
	}

	if (data.type === 'GET_OFFLINE_META') {
		event.waitUntil(
			(async () => {
				const meta = await readMeta();
				if (event.ports[0]) {
					event.ports[0].postMessage({ type: 'OFFLINE_META', meta });
				} else {
					await broadcast({ type: 'OFFLINE_META', meta });
				}
			})()
		);
		return;
	}

	if (data.type === 'WARM_ROUTES' && Array.isArray(data.routes)) {
		event.waitUntil(
			(async () => {
				if (!activeWarm) {
					activeWarm = warmPortalRoutes(data.routes).finally(() => {
						activeWarm = null;
					});
				}
				await activeWarm;
			})()
		);
		return;
	}

	if (data.type === 'SYNC_USER_DATA' && data.manifest) {
		event.waitUntil(
			(async () => {
				if (!activeSync) {
					activeSync = syncUserData(data.manifest).finally(() => {
						activeSync = null;
					});
				}
				const meta = await activeSync;
				event.ports[0]?.postMessage({ type: 'SYNC_COMPLETE', meta });
			})()
		);
	}
});

self.addEventListener('fetch', (event) => {
	const { request } = event;
	const url = new URL(request.url);
	if (url.origin === self.location.origin) lastActivityAt = Date.now();

	// Track mutations so SWR never serves stale data after any write, and purge cache on sign-out/shred
	if (request.method !== 'GET' && request.method !== 'HEAD') {
		if (url.origin === self.location.origin) {
			lastMutationAt = Date.now();
			if (
				request.method === 'POST' &&
				(url.pathname === '/logout' ||
					(url.pathname === '/patient/profile' && url.search.includes('/shred')))
			) {
				event.waitUntil(clearUserCacheAndNotify());
			}
		}
		return;
	}

	if (request.method !== 'GET') return;

	// Cache Google Fonts stylesheets & font files for clean offline typography + Material Symbols
	if (url.origin === 'https://fonts.gstatic.com') {
		event.respondWith(
			(async () => {
				const cache = await caches.open(FONTS_CACHE);
				const cached = await cache.match(request);
				if (cached) return cached;
				const response = await fetch(request);
				if (response.ok) void cache.put(request, response.clone());
				return response;
			})()
		);
		return;
	}

	if (url.origin === 'https://fonts.googleapis.com') {
		event.respondWith(
			(async () => {
				const cache = await caches.open(FONTS_CACHE);
				const cached = await cache.match(request);
				const network = fetch(request)
					.then((response) => {
						if (response.ok) void cache.put(request, response.clone());
						return response;
					})
					.catch(() => null);
				if (cached) {
					event.waitUntil(network);
					return cached;
				}
				return (await network) ?? new Response('', { status: 504 });
			})()
		);
		return;
	}

	if (url.origin !== self.location.origin) return;

	// Always hit network for the live offline manifest check
	if (url.pathname === '/api/offline/manifest') return;

	// Static & immutable app shell assets: cache-first
	if (STATIC_ASSET_SET.has(url.pathname) || url.pathname.startsWith('/_app/immutable/')) {
		event.respondWith(
			(async () => {
				const cache = await caches.open(STATIC_CACHE);
				const cached = await cache.match(url.pathname);
				if (cached) return cached;
				const response = await fetch(request);
				if (response.ok) void cache.put(url.pathname, response.clone());
				return response;
			})()
		);
		return;
	}

	// SvelteKit client navigation data endpoints (__data.json):
	// Mutation-aware stale-while-revalidate for normal intra-portal screen switches; network-first otherwise.
	if (url.pathname.endsWith('/__data.json')) {
		event.respondWith(
			(async () => {
				const cache = await caches.open(USER_CACHE);
				const clean = stripSvelteKitParams(url);
				const normalized = normalizedDataUrl(url);
				const baseRoutePath = url.pathname.replace(/\/__data\.json$/, '') || '/';
				const allowCache = isCacheablePortalPath(baseRoutePath);
				const fullReq = isFullDataRequest(url);
				const targetKey = fullReq ? clean.href : normalized.href;

				if (allowCache && isSwrEligible(url)) {
					const exact = await cache.match(normalized.href);
					const fullMatch = !exact ? await cache.match(clean.href) : undefined;
					const candidate =
						exact ??
						(fullMatch && fullMatch.headers.get(FULL_SNAPSHOT_HEADER) === '1'
							? fullMatch
							: undefined);

					if (candidate && isFreshForSwr(candidate)) {
						const age = Date.now() - cachedTimestamp(candidate);
						if (age >= SWR_MIN_REVALIDATE_MS) {
							const oldCopy = candidate.clone();
							event.waitUntil(
								(async () => {
									try {
										const fresh = await fetch(request);
										if (
											fresh.ok &&
											!fresh.redirected &&
											fresh.headers.get('content-type')?.includes('application/json')
										) {
											const [oldText, newText] = await Promise.all([
												oldCopy.text(),
												storeDataResponse(cache, targetKey, fresh, fullReq)
											]);
											if (newText !== null && newText !== oldText) {
												await broadcast({ type: 'DATA_UPDATED', pathname: baseRoutePath });
											}
										}
									} catch {
										// Offline or transient failure: keep serving cached copy cleanly
									}
								})()
							);
						}
						return candidate;
					}
				}

				try {
					const response = await fetch(request);
					if (
						allowCache &&
						response.ok &&
						!response.redirected &&
						response.headers.get('content-type')?.includes('application/json')
					) {
						// Clone synchronously and cache in background so chunked SvelteKit streaming reaches the client immediately.
						const cacheCopy = response.clone();
						event.waitUntil(
							storeDataResponse(cache, targetKey, cacheCopy, fullReq).catch(() => {
								// Ignore aborted or partial stream caching failures
							})
						);
					}
					return response;
				} catch {
					// Canonical full snapshot satisfies any x-sveltekit-invalidated mask
					const canonicalMatch =
						(await cache.match(normalized.href)) ??
						(await cache.match(clean.href)) ??
						(await cache.match(canonicalUrl(url.pathname))) ??
						(await cache.match(request.url));
					if (canonicalMatch) return canonicalMatch;
					return new Response(JSON.stringify({ message: 'This page is not available offline.' }), {
						status: 503,
						headers: { 'Content-Type': 'application/json' }
					});
				}
			})()
		);
		return;
	}

	// Authenticated user record files (/files/* and /records/*): network-first with user cache fallback
	if (isUserFilePath(url.pathname)) {
		event.respondWith(
			(async () => {
				const cache = await caches.open(USER_CACHE);
				try {
					const response = await fetch(request);
					if (response.ok && !response.redirected) {
						const length = Number(response.headers.get('content-length') ?? 0);
						if (length <= MAX_FILE_BYTES) {
							void cache.put(canonicalUrl(url.pathname, url.search), response.clone());
						}
					}
					return response;
				} catch {
					const cached =
						(await cache.match(canonicalUrl(url.pathname, url.search))) ??
						(await cache.match(canonicalUrl(url.pathname)));
					if (cached) return cached;
					return new Response('File unavailable offline', { status: 503 });
				}
			})()
		);
		return;
	}

	// HTML Document Navigations: network-first, falling back to cached portal pages
	if (request.mode === 'navigate') {
		event.respondWith(
			(async () => {
				const cache = await caches.open(USER_CACHE);
				const clean = stripSvelteKitParams(url);

				try {
					const response = await fetch(request);
					if (
						isCacheablePortalPath(url.pathname) &&
						response.ok &&
						!response.redirected &&
						response.headers.get('content-type')?.includes('text/html')
					) {
						void cache.put(clean.href, response.clone());
						if (clean.search) {
							void cache.put(canonicalUrl(url.pathname), response.clone());
						}
					}
					return response;
				} catch {
					const meta = await readMeta();
					if (url.pathname === '/' && meta?.home) {
						return Response.redirect(canonicalUrl(meta.home), 302);
					}

					const cached =
						(await cache.match(clean.href)) ??
						(await cache.match(canonicalUrl(url.pathname)));
					if (cached) return cached;

					return new Response(offlineFallbackHtml(meta), {
						status: 503,
						headers: { 'Content-Type': 'text/html; charset=utf-8' }
					});
				}
			})()
		);
	}
});
