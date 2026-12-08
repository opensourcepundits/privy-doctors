export type MapCoordinates = {
	lat: number;
	lng: number;
};

const COORD_PAIR = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/;

const ALLOWED_GOOGLE_MAPS_HOSTS = new Set([
	'maps.google.com',
	'www.google.com',
	'google.com',
	'maps.app.goo.gl',
	'goo.gl'
]);

function validCoord(lat: number, lng: number) {
	return Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

export function googleMapsUrlForCoords(lat: number, lng: number) {
	return `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

export function extractCoordinates(raw: string | null | undefined): MapCoordinates | null {
	const value = (raw ?? '').trim();
	if (!value) return null;

	const bare = COORD_PAIR.exec(value);
	if (bare) {
		const lat = Number(bare[1]);
		const lng = Number(bare[2]);
		if (validCoord(lat, lng)) return { lat, lng };
	}

	let parsed: URL;
	try {
		parsed = new URL(value);
	} catch {
		return null;
	}

	// Query params: ?q=lat,lng, ?query=lat,lng, ?ll=lat,lng, ?center=lat,lng
	for (const key of ['query', 'q', 'll', 'center', 'destination']) {
		const param = parsed.searchParams.get(key);
		if (!param) continue;
		const match = COORD_PAIR.exec(param);
		if (match) {
			const lat = Number(match[1]);
			const lng = Number(match[2]);
			if (validCoord(lat, lng)) return { lat, lng };
		}
	}

	// Google Maps data params: !3dLAT!4dLNG
	const dataPin = /!3d(-?\d{1,2}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/.exec(value);
	if (dataPin) {
		const lat = Number(dataPin[1]);
		const lng = Number(dataPin[2]);
		if (validCoord(lat, lng)) return { lat, lng };
	}

	// Google Maps viewport: /@lat,lng,zoom
	const atPin = /@(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)/.exec(parsed.pathname);
	if (atPin) {
		const lat = Number(atPin[1]);
		const lng = Number(atPin[2]);
		if (validCoord(lat, lng)) return { lat, lng };
	}

	return null;
}

export function formatCoordinates(coords: MapCoordinates) {
	return `${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`;
}

export function parseGoogleMapsPin(raw: string | null | undefined): { url: string | null; error?: string } {
	const trimmed = (raw ?? '').trim();
	if (!trimmed) return { url: null };
	if (trimmed.length > 500) {
		return { url: null, error: 'Google Maps link is too long (500 characters max).' };
	}

	const bare = COORD_PAIR.exec(trimmed);
	if (bare) {
		const lat = Number(bare[1]);
		const lng = Number(bare[2]);
		if (!validCoord(lat, lng)) {
			return { url: null, error: 'Enter valid latitude (-90 to 90) and longitude (-180 to 180).' };
		}
		return { url: googleMapsUrlForCoords(lat, lng) };
	}

	let parsed: URL;
	try {
		parsed = new URL(trimmed);
	} catch {
		return {
			url: null,
			error: 'Paste a Google Maps link (maps.google.com or maps.app.goo.gl) or latitude, longitude coordinates.'
		};
	}

	if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
		return { url: null, error: 'Use a valid https:// Google Maps link.' };
	}

	const host = parsed.hostname.toLowerCase();
	const isGoogleDomain =
		ALLOWED_GOOGLE_MAPS_HOSTS.has(host) ||
		/^(?:www\.|maps\.)?google\.[a-z]{2,3}(?:\.[a-z]{2})?$/.test(host);

	if (!isGoogleDomain) {
		return {
			url: null,
			error: 'Only Google Maps links (google.com/maps, maps.google.com, maps.app.goo.gl) or coordinates are allowed.'
		};
	}

	if (
		(host === 'google.com' || host === 'www.google.com' || /^www\.google\./.test(host)) &&
		!parsed.pathname.startsWith('/maps')
	) {
		return { url: null, error: 'Paste a Google Maps location link (google.com/maps/...).' };
	}

	if (host === 'goo.gl' && !parsed.pathname.startsWith('/maps')) {
		return { url: null, error: 'Paste a Google Maps share link (goo.gl/maps/... or maps.app.goo.gl/...).' };
	}

	parsed.protocol = 'https:';
	return { url: parsed.toString() };
}

export function cleanPinLabel(raw: string | null | undefined) {
	const trimmed = (raw ?? '').replace(/\s+/g, ' ').trim();
	if (!trimmed) return null;
	return trimmed.slice(0, 120);
}

export function googleMapsEmbedUrl(pinUrl: string | null | undefined, label?: string | null) {
	const coords = extractCoordinates(pinUrl);
	if (coords) {
		return `https://maps.google.com/maps?q=${coords.lat},${coords.lng}&z=15&output=embed`;
	}
	const text = (label ?? '').trim();
	if (text) {
		return `https://maps.google.com/maps?q=${encodeURIComponent(text)}&z=15&output=embed`;
	}
	return null;
}
