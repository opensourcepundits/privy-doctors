import { AsyncLocalStorage } from 'node:async_hooks';

export const SOLO_DOCTOR_COOKIE = 'careos_solo_doctor';

const soloStore = new AsyncLocalStorage<boolean>();

export function runInSoloMode<T>(active: boolean, fn: () => T): T {
	return soloStore.run(active, fn);
}

export function isSoloMode(): boolean {
	return soloStore.getStore() === true;
}

export function soloCookieOptions(url: URL) {
	return {
		path: '/',
		httpOnly: true,
		sameSite: 'lax' as const,
		secure: url.protocol === 'https:',
		maxAge: 60 * 60 * 24 * 14
	};
}
