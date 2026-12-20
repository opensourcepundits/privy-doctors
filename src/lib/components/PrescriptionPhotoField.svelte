<script lang="ts">
	import { onDestroy } from 'svelte';
	import { enhance } from '$app/forms';
	import Icon from '#lib/components/Icon.svelte';
	import { nextQuarterTurn, rotateImageFile, type QuarterTurn } from '#lib/image-upload';

	let {
		inputId = 'prescription-photo',
		selected = $bindable(false),
		onsend
	}: { inputId?: string; selected?: boolean; onsend?: () => void } = $props();
	let baseFile = $state<File | null>(null);
	let currentFile = $state<File | null>(null);
	let rotation = $state<QuarterTurn>(0);
	let rotating = $state(false);
	let preview = $state('');
	let ready = $state(false);
	let note = $state('');
	let sending = $state(false);

	function clearPreview() {
		if (preview) URL.revokeObjectURL(preview);
		preview = '';
	}

	onDestroy(clearPreview);

	function syncPhoto(node: HTMLInputElement) {
		if (!currentFile) {
			node.value = '';
			return;
		}
		if (typeof DataTransfer === 'undefined') return;
		const transfer = new DataTransfer();
		transfer.items.add(currentFile);
		node.files = transfer.files;
	}

	function loadImage(url: string) {
		return new Promise<HTMLImageElement>((resolve, reject) => {
			const image = new Image();
			image.onload = () => resolve(image);
			image.onerror = () => reject(new Error('unreadable'));
			image.src = url;
		});
	}

	async function shrinkPhoto(file: File) {
		const url = URL.createObjectURL(file);
		try {
			const image = await loadImage(url);
			const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
			const canvas = document.createElement('canvas');
			canvas.width = Math.max(1, Math.round(image.width * scale));
			canvas.height = Math.max(1, Math.round(image.height * scale));
			const context = canvas.getContext('2d');
			if (!context) return null;
			context.fillStyle = '#ffffff';
			context.fillRect(0, 0, canvas.width, canvas.height);
			context.drawImage(image, 0, 0, canvas.width, canvas.height);
			const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
			if (!blob) return null;
			const base = file.name.replace(/\.[^.]+$/, '') || 'prescription';
			return new File([blob], `${base}.jpg`, { type: 'image/jpeg' });
		} catch {
			return null;
		} finally {
			URL.revokeObjectURL(url);
		}
	}

	async function chosen(event: Event) {
		const target = event.currentTarget as HTMLInputElement;
		const file = target.files?.[0];
		clearPreview();
		baseFile = null;
		currentFile = null;
		rotation = 0;
		ready = false;
		selected = false;
		note = '';
		if (!file) return;
		if (!file.type.startsWith('image/')) {
			target.value = '';
			note = 'Choose a JPEG, PNG, or WebP photo.';
			return;
		}
		selected = true;
		const shrunk = await shrinkPhoto(file);
		if (!shrunk) {
			target.value = '';
			selected = false;
			note = 'This photo could not be read. Choose a JPEG or PNG.';
			return;
		}
		baseFile = shrunk;
		currentFile = shrunk;
		preview = URL.createObjectURL(shrunk);
		ready = true;
	}

	async function rotate() {
		if (!baseFile || rotating || sending) return;
		note = '';
		rotating = true;
		const nextRotation = nextQuarterTurn(rotation);
		try {
			const rotated = await rotateImageFile(baseFile, nextRotation);
			if (!rotated || !baseFile) {
				note = 'Could not rotate this photo.';
				return;
			}
			const nextPreview = URL.createObjectURL(rotated);
			clearPreview();
			preview = nextPreview;
			currentFile = rotated;
			rotation = nextRotation;
		} finally {
			rotating = false;
		}
	}

	function remove() {
		clearPreview();
		baseFile = null;
		currentFile = null;
		rotation = 0;
		ready = false;
		selected = false;
		note = '';
	}
</script>

<form
	class="space-y-2"
	method="POST"
	action="?/photo"
	enctype="multipart/form-data"
	use:enhance={({ formData, cancel }) => {
		if (rotating || !currentFile) {
			cancel();
			return;
		}
		formData.set('photo', currentFile);
		onsend?.();
		sending = true;
		note = '';
		return async ({ result, update }) => {
			sending = false;
			const message = result.type === 'success' && typeof result.data?.message === 'string' ? result.data.message : '';
			if (result.type === 'success' && !message) remove();
			else note = message || 'The photo could not be saved. Try again.';
			await update({ reset: false });
		};
	}}
>
	<div class="flex flex-wrap items-center gap-2">
		<label class="btn-sm focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2" for={inputId}>
			Choose photo
			<input {@attach syncPhoto} class="sr-only" id={inputId} name="photo" type="file" accept="image/*" onchange={chosen} />
		</label>
		<button class="btn-sm" type="submit" disabled={!ready || rotating || sending}>
			{rotating ? 'Rotating…' : sending ? 'Uploading…' : 'Upload photo'}
		</button>
	</div>
	{#if note}<p class="text-sm text-danger-fg" role="alert">{note}</p>{/if}
	{#if preview}
		<div class="flex items-start justify-between gap-2 rounded-lg border border-line bg-surface-subtle p-2.5">
			<img class="max-h-48 rounded-md border border-line bg-surface object-contain" src={preview} alt="Chosen prescription preview, not yet saved" loading="lazy" decoding="async" />
			<div class="flex shrink-0 flex-col gap-1.5 sm:flex-row">
				<button
					class="inline-flex h-9 items-center gap-1 rounded-md border border-line bg-surface px-2.5 text-xs font-semibold text-ink-secondary hover:border-brand/50 hover:bg-brand-wash hover:text-brand disabled:opacity-50 pointer-coarse:h-11"
					type="button"
					disabled={rotating || sending}
					aria-label="Rotate photo 90 degrees"
					title="Rotate 90° clockwise"
					onclick={() => void rotate()}
				>
					<Icon name="rotate_right" class="text-[18px]" />
					90°
				</button>
				<button
					class="grid h-9 w-9 place-items-center rounded-md text-muted hover:bg-danger-soft hover:text-danger-fg disabled:opacity-50 pointer-coarse:h-11 pointer-coarse:w-11"
					type="button"
					disabled={sending}
					aria-label="Remove chosen photo"
					onclick={remove}
				>
					<Icon name="delete_outline" class="text-[18px]" />
				</button>
			</div>
		</div>
	{/if}
</form>
