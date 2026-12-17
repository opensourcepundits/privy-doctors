export const CLINIC_DAY = '2024-11-17';

const demoMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export type ClockContext = {
	timeZone: string | null;
	offsetMinutes: number | null;
};

let clockProvider: (() => ClockContext | null) | null = null;

export function setClockProvider(provider: (() => ClockContext | null) | null) {
	clockProvider = provider;
}

function activeClock(): ClockContext | null {
	return clockProvider ? clockProvider() : null;
}

export function hasActiveClock(): boolean {
	const clock = activeClock();
	return Boolean(clock?.timeZone || clock?.offsetMinutes != null);
}

const TZ_SUFFIX_RE = /(?:[zZ]|[+-]\d{2}(?::?\d{2})?)$/;

function isWallClockValue(value: Date | string) {
	if (typeof value !== 'string') return false;
	const trimmed = value.trim();
	if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return true;
	return (
		/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?$/.test(trimmed) &&
		!TZ_SUFFIX_RE.test(trimmed)
	);
}

function formatInActiveClock(
	value: Date | string,
	options: Intl.DateTimeFormatOptions,
	locale = 'en-US'
) {
	const date = toLive(value);
	if (isWallClockValue(value)) {
		return new Intl.DateTimeFormat(locale, options).format(date);
	}
	const clock = activeClock();
	if (clock?.timeZone) {
		return new Intl.DateTimeFormat(locale, { ...options, timeZone: clock.timeZone }).format(date);
	}
	if (clock?.offsetMinutes != null) {
		const shifted = new Date(date.getTime() + clock.offsetMinutes * 60_000);
		return new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(shifted);
	}
	return new Intl.DateTimeFormat(locale, options).format(date);
}

