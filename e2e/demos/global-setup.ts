import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';

const require = createRequire(import.meta.url);
const QRCode = require('qrcode') as {
	toFile: (file: string, text: string, options: Record<string, unknown>) => Promise<void>;
};

const here = path.dirname(fileURLToPath(import.meta.url));
const output = path.join(here, 'output');

function databaseUrl() {
	if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
	const envPath = path.join(here, '../../.env');
	const text = readFileSync(envPath, 'utf8');
	for (const line of text.split(/\r?\n/)) {
		if (!line || line.startsWith('#')) continue;
		const index = line.indexOf('=');
		if (index < 0) continue;
		if (line.slice(0, index) === 'DATABASE_URL') return line.slice(index + 1);
	}
	throw new Error('DATABASE_URL is not set. Copy .env.example to .env and point it at the local database.');
}

function fontFile() {
	const candidates = [
		'/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
		'/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
		'/usr/share/fonts/truetype/freefont/FreeSansBold.ttf'
	];
	return candidates.find((file) => {
		try {
			readFileSync(file);
			return true;
		} catch {
			return false;
		}
	});
}

export default async function globalSetup() {
	mkdirSync(output, { recursive: true });
	const sql = postgres(databaseUrl(), { onnotice: () => {} });
	try {
		const [row] = await sql<{ record_token: string | null }[]>`
			SELECT record_token FROM patients WHERE pid = 'PID-4089'
		`;
		if (!row) throw new Error('Seeded patient PID-4089 was not found. Run npm run db:setup.');
		const token = row.record_token ?? randomBytes(24).toString('hex');
		if (!row.record_token) {
			await sql`UPDATE patients SET record_token = ${token} WHERE pid = 'PID-4089'`;
		}
		const png = path.join(output, 'record-qr.png');
		await QRCode.toFile(png, `careos:${token}`, {
			width: 520,
			margin: 2,
			errorCorrectionLevel: 'M',
			color: { dark: '#0f172a', light: '#ffffff' }
		});
		const y4m = path.join(output, 'record-qr.y4m');
		const reel = spawnSync(
			'ffmpeg',
			[
				'-y',
				'-loop',
				'1',
				'-i',
				png,
				'-vf',
				'scale=640:480:force_original_aspect_ratio=decrease,pad=640:480:(ow-iw)/2:(oh-ih)/2:white,format=yuv420p',
				'-r',
				'15',
				'-frames:v',
				'240',
				y4m
			],
			{ encoding: 'utf8' }
		);
		if (reel.status !== 0) {
			throw new Error(`Could not build the QR camera reel.\n${reel.stderr}`);
		}
	} finally {
		await sql.end();
	}

	const font = fontFile();
	const image = path.join(output, 'demo-chest.png');
	const draw = font
		? `drawtext=fontfile=${font}:text='FICTIONAL DEMO IMAGE':fontcolor=white:fontsize=42:x=(w-text_w)/2:y=(h-text_h)/2`
		: 'null';
	const still = spawnSync(
		'ffmpeg',
		['-y', '-f', 'lavfi', '-i', 'color=c=0x1e3a5f:s=880x560', '-vf', draw, '-frames:v', '1', image],
		{ encoding: 'utf8' }
	);
	if (still.status !== 0) throw new Error(`Could not draw the demo image.\n${still.stderr}`);

	const pdf = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Count 1/Kids[3 0 R]>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 420 180]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length 118>>stream
BT /F1 14 Tf 36 120 Td (Fictional demo lab result) Tj 0 -24 Td (Not a real patient. Lipid panel placeholder.) Tj ET
endstream
endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
trailer<</Size 6/Root 1 0 R>>
%%EOF
`;
	writeFileSync(path.join(output, 'demo-lab.pdf'), pdf);
}
