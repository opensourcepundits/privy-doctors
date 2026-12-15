import { spawnSync } from 'node:child_process';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type Browser, type Page } from '@playwright/test';

const here = path.dirname(fileURLToPath(import.meta.url));
export const outputDir = path.join(here, '..', 'output');
export const artifactDir = process.env.DEMO_ARTIFACTS ?? '/opt/cursor/artifacts';

export const accounts = {
	gp: { email: 'irfan.ameerudden@clinica.privata', password: 'clinic-demo' },
	cardio: { email: 'sarah.jensen@clinica.privata', password: 'clinic-demo' },
	patient: { email: 'noor.yadallee@clinica.privata', password: 'clinic-demo' },
	remote: { email: 'test.doctor@clinica.privata', password: 'testdoctor' }
};

const paired = { width: 1120, height: 820 };
const single = { width: 1280, height: 800 };

export function note(line: string) {
	mkdirSync(outputDir, { recursive: true });
	appendFileSync(path.join(outputDir, 'notes.txt'), `${line}\n`);
}

export function hold(ms = 1100) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function openPage(browser: Browser, label: string, wide = false) {
	const size = wide ? single : paired;
	const context = await browser.newContext({
		viewport: size,
		recordVideo: { dir: path.join(outputDir, 'raw'), size },
		permissions: ['camera']
	});
	const page = await context.newPage();
	page.on('dialog', (dialog) => dialog.accept());
	await page.addInitScript((name) => {
		document.documentElement.dataset.demoRole = name;
	}, label);
	return page;
}

export async function signInDoctor(page: Page, account: { email: string; password: string }) {
	await page.goto('/doctors/login');
	await page.getByLabel('Clinic email').fill(account.email);
	await page.getByLabel('Password').fill(account.password);
	await page.getByRole('button', { name: 'Sign in' }).click();
	await page.waitForURL(/\/doctor(\/|$|\?)/);
	await hold(700);
}

export async function signInPatient(page: Page, account = accounts.patient) {
	await page.goto('/login');
	await page.getByLabel('Email').fill(account.email);
	await page.getByLabel('Password').fill(account.password);
	await page.getByRole('button', { name: 'Sign in' }).click();
	await page.waitForURL(/\/patient(\/|$|\?)/);
	await hold(700);
}

export async function startConsult(page: Page, query: string, button: RegExp | string = 'Select and start consultation') {
	await page.goto('/doctor/search?intent=consult');
	await page.getByPlaceholder('Search by name, NIC, passport, or PID').fill(query);
	await page.getByRole('button', { name: 'Find' }).click();
	const card = page.locator('form').filter({ hasText: query.split(' ')[0] });
	await card.getByRole('button', { name: button }).click();
	await page.waitForURL(/\/consult/);
	await hold(800);
}

export async function shot(page: Page, name: string) {
	mkdirSync(artifactDir, { recursive: true });
	const file = path.join(artifactDir, name);
	await page.screenshot({ path: file, fullPage: false });
	return file;
}

function fontFile() {
	const candidates = [
		'/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
		'/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
		'/usr/share/fonts/truetype/freefont/FreeSansBold.ttf'
	];
	return candidates.find((file) => existsSync(file)) ?? '';
}

function runFfmpeg(args: string[]) {
	const result = spawnSync('ffmpeg', ['-y', ...args], { encoding: 'utf8' });
	if (result.status !== 0) {
		throw new Error(`ffmpeg failed\n${result.stderr}`);
	}
}

export async function publish(name: string, pages: { page: Page; label: string }[]) {
	mkdirSync(artifactDir, { recursive: true });
	mkdirSync(path.join(outputDir, 'final'), { recursive: true });
	const clips: { source: string; label: string }[] = [];
	for (const item of pages) {
		const video = item.page.video();
		await item.page.context().close();
		const source = await video?.path();
		if (!source) throw new Error(`No recording for ${item.label}`);
		clips.push({ source, label: item.label });
	}
	const target = path.join(artifactDir, `${name}.mp4`);
	const copy = path.join(outputDir, 'final', `${name}.mp4`);
	const font = fontFile();
	if (clips.length === 1) {
		const label = clips[0].label.replace(/'/g, '');
		const filter = font
			? `scale=trunc(iw/2)*2:trunc(ih/2)*2,pad=iw:ih+48:0:48:0x0f172a,drawtext=fontfile=${font}:text='${label}':x=20:y=12:fontsize=26:fontcolor=white`
			: 'scale=trunc(iw/2)*2:trunc(ih/2)*2';
		runFfmpeg(['-i', clips[0].source, '-vf', filter, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', target]);
	} else {
		const filter = clips
			.map((clip, index) => {
				const text = clip.label.replace(/'/g, '');
				const base = `[${index}:v]scale=1120:820:force_original_aspect_ratio=decrease,pad=1120:820:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=25`;
				if (!font) return `${base}[v${index}]`;
				return `${base},pad=1120:868:0:48:0x0f172a,drawtext=fontfile=${font}:text='${text}':x=20:y=12:fontsize=26:fontcolor=white[v${index}]`;
			})
			.join(';');
		const stack = clips.map((_, index) => `[v${index}]`).join('');
		runFfmpeg([
			...clips.flatMap((clip) => ['-i', clip.source]),
			'-filter_complex',
			`${filter};${stack}hstack=inputs=${clips.length}:shortest=1`,
			'-c:v',
			'libx264',
			'-pix_fmt',
			'yuv420p',
			'-movflags',
			'+faststart',
			target
		]);
	}
	copyFileSync(target, copy);
	note(`${name}.mp4`);
}

export async function expectHeading(page: Page, name: string | RegExp) {
	await expect(page.getByRole('heading', { name })).toBeVisible();
}

export function readNotes() {
	const file = path.join(outputDir, 'notes.txt');
	return existsSync(file) ? readFileSync(file, 'utf8') : '';
}