export function liveDay() {
	const now = new Date();
	const clock = activeClock();
	if (clock?.timeZone) {
		const parts = new Intl.DateTimeFormat('en-CA', {
			timeZone: clock.timeZone,
			year: 'numeric',
			month: '2-digit',
			day: '2-digit'
		}).formatToParts(now);
		const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '01';
		return `${get('year')}-${get('month')}-${get('day')}`;
	}
	if (clock?.offsetMinutes != null) {
		const shifted = new Date(now.getTime() + clock.offsetMinutes * 60_000);
		const pad = (part: number) => String(part).padStart(2, '0');
		return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`;
	}
	const pad = (part: number) => String(part).padStart(2, '0');
	return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function shiftDays() {
	const [year, month, day] = liveDay().split('-').map(Number);
	const today = Date.UTC(year, month - 1, day);
	const seed = asDate(CLINIC_DAY);
	const anchor = Date.UTC(seed.getFullYear(), seed.getMonth(), seed.getDate());
	return Math.round((today - anchor) / 86_400_000);
}

function inDemoSpan(year: number) {
	return year >= 2020 && year <= 2025;
}

export function toLive(value: Date | string) {
	const date = asDate(value);
	if (Number.isNaN(date.getTime()) || !inDemoSpan(date.getFullYear())) return date;
	const next = new Date(date.getTime());
	next.setDate(next.getDate() + shiftDays());
	return next;
}

export function liveProcedureYear(year: string) {
	const value = Number(year);
	if (!Number.isInteger(value) || !inDemoSpan(value)) return { at: Date.UTC(value || 0, 0, 1), label: year };
	const date = new Date(value, 6, 1);
	date.setDate(date.getDate() + shiftDays());
	return { at: date.getTime(), label: String(date.getFullYear()) };
}

function shiftNamed(month: string, day: number, year: number) {
	const index = demoMonths.indexOf(month.slice(0, 3));
	if (index < 0 || !inDemoSpan(year)) return null;
	const date = new Date(year, index, day);
	date.setDate(date.getDate() + shiftDays());
	return date;
}

export function liveCopy(text: string) {
	if (!text) return '';
	const months = demoMonths.join('|');
	const dated = text.replace(
		new RegExp(`\\b(${months})[a-z]*\\.?\\s+(?:(\\d{1,2})(?:st|nd|rd|th)?,?\\s+)?(\\d{4})\\b`, 'g'),
		(match, month: string, day: string | undefined, year: string) => {
			const shifted = shiftNamed(month, day ? Number(day) : 1, Number(year));
			if (!shifted) return match;
			if (!day) return new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric' }).format(shifted);
			return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(shifted);
		}
	);
	return dated.replace(
		new RegExp(`\\b(${months})[a-z]*\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?!,?\\s*\\d{4})`, 'g'),
		(match, month: string, day: string) => {
			const shifted = shiftNamed(month, Number(day), 2024);
			if (!shifted) return match;
			return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(shifted);
		}
	);
}

export function asDate(value: Date | string) {
	if (value instanceof Date) return new Date(value.getTime());
	const trimmed = value.trim();
	if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return new Date(`${trimmed}T00:00:00`);
	const wall = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(trimmed);
	if (wall && !TZ_SUFFIX_RE.test(trimmed)) {
		return new Date(Number(wall[1]), Number(wall[2]) - 1, Number(wall[3]), Number(wall[4]), Number(wall[5]), Number(wall[6] ?? 0));
	}
	// Normalize Postgres timestamptz strings like "2026-12-11 22:02:00.123456+00"
	// into strict ISO-8601 so every browser (including WebKit/Safari) parses the UTC offset accurately.
	const pgTz = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?)([+-]\d{2})(?::?(\d{2}))?$/.exec(trimmed);
	if (pgTz) {
		return new Date(`${pgTz[1]}T${pgTz[2]}${pgTz[3]}:${pgTz[4] ?? '00'}`);
	}
	const shortTz = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?)([+-]\d{2})$/.exec(trimmed);
	if (shortTz) {
		return new Date(`${shortTz[1]}${shortTz[2]}:00`);
	}
	return new Date(trimmed);
}

export function formatDate(value: Date | string | null | undefined) {
	if (!value) return '';
	return formatInActiveClock(value, {
		month: 'short',
		day: 'numeric',
		year: 'numeric'
	});
}

export function formatExactDate(value: Date | string | null | undefined) {
	if (!value) return '';
	if (typeof value === 'string' && isWallClockValue(value)) {
		const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
		if (match) {
			const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
			return new Intl.DateTimeFormat('en-US', {
				month: 'short',
				day: 'numeric',
				year: 'numeric'
			}).format(date);
		}
	}
	const date = asDate(value);
	if (Number.isNaN(date.getTime())) return '';
	const clock = activeClock();
	if (clock?.timeZone) {
		return new Intl.DateTimeFormat('en-US', {
			month: 'short',
			day: 'numeric',
			year: 'numeric',
			timeZone: clock.timeZone
		}).format(date);
	}
	if (clock?.offsetMinutes != null) {
		const shifted = new Date(date.getTime() + clock.offsetMinutes * 60_000);
		return new Intl.DateTimeFormat('en-US', {
			month: 'short',
			day: 'numeric',
			year: 'numeric',
			timeZone: 'UTC'
		}).format(shifted);
	}
	return new Intl.DateTimeFormat('en-US', {
		month: 'short',
		day: 'numeric',
		year: 'numeric'
	}).format(date);
}

export function isoDate(value: Date | string | null | undefined) {
	if (!value) return '';
	if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value) && isWallClockValue(value)) {
		return value.slice(0, 10);
	}
	const date = value instanceof Date ? value : new Date(value);
	if (Number.isNaN(date.getTime())) return '';
	const clock = activeClock();
	if (clock?.timeZone) {
		const parts = new Intl.DateTimeFormat('en-CA', {
			timeZone: clock.timeZone,
			year: 'numeric',
			month: '2-digit',
			day: '2-digit'
		}).formatToParts(date);
		const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '01';
		return `${get('year')}-${get('month')}-${get('day')}`;
	}
	if (clock?.offsetMinutes != null) {
		const shifted = new Date(date.getTime() + clock.offsetMinutes * 60_000);
		const pad = (part: number) => String(part).padStart(2, '0');
		return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`;
	}
	const pad = (part: number) => String(part).padStart(2, '0');
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function restDays(from: string, until: string) {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(until)) return 0;
	const start = Date.parse(`${from}T00:00:00Z`);
	const end = Date.parse(`${until}T00:00:00Z`);
	if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return 0;
	return Math.round((end - start) / 86_400_000) + 1;
}

