import { AsyncLocalStorage } from 'node:async_hooks';
import type { Cookies } from '@sveltejs/kit';

export type UserClock = {
	timeZone: string | null;
	offsetMinutes: number | null;
};

export const TZ_COOKIE = 'careos_tz';
export const TZ_OFFSET_COOKIE = 'careos_tz_offset';

const clockStore = new AsyncLocalStorage<UserClock>();

function validTimeZone(raw: string | null | undefined): string | null {
	if (!raw) return null;
	let value = raw.trim();
	try {
		value = decodeURIComponent(value).trim();
	} catch {
		/* keep raw value if not percent-encoded */
	}
	if (!value || value.length > 80) return null;
	try {
		new Intl.DateTimeFormat('en-US', { timeZone: value }).format(new Date(0));
		return value;
	} catch {
		return null;
	}
}

function validOffsetMinutes(raw: string | null | undefined): number | null {
	const value = (raw ?? '').trim();
	if (!/^-?\d{1,3}$/.test(value)) return null;
	const num = Number(value);
	if (!Number.isInteger(num) || num < -840 || num > 840) return null;
	return num;
}

export function resolveUserClock(cookies: Cookies, request: Request): UserClock {
	const cookieTz = validTimeZone(cookies.get(TZ_COOKIE));
	const offsetMinutes = validOffsetMinutes(cookies.get(TZ_OFFSET_COOKIE));
	// Prefer device-reported cookies (IANA timezone or numeric offset) over IP geolocation.
	const headerTz =
		cookieTz || offsetMinutes != null
			? null
			: validTimeZone(request.headers.get('x-vercel-ip-timezone'));
	return {
		timeZone: cookieTz ?? headerTz,
		offsetMinutes
	};
}

export function runWithUserClock<T>(clock: UserClock, fn: () => T): T {
	return clockStore.run(clock, fn);
}

export function currentUserClock(): UserClock | null {
	return clockStore.getStore() ?? null;
}

export function clockParts(base: Date = new Date(), clock: UserClock | null = currentUserClock()) {
	if (clock?.timeZone) {
		const parts = new Intl.DateTimeFormat('en-CA', {
			timeZone: clock.timeZone,
			year: 'numeric',
			month: '2-digit',
			day: '2-digit',
			hour: '2-digit',
			minute: '2-digit',
			second: '2-digit',
			hourCycle: 'h23'
		}).formatToParts(base);
		const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '00';
		const hourRaw = Number(get('hour'));
		const hour = hourRaw === 24 ? 0 : hourRaw;
		return {
			year: get('year'),
			month: get('month'),
			day: get('day'),
			hour: String(hour).padStart(2, '0'),
			minute: get('minute'),
			second: get('second'),
			hourNum: hour
		};
	}

	if (clock?.offsetMinutes != null) {
		const shifted = new Date(base.getTime() + clock.offsetMinutes * 60_000);
		const pad = (n: number) => String(n).padStart(2, '0');
		return {
			year: String(shifted.getUTCFullYear()),
			month: pad(shifted.getUTCMonth() + 1),
			day: pad(shifted.getUTCDate()),
			hour: pad(shifted.getUTCHours()),
			minute: pad(shifted.getUTCMinutes()),
			second: pad(shifted.getUTCSeconds()),
			hourNum: shifted.getUTCHours()
		};
	}

	const pad = (n: number) => String(n).padStart(2, '0');
	return {
		year: String(base.getFullYear()),
		month: pad(base.getMonth() + 1),
		day: pad(base.getDate()),
		hour: pad(base.getHours()),
		minute: pad(base.getMinutes()),
		second: pad(base.getSeconds()),
		hourNum: base.getHours()
	};
}

export function clockNow(base: Date = new Date()) {
	const parts = clockParts(base);
	const date = `${parts.year}-${parts.month}-${parts.day}`;
	const stamp = `${date} ${parts.hour}:${parts.minute}:${parts.second}`;
	return { date, stamp, hour: parts.hourNum };
}
