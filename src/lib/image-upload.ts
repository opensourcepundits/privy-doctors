export const MAX_REPORT_FILES = 4;
export const MAX_REPORT_FILE_BYTES = 4 * 1024 * 1024;
export const MAX_SINGLE_REQUEST_FILES_BYTES = 3 * 1024 * 1024;

const MAX_RAW_IMAGE_BYTES = 25 * 1024 * 1024;
const SKIP_COMPRESSION_BYTES = 900 * 1024;
const TARGET_IMAGE_BYTES = 1.5 * 1024 * 1024;
const MAX_PASSTHROUGH_DIM = 2000;

const ACCEPTED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

const COMPRESSION_PASSES: readonly { maxSide: number; quality: number }[] = [
	{ maxSide: 2000, quality: 0.82 },
	{ maxSide: 1800, quality: 0.74 },
	{ maxSide: 1500, quality: 0.68 },
	{ maxSide: 1200, quality: 0.6 }
];

export function isPdfFile(file: File) {
	return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
}

export function isImageFile(file: File) {
	return file.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|heic|heif)$/i.test(file.name);
}

function loadImage(url: string) {
	return new Promise<HTMLImageElement>((resolve, reject) => {
		const image = new Image();
		image.onload = () => resolve(image);
		image.onerror = () => reject(new Error('unreadable'));
		image.src = url;
	});
}

function renderJpeg(image: HTMLImageElement, maxSide: number, quality: number) {
	const width = image.naturalWidth || image.width;
	const height = image.naturalHeight || image.height;
	const scale = Math.min(1, maxSide / Math.max(width, height, 1));
	const canvas = document.createElement('canvas');
	canvas.width = Math.max(1, Math.round(width * scale));
	canvas.height = Math.max(1, Math.round(height * scale));
	const context = canvas.getContext('2d');
	if (!context) return Promise.resolve(null);
	context.fillStyle = '#ffffff';
	context.fillRect(0, 0, canvas.width, canvas.height);
	context.drawImage(image, 0, 0, canvas.width, canvas.height);
	return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
}

export type QuarterTurn = 0 | 90 | 180 | 270;

export function nextQuarterTurn(current: QuarterTurn): QuarterTurn {
	return ((current + 90) % 360) as QuarterTurn;
}

export async function rotateImageFile(file: File, degrees: QuarterTurn): Promise<File | null> {
	if (degrees === 0) return file;
	const url = URL.createObjectURL(file);
	try {
		const image = await loadImage(url);
		const width = image.naturalWidth || image.width;
		const height = image.naturalHeight || image.height;
		const swap = degrees === 90 || degrees === 270;
		const canvas = document.createElement('canvas');
		canvas.width = Math.max(1, swap ? height : width);
		canvas.height = Math.max(1, swap ? width : height);
		const context = canvas.getContext('2d');
		if (!context) return null;
		context.fillStyle = '#ffffff';
		context.fillRect(0, 0, canvas.width, canvas.height);
		context.translate(canvas.width / 2, canvas.height / 2);
		context.rotate((degrees * Math.PI) / 180);
		context.drawImage(image, -width / 2, -height / 2, width, height);

		const preferPng = file.type === 'image/png';
		let mime = preferPng ? 'image/png' : 'image/jpeg';
		let blob = await new Promise<Blob | null>((resolve) =>
			canvas.toBlob(resolve, mime, mime === 'image/jpeg' ? 0.88 : undefined)
		);
		if (!blob) return null;
		if (blob.size > MAX_REPORT_FILE_BYTES && preferPng) {
			mime = 'image/jpeg';
			blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, 0.84));
			if (!blob) return null;
		}
		const ext = mime === 'image/png' ? 'png' : 'jpg';
		const base = file.name.replace(/\.[^.]+$/, '') || 'photo';
		return new File([blob], `${base}.${ext}`, {
			type: mime,
			lastModified: file.lastModified
		});
	} catch {
		return null;
	} finally {
		URL.revokeObjectURL(url);
	}
}

export async function prepareReportAttachment(
	file: File
): Promise<{ file: File; compressed: boolean } | { error: string }> {
	if (isPdfFile(file)) {
		if (file.size > MAX_REPORT_FILE_BYTES) {
			return { error: `“${file.name}” is larger than 4 MB.` };
		}
		return { file, compressed: false };
	}

	if (!isImageFile(file)) {
		return { error: `“${file.name}” is not a supported image or PDF.` };
	}

	if (file.size > MAX_RAW_IMAGE_BYTES) {
		return { error: `“${file.name}” is too large to process (max 25 MB).` };
	}

	const isGif = file.type === 'image/gif' || file.name.toLowerCase().endsWith('.gif');
	if (isGif && file.size <= MAX_REPORT_FILE_BYTES) {
		return { file, compressed: false };
	}

	const url = URL.createObjectURL(file);
	try {
		const image = await loadImage(url);
		const maxDim = Math.max(image.naturalWidth || image.width, image.naturalHeight || image.height);
		if (
			ACCEPTED_IMAGE_TYPES.has(file.type) &&
			file.size <= SKIP_COMPRESSION_BYTES &&
			maxDim <= MAX_PASSTHROUGH_DIM
		) {
			return { file, compressed: false };
		}

		let best: Blob | null = null;
		for (const pass of COMPRESSION_PASSES) {
			const blob = await renderJpeg(image, pass.maxSide, pass.quality);
			if (!blob) continue;
			if (!best || blob.size < best.size) best = blob;
			if (blob.size <= TARGET_IMAGE_BYTES) break;
		}

		if (!best) {
			if (ACCEPTED_IMAGE_TYPES.has(file.type) && file.size <= MAX_REPORT_FILE_BYTES) {
				return { file, compressed: false };
			}
			return { error: `“${file.name}” could not be processed. Try a JPG or PNG photo.` };
		}

		if (
			ACCEPTED_IMAGE_TYPES.has(file.type) &&
			file.size <= MAX_REPORT_FILE_BYTES &&
			best.size >= file.size
		) {
			return { file, compressed: false };
		}

		if (best.size > MAX_REPORT_FILE_BYTES) {
			return { error: `“${file.name}” is still larger than 4 MB after optimization.` };
		}

		const base = file.name.replace(/\.[^.]+$/, '') || 'photo';
		const optimized = new File([best], `${base}.jpg`, {
			type: 'image/jpeg',
			lastModified: file.lastModified
		});
		return { file: optimized, compressed: true };
	} catch {
		if (ACCEPTED_IMAGE_TYPES.has(file.type) && file.size <= MAX_REPORT_FILE_BYTES) {
			return { file, compressed: false };
		}
		return { error: `“${file.name}” could not be read. Use a JPG, PNG, WebP, or PDF file.` };
	} finally {
		URL.revokeObjectURL(url);
	}
}
