import { toLive } from './format';

export const practiceSpans = [
	{ id: 'week', label: 'This week', short: 'Week' },
	{ id: 'month', label: 'This month', short: 'Month' },
	{ id: '3m', label: 'Past 3 months', short: '3 months' },
	{ id: '6m', label: 'Past 6 months', short: '6 months' },
	{ id: 'year', label: '1 year', short: '1 year' }
] as const;

export type PracticeSpan = (typeof practiceSpans)[number]['id'];

export function practiceSpan(value: string | null | undefined): PracticeSpan {
	const match = practiceSpans.find((span) => span.id === value);
	return match?.id ?? 'month';
}

export function spanStart(span: PracticeSpan, now = new Date()) {
	const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
	if (span === 'week') {
		start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
		return start;
	}
	if (span === 'month') {
		start.setDate(1);
		return start;
	}
	if (span === '3m') {
		start.setMonth(start.getMonth() - 3);
		return start;
	}
	if (span === '6m') {
		start.setMonth(start.getMonth() - 6);
		return start;
	}
	start.setFullYear(start.getFullYear() - 1);
	return start;
}

export type PracticeVisit = { at: string; minutes: number | null };
export type PracticeScript = { at: string; name: string };

export function formatMinutes(total: number | null) {
	if (total == null) return '—';
	const minutes = Math.max(0, Math.round(total));
	if (minutes < 60) return `${minutes} min`;
	const hours = Math.floor(minutes / 60);
	const rest = minutes % 60;
	return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

function windowLabel(span: PracticeSpan, now: Date) {
	const start = spanStart(span, now);
	const day = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
	const full = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
	const from = start.getFullYear() === now.getFullYear() ? day.format(start) : full.format(start);
	return `${from} – ${full.format(now)}`;
}

export function summarizePractice(visits: PracticeVisit[], scripts: PracticeScript[], span: PracticeSpan, now = new Date()) {
	const start = spanStart(span, now);
	const end = new Date(now);
	end.setHours(23, 59, 59, 999);
	const inside = (at: string) => {
		const when = toLive(at);
		return !Number.isNaN(when.getTime()) && when >= start && when <= end;
	};
	const chosen = visits.filter((visit) => inside(visit.at));
	const timed = chosen.filter((visit) => visit.minutes != null && visit.minutes > 0);
	const total = timed.reduce((sum, visit) => sum + (visit.minutes ?? 0), 0);
	const counts = new Map<string, { key: string; name: string; count: number; at: number }>();
	for (const script of scripts) {
		if (!inside(script.at)) continue;
		const name = script.name.trim();
		const key = name.toLowerCase();
		if (!key) continue;
		const when = toLive(script.at).getTime();
		const current = counts.get(key);
		if (!current) counts.set(key, { key, name, count: 1, at: when });
		else {
			current.count += 1;
			if (when >= current.at) {
				current.at = when;
				current.name = name;
			}
		}
	}
	const ranked = [...counts.values()].sort((left, right) => right.count - left.count || right.at - left.at || left.name.localeCompare(right.name));
	const peak = ranked[0]?.count ?? 0;
	const top = ranked[0] ?? null;
	return {
		consultations: chosen.length,
		top,
		tied: top ? ranked.filter((item) => item.count === top.count).length : 0,
		ranked: ranked.map((item) => ({ ...item, share: peak ? Math.round((item.count / peak) * 100) : 0 })),
		average: timed.length ? Math.round(total / timed.length) : null,
		total: timed.length ? total : null,
		timed: timed.length,
		window: windowLabel(span, now)
	};
}
