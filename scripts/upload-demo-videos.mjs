import { readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { put } from '@vercel/blob';

const ROOT = process.cwd();
const MANIFEST_PATHS = {
	desktop: join(ROOT, 'demoreel', 'splits', 'doctor', 'manifest.json'),
	mobile: join(ROOT, 'demoreel', 'splits', 'doctor-mobile', 'manifest.json'),
	'patient-web': join(ROOT, 'demoreel', 'splits', 'patient-web', 'manifest.json'),
	'patient-mobile': join(ROOT, 'demoreel', 'splits', 'patient-mobile', 'manifest.json')
};
const ENV_PATH = join(ROOT, '.env');
const BLOB_PREFIX = 'demo';
const CACHE_MAX_AGE_SECONDS = 31536000; // 1 year

function parseArgs(argv) {
	const args = { dryRun: false, writeEnv: false, token: '', only: '' };
	for (let i = 0; i < argv.length; i += 1) {
		const arg = argv[i];
		if (arg === '--dry-run') {
			args.dryRun = true;
		} else if (arg === '--write-env') {
			args.writeEnv = true;
		} else if (arg === '--token' && argv[i + 1]) {
			args.token = argv[i + 1];
			i += 1;
		} else if (arg.startsWith('--token=')) {
			args.token = arg.slice('--token='.length);
		} else if (arg === '--only' && argv[i + 1]) {
			args.only = argv[i + 1];
			i += 1;
		} else if (arg.startsWith('--only=')) {
			args.only = arg.slice('--only='.length);
		}
	}
	return args;
}

async function readEnvFile(path) {
	try {
		const raw = await readFile(path, 'utf8');
		const entries = {};
		for (const line of raw.split(/\r?\n/)) {
			const trimmed = line.trim();
			if (!trimmed || trimmed.startsWith('#')) continue;
			const eq = trimmed.indexOf('=');
			if (eq <= 0) continue;
			const key = trimmed.slice(0, eq).trim();
			let value = trimmed.slice(eq + 1).trim();
			if (
				(value.startsWith('"') && value.endsWith('"')) ||
				(value.startsWith("'") && value.endsWith("'"))
			) {
				value = value.slice(1, -1);
			}
			entries[key] = value;
		}
		return entries;
	} catch {
		return {};
	}
}

async function upsertEnvVar(path, key, value) {
	let raw = '';
	try {
		raw = await readFile(path, 'utf8');
	} catch {
		raw = '';
	}
	const line = `${key}=${value}`;
	const pattern = new RegExp(`^${key}=.*$`, 'm');
	const next = pattern.test(raw)
		? raw.replace(pattern, line)
		: `${raw.trimEnd()}${raw.trimEnd() ? '\n' : ''}${line}\n`;
	await writeFile(path, next, 'utf8');
}

async function main() {
	const args = parseArgs(process.argv.slice(2));
	const envFile = await readEnvFile(ENV_PATH);
	const token = (
		args.token ||
		process.env.DEMO_BLOB_READ_WRITE_TOKEN ||
		envFile.DEMO_BLOB_READ_WRITE_TOKEN ||
		''
	).trim();

	if (!args.dryRun && !token) {
		console.error(
			[
				'Missing DEMO_BLOB_READ_WRITE_TOKEN.',
				'Create a separate PUBLIC Vercel Blob store (do not reuse the private BLOB_READ_WRITE_TOKEN used for patient uploads):',
				'  1. vercel login',
				'  2. vercel blob create-store careos-demo-videos --access public',
				'  3. Add DEMO_BLOB_READ_WRITE_TOKEN=<token> to .env (or pass --token <token>)',
				'  4. node scripts/upload-demo-videos.mjs --write-env'
			].join('\n')
		);
		process.exit(1);
	}

	const targetKeys =
		args.only === 'patient'
			? ['patient-web', 'patient-mobile']
			: args.only === 'doctor'
				? ['desktop', 'mobile']
				: args.only
					? [args.only]
					: Object.keys(MANIFEST_PATHS);
	const clipsToUpload = [];
	for (const key of targetKeys) {
		const manifestPath = MANIFEST_PATHS[key];
		if (!manifestPath) {
			throw new Error(`Unknown --only target "${key}". Use desktop, mobile, doctor, patient-web, patient-mobile, or patient.`);
		}
		let manifest;
		try {
			manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
		} catch {
			if (args.only) throw new Error(`Manifest not found: ${manifestPath}`);
			continue;
		}
		const clipsDir = dirname(manifestPath);
		for (const clip of manifest.clips ?? []) {
			clipsToUpload.push({ ...clip, localFile: resolve(clipsDir, clip.filename), variant: key });
		}
	}

	if (clipsToUpload.length === 0) {
		throw new Error('No clips found in any manifest.');
	}

	console.log(
		`${args.dryRun ? '[dry-run] ' : ''}Uploading ${clipsToUpload.length} clips to public Vercel Blob under "${BLOB_PREFIX}/"...`
	);

	let baseUrl = '';

	for (const clip of clipsToUpload) {
		const info = await stat(clip.localFile);
		const sizeMB = (info.size / (1024 * 1024)).toFixed(2);
		const pathname = `${BLOB_PREFIX}/${clip.filename}`;

		if (args.dryRun) {
			console.log(`  [${clip.variant} ${clip.number}] ${pathname} (${sizeMB} MB) -> dry-run`);
			continue;
		}

		const bytes = await readFile(clip.localFile);
		const result = await put(pathname, bytes, {
			access: 'public',
			token,
			addRandomSuffix: false,
			allowOverwrite: true,
			contentType: 'video/mp4',
			cacheControlMaxAge: CACHE_MAX_AGE_SECONDS,
			multipart: info.size > 4 * 1024 * 1024
		});

		baseUrl = result.url.slice(0, result.url.lastIndexOf('/'));
		console.log(`  [${clip.variant} ${clip.number}] ${clip.filename} (${sizeMB} MB) -> ${result.url}`);
	}

	if (args.dryRun) {
		console.log('\nDry run complete. Pass DEMO_BLOB_READ_WRITE_TOKEN to upload.');
		return;
	}

	console.log(`\nUploaded ${clipsToUpload.length} clips.`);
	console.log(`Public base URL: ${baseUrl}`);

	if (args.writeEnv && baseUrl) {
		await upsertEnvVar(ENV_PATH, 'DEMO_VIDEO_CDN_URL', baseUrl);
		console.log(`Wrote DEMO_VIDEO_CDN_URL=${baseUrl} to .env`);
	} else if (baseUrl) {
		console.log(
			`\nSet either DEMO_VIDEO_CDN_URL=${baseUrl} or DEMO_BLOB_READ_WRITE_TOKEN in Vercel (or re-run with --write-env for local .env).`
		);
	}
}

main().catch((err) => {
	console.error(err instanceof Error ? err.message : err);
	process.exit(1);
});