export function certificateActive(from: Date | string | null | undefined, until: Date | string | null | undefined, today = liveDay()) {
	if (!from || !until) return false;
	const start = isoDate(toLive(from));
	const end = isoDate(toLive(until));
	return Boolean(start && end && start <= today && today <= end);
}

export function formatLongDate(value: Date | string) {
	return formatInActiveClock(value, {
		weekday: 'long',
		month: 'short',
		day: 'numeric',
		year: 'numeric'
	});
}

export function formatClinicDay(value: Date | string = CLINIC_DAY) {
	return formatInActiveClock(
		value,
		{
			day: 'numeric',
			month: 'long',
			year: 'numeric'
		},
		'en-GB'
	);
}

export function formatTime(value: Date | string) {
	return formatInActiveClock(value, {
		hour: 'numeric',
		minute: '2-digit'
	});
}

export function formatMonthDay(value: Date | string) {
	return formatInActiveClock(value, {
		month: 'short',
		day: 'numeric'
	});
}

export function formatYear(value: Date | string) {
	return formatInActiveClock(value, {
		year: 'numeric'
	});
}

export function formatDayParts(value: Date | string) {
	return {
		weekday: formatInActiveClock(value, { weekday: 'short' }),
		day: formatInActiveClock(value, { day: 'numeric' }),
		month: formatInActiveClock(value, { month: 'short' })
	};
}

export function ageOn(dob: Date | string | null | undefined, today = liveDay()) {
	if (dob == null || dob === '') return null;
	const birth = asDate(dob);
	if (Number.isNaN(birth.getTime())) return null;
	const now = asDate(today);
	let age = now.getFullYear() - birth.getFullYear();
	const month = now.getMonth() - birth.getMonth();
	if (month < 0 || (month === 0 && now.getDate() < birth.getDate())) age -= 1;
	return age;
}

export function ageLabel(dob: Date | string | null | undefined, unit: 'y' | 'years' | 'yrs' = 'y') {
	const age = ageOn(dob);
	if (age == null) return '';
	if (unit === 'years') return `${age} years`;
	if (unit === 'yrs') return `${age} yrs`;
	return `${age}y`;
}

function calendarStamp(value: Date | string) {
	const date = asDate(value);
	return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
}

export function daysUntil(value: Date | string, today = liveDay()) {
	return Math.round((calendarStamp(toLive(value)) - calendarStamp(toLive(today))) / 86_400_000);
}

export function dayRelation(value: Date | string, today = CLINIC_DAY) {
	const days = daysUntil(value, today);
	if (days === 0) return 'Today';
	if (days === 1) return 'Tomorrow';
	if (days > 1) return `In ${days} days`;
	if (days === -1) return 'Yesterday';
	return `${Math.abs(days)} days ago`;
}

export function appointmentStatus(status: string): { label: string; tone: 'brand' | 'warning' | 'success' | 'urgent' | 'muted' } {
	switch (status) {
		case 'requested':
			return { label: 'Requested', tone: 'warning' };
		case 'accepted':
		case 'confirmed':
			return { label: 'Approved', tone: 'success' };
		case 'declined':
			return { label: 'Declined', tone: 'urgent' };
		case 'rescheduled':
			return { label: 'Rescheduled', tone: 'brand' };
		case 'cancelled':
			return { label: 'Cancelled', tone: 'urgent' };
		default:
			return { label: 'Scheduled', tone: 'brand' };
	}
}

export const DEFAULT_CURRENCY = 'MUR';
export const CURRENCY_SYMBOL = 'RS';

export function money(value: string | number) {
	const amount = Number(value);
	const safe = Number.isFinite(amount) ? amount : 0;
	const formatted = new Intl.NumberFormat('en-MU', {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2
	}).format(Math.abs(safe));
	return safe < 0 ? `-${CURRENCY_SYMBOL} ${formatted}` : `${CURRENCY_SYMBOL} ${formatted}`;
}

export function initials(first: string, last: string) {
	return `${first[0] ?? ''}${last[0] ?? ''}`.toUpperCase();
}

export function fullName(first: string, last: string) {
	return `${first} ${last}`;
}

export function gaugePercent(value: number, low: number, high: number) {
	if (high <= low) return 50;
	return Math.min(100, Math.max(0, ((value - low) / (high - low)) * 100));
}
