import { execFile } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const require = createRequire(
	'C:/Users/noor_/AppData/Local/npm-cache/_npx/847c8a947acb34be/node_modules/playwright/package.json'
);
const { chromium } = require('playwright');

const modeArg = process.argv.includes('--mode')
	? process.argv[process.argv.indexOf('--mode') + 1]
	: (process.argv.find((a) => a.startsWith('--mode='))?.slice('--mode='.length) ?? 'web');

if (modeArg !== 'web' && modeArg !== 'mobile') {
	console.error('Usage: node demoreel/record-patient.mjs --mode web|mobile');
	process.exit(1);
}

const IS_MOBILE = modeArg === 'mobile';
const BASE_URL = 'https://careos.dot42.dev';
const OUT_DIR = join(process.cwd(), 'demoreel', 'splits', `patient-${modeArg}`);
const FRAMES_ROOT = join(
	'C:/Users/noor_/.gemini/antigravity/brain/6e2cd172-0d2a-4d9a-9794-057ece97e638/scratch',
	`patient-frames-${modeArg}`
);

const VIEWPORT = IS_MOBILE ? { width: 390, height: 736 } : { width: 1280, height: 720 };
const SCALE = IS_MOBILE ? 2 : 1.5;
const OUT_W = Math.round(VIEWPORT.width * SCALE); // 780 mobile | 1920 web
const OUT_H = Math.round(VIEWPORT.height * SCALE); // 1472 mobile | 1080 web

function fmtDuration(sec) {
	const total = Math.max(1, Math.round(sec));
	const m = Math.floor(total / 60);
	const s = total % 60;
	return `${m}:${String(s).padStart(2, '0')}`;
}

function fmtTimestamp(sec) {
	const total = Math.max(0, Math.round(sec));
	const m = Math.floor(total / 60);
	const s = total % 60;
	return `${m}:${String(s).padStart(2, '0')}`;
}

class ClipRecorder {
	constructor(page, cdp) {
		this.page = page;
		this.cdp = cdp;
		this.recording = false;
		this.clipDir = '';
		this.frames = [];
		this.startMs = 0;
		this.phases = [];
		this.currentCaption = '';
		this.frameCounter = 0;

		this.cdp.on('Page.screencastFrame', async ({ data, sessionId }) => {
			try {
				await this.cdp.send('Page.screencastFrameAck', { sessionId });
			} catch {
				// ignore
			}
			if (!this.recording) return;
			const ts = Date.now();
			const idx = ++this.frameCounter;
			const file = join(this.clipDir, `f_${String(idx).padStart(6, '0')}.jpg`);
			this.frames.push({ file, ts });
			await writeFile(file, Buffer.from(data, 'base64')).catch(() => {});
		});
	}

	async setCaption(label) {
		this.currentCaption = label;
		if (this.recording) {
			const offsetSec = Number(((Date.now() - this.startMs) / 1000).toFixed(2));
			this.phases.push({
				offsetSec: this.phases.length === 0 ? 0 : offsetSec,
				timestamp: fmtTimestamp(this.phases.length === 0 ? 0 : offsetSec),
				label
			});
		}
		await this.page
			.evaluate((text) => {
				window.__demoSetCaption?.(text);
			}, label)
			.catch(() => {});
	}

	async startClip(clipMeta, firstPhaseLabel) {
		this.clipMeta = clipMeta;
		this.clipDir = join(FRAMES_ROOT, clipMeta.id);
		await rm(this.clipDir, { recursive: true, force: true });
		await mkdir(this.clipDir, { recursive: true });
		this.frames = [];
		this.phases = [];
		this.frameCounter = 0;
		this.currentCaption = firstPhaseLabel;

		await this.page
			.evaluate((text) => {
				window.__demoSetCaption?.(text);
			}, firstPhaseLabel)
			.catch(() => {});
		await this.page.waitForTimeout(140);

		this.startMs = Date.now();
		this.phases.push({ offsetSec: 0, timestamp: '0:00', label: firstPhaseLabel });
		this.recording = true;

		await this.cdp.send('Page.startScreencast', {
			format: 'jpeg',
			quality: 94,
			maxWidth: OUT_W,
			maxHeight: OUT_H,
			everyNthFrame: 1
		});

		await this.page.evaluate(() => window.__demoPulse?.()).catch(() => {});
	}

	async stopClip() {
		await this.page.evaluate(() => window.__demoPulse?.()).catch(() => {});
		await this.page.waitForTimeout(250);

		this.recording = false;
		const endMs = Date.now();
		try {
			await this.cdp.send('Page.stopScreencast');
		} catch {
			// ignore
		}
		await new Promise((r) => setTimeout(r, 250));

		if (this.frames.length < 2) {
			throw new Error(`Too few frames captured for ${this.clipMeta.id}: ${this.frames.length}`);
		}

		const lines = [];
		for (let i = 0; i < this.frames.length; i += 1) {
			const cur = this.frames[i];
			const nextTs = i + 1 < this.frames.length ? this.frames[i + 1].ts : endMs;
			const durSec = Math.max(0.02, Math.min(2.5, (nextTs - cur.ts) / 1000));
			const escaped = cur.file.replace(/\\/g, '/').replace(/'/g, "'\\''");
			lines.push(`file '${escaped}'`, `duration ${durSec.toFixed(4)}`);
		}
		lines.push(`file '${this.frames[this.frames.length - 1].file.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`);

		const concatPath = join(this.clipDir, 'concat.txt');
		await writeFile(concatPath, lines.join('\n'), 'utf8');

		const outPath = join(OUT_DIR, this.clipMeta.filename);
		await execFileAsync('ffmpeg', [
			'-y',
			'-v',
			'error',
			'-f',
			'concat',
			'-safe',
			'0',
			'-i',
			concatPath,
			'-vf',
			`scale=${OUT_W}:${OUT_H}:flags=lanczos,fps=30,format=yuv420p`,
			'-c:v',
			'libx264',
			'-preset',
			'medium',
			'-crf',
			'18',
			'-movflags',
			'+faststart',
			'-an',
			outPath
		]);

		const { stdout } = await execFileAsync('ffprobe', [
			'-v',
			'error',
			'-show_entries',
			'format=duration',
			'-of',
			'csv=p=0',
			outPath
		]);
		const durationSec = Number(Number(stdout.trim()).toFixed(2));
		console.log(
			`  [${modeArg} ${this.clipMeta.number}] ${this.clipMeta.filename} | ${durationSec}s | ${this.frames.length} frames`
		);

		return {
			...this.clipMeta,
			durationSec,
			duration: fmtDuration(durationSec),
			chapters: this.phases
		};
	}
}

async function waitStable(page, ms = 500) {
	await page.waitForLoadState('networkidle').catch(() => {});
	if (ms > 0) await page.waitForTimeout(ms);
}

async function reapplyCaption(page, recorder) {
	if (!recorder.currentCaption) return;
	await page
		.evaluate((text) => {
			window.__demoSetCaption?.(text);
		}, recorder.currentCaption)
		.catch(() => {});
}

async function smoothScroll(page, deltaY, steps = 14, delayMs = 34) {
	const step = deltaY / steps;
	for (let i = 0; i < steps; i += 1) {
		await page.evaluate((dy) => window.scrollBy(0, dy), step);
		await page.waitForTimeout(delayMs);
	}
}

async function scrollInto(page, locator) {
	await locator.waitFor({ state: 'visible', timeout: 12000 });
	await locator.evaluate((el) => el.scrollIntoView({ behavior: 'smooth', block: 'center' }));
	await page.waitForTimeout(420);
}

async function tap(page, locator, recorder, { pauseBefore = 240, pauseAfter = 550, waitNav = false } = {}) {
	await scrollInto(page, locator);
	const box = await locator.boundingBox();
	if (box) {
		await page
			.evaluate(({ x, y }) => window.__demoTapRipple?.(x, y), {
				x: box.x + box.width / 2,
				y: box.y + box.height / 2
			})
			.catch(() => {});
	}
	await page.waitForTimeout(pauseBefore);
	if (waitNav) {
		await Promise.all([page.waitForLoadState('networkidle').catch(() => {}), locator.click()]);
		await waitStable(page, pauseAfter);
	} else {
		await locator.click();
		await page.waitForTimeout(pauseAfter);
	}
	await reapplyCaption(page, recorder);
}

async function typeInto(page, locator, text, recorder, { clear = true, delay = 32, pauseAfter = 380 } = {}) {
	await scrollInto(page, locator);
	const box = await locator.boundingBox();
	if (box) {
		await page
			.evaluate(({ x, y }) => window.__demoTapRipple?.(x, y), {
				x: box.x + Math.min(48, box.width / 2),
				y: box.y + box.height / 2
			})
			.catch(() => {});
	}
	await locator.click();
	if (clear) await locator.fill('');
	await locator.pressSequentially(text, { delay });
	await page.waitForTimeout(pauseAfter);
	await reapplyCaption(page, recorder);
}

async function gotoAndWait(page, path, recorder, extraMs = 800) {
	await page.goto(`${BASE_URL}${path}`, { waitUntil: 'networkidle' });
	await waitStable(page, extraMs);
	await reapplyCaption(page, recorder);
}

async function main() {
	await mkdir(OUT_DIR, { recursive: true });
	await mkdir(FRAMES_ROOT, { recursive: true });

	const browser = await chromium.launch({ headless: true });
	const context = await browser.newContext({
		viewport: VIEWPORT,
		deviceScaleFactor: SCALE,
		isMobile: IS_MOBILE,
		hasTouch: IS_MOBILE,
		colorScheme: 'light'
	});

	await context.addInitScript((isMobile) => {
		let currentText = '';

		function ensureOverlay() {
			if (!document.body) return null;
			let wrap = document.getElementById('__demo_caption_wrap');
			if (!wrap) {
				wrap = document.createElement('div');
				wrap.id = '__demo_caption_wrap';
				wrap.style.cssText = isMobile
					? 'position:fixed;left:12px;right:12px;bottom:78px;z-index:2147483646;display:flex;justify-content:center;pointer-events:none;transition:bottom 180ms ease'
					: 'position:fixed;left:18px;top:14px;z-index:2147483646;display:flex;justify-content:flex-start;pointer-events:none';

				const pill = document.createElement('div');
				pill.id = '__demo_caption_pill';
				pill.style.cssText = [
					'background:rgba(15,23,42,0.88)',
					'color:#ffffff',
					'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Inter,sans-serif',
					isMobile ? 'font-size:13px;padding:7px 13px;border-radius:999px' : 'font-size:15px;padding:7px 14px;border-radius:8px',
					'font-weight:600',
					'letter-spacing:-0.01em',
					'line-height:1.25',
					'border:1px solid rgba(255,255,255,0.14)',
					'box-shadow:0 6px 20px rgba(15,23,42,0.28)',
					'backdrop-filter:blur(8px)',
					'max-width:100%',
					'white-space:nowrap',
					'overflow:hidden',
					'text-overflow:ellipsis',
					'opacity:0',
					'transition:opacity 160ms ease'
				].join(';');
				wrap.appendChild(pill);
				document.body.appendChild(wrap);
			}
			if (isMobile) {
				const hasNav = Boolean(
					document.querySelector('nav.fixed.bottom-0, nav[aria-label="Primary"], nav[class*="bottom-0"]')
				);
				wrap.style.bottom = hasNav ? '78px' : '18px';
			}
			return wrap.querySelector('#__demo_caption_pill');
		}

		window.__demoSetCaption = (text) => {
			currentText = text || '';
			const pill = ensureOverlay();
			if (!pill) return;
			if (!currentText) {
				pill.style.opacity = '0';
				return;
			}
			pill.textContent = currentText;
			pill.style.opacity = '1';
		};

		window.__demoPulse = () => {
			const pill = ensureOverlay();
			if (pill && currentText) pill.setAttribute('data-pulse', String(Date.now()));
		};

		window.__demoTapRipple = (x, y) => {
			if (!document.body) return;
			const dot = document.createElement('div');
			dot.style.cssText = [
				'position:fixed',
				`left:${x}px`,
				`top:${y}px`,
				'width:34px',
				'height:34px',
				'margin-left:-17px',
				'margin-top:-17px',
				'border-radius:999px',
				'background:rgba(13,148,136,0.26)',
				'border:2px solid rgba(13,148,136,0.85)',
				'z-index:2147483647',
				'pointer-events:none',
				'transform:scale(0.55)',
				'opacity:0.95',
				'transition:transform 360ms cubic-bezier(0.22,1,0.36,1),opacity 360ms ease'
			].join(';');
			document.body.appendChild(dot);
			requestAnimationFrame(() => {
				dot.style.transform = 'scale(1.45)';
				dot.style.opacity = '0';
			});
			setTimeout(() => dot.remove(), 400);
		};

		document.addEventListener('DOMContentLoaded', () => {
			if (currentText) window.__demoSetCaption(currentText);
		});
	}, IS_MOBILE);

	const page = await context.newPage();
	const cdp = await context.newCDPSession(page);
	const recorder = new ClipRecorder(page, cdp);
	const results = [];

	// Authenticate as Test Patient (PID-TESTPATIENT)
	await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
	await page.fill('input[type="email"]', 'test.patient@clinica.privata');
	await page.fill('input[type="password"]', 'testdoctor');
	await Promise.all([
		page.waitForURL((u) => u.pathname === '/patient' || u.pathname.startsWith('/patient/'), { timeout: 15000 }),
		page.getByRole('button', { name: 'Sign in' }).click()
	]);
	await waitStable(page, 1000);

	// =========================================================================
	// CLIP 01: PATIENT HOME & DAILY OVERVIEW
	// =========================================================================
	await gotoAndWait(page, '/patient', recorder, 1100);
	await recorder.startClip(
		{
			id: 'patient-home',
			number: '01',
			title: 'Patient Home & Daily Overview',
			filename: `patient-01-home-${modeArg}.mp4`
		},
		'Patient Home Overview'
	);
	await page.waitForTimeout(1300);
	await smoothScroll(page, IS_MOBILE ? 420 : 280, 14, 36);
	await page.waitForTimeout(950);

	await recorder.setCaption('Daily Medicine Schedule & Vitals');
	const homeListTab = page.getByRole('button', { name: /^List$/i }).first();
	if (await homeListTab.isVisible().catch(() => false)) {
		await tap(page, homeListTab, recorder, { pauseAfter: 850 });
	}
	const homeCalTab = page.getByRole('button', { name: /^Calendar$/i }).first();
	if (await homeCalTab.isVisible().catch(() => false)) {
		await tap(page, homeCalTab, recorder, { pauseAfter: 900 });
	}
	await smoothScroll(page, IS_MOBILE ? 420 : 300, 14, 36);
	await page.waitForTimeout(950);
	results.push(await recorder.stopClip());

	// =========================================================================
	// CLIP 02: APPOINTMENT BOOKING & LIVE RESCHEDULING
	// =========================================================================
	await gotoAndWait(page, '/patient/book', recorder, 900);
	await recorder.startClip(
		{
			id: 'patient-booking',
			number: '02',
			title: 'Appointment Booking & Rescheduling',
			filename: `patient-02-booking-${modeArg}.mp4`
		},
		'Search & Filter Clinicians'
	);
	await page.waitForTimeout(850);
	const specTrigger = page.getByRole('button', { name: /All specialties/i }).first();
	if (await specTrigger.isVisible().catch(() => false)) {
		await tap(page, specTrigger, recorder, { pauseAfter: 550 });
		const gpOpt = page.getByRole('option', { name: /General Practice/i }).first();
		if (await gpOpt.isVisible().catch(() => false)) {
			await tap(page, gpOpt, recorder, { pauseAfter: 650 });
		}
	}

	await recorder.setCaption('Choose Visit Type & Open Slot');
	const dr1Btn = page
		.getByRole('button', { name: /View open times.*Dr\. Test Doctor 1|Select.*Dr\. Test Doctor 1/i })
		.first();
	await tap(page, dr1Btn, recorder, { pauseAfter: 850 });

	// Show At-home vs Clinic availability toggle
	const atHomeTab = page.getByRole('button', { name: /^At home$/i }).first();
	if (await atHomeTab.isVisible().catch(() => false)) {
		await tap(page, atHomeTab, recorder, { pauseAfter: 750 });
		const clinicTab = page.getByRole('button', { name: /^Clinic$/i }).first();
		if (await clinicTab.isVisible().catch(() => false)) {
			await tap(page, clinicTab, recorder, { pauseAfter: 650 });
		}
	}

	// Click an open highlighted date on the calendar, pick a 30-min slot, add a note, and submit!
	const openDates = page.locator('aside form div.grid-cols-7 button:not([disabled])');
	const dateCount = await openDates.count();
	if (dateCount > 0) {
		await tap(page, openDates.nth(Math.min(2, dateCount - 1)), recorder, { pauseAfter: 650 });
		const timeSlots = page.locator('aside form div.grid-cols-3 button');
		const slotCount = await timeSlots.count();
		if (slotCount > 0) {
			await tap(page, timeSlots.nth(Math.min(IS_MOBILE ? 2 : 1, slotCount - 1)), recorder, { pauseAfter: 500 });
		}
		const reasonBox = page.locator('aside form textarea[name="reason"]').first();
		if (await reasonBox.isVisible().catch(() => false)) {
			await typeInto(page, reasonBox, 'Follow-up check for blood pressure and labs', recorder, {
				delay: 26,
				pauseAfter: 450
			});
		}
		const bookBtn = page.getByRole('button', { name: /Book this time/i }).first();
		if (await bookBtn.isEnabled().catch(() => false)) {
			await tap(page, bookBtn, recorder, { pauseAfter: 900, waitNav: true });
		}
	}

	// Live rescheduling of an APPROVED or RESCHEDULED upcoming appointment on /patient/tasks!
	await recorder.setCaption('Reschedule an Approved Appointment');
	await gotoAndWait(page, '/patient/tasks', recorder, 1000);
	const reschedForm = page.locator('#visits form[action="?/reschedule"]').first();
	if (!(await reschedForm.isVisible().catch(() => false))) {
		const reschedToggle = page.locator('#visits').getByRole('button', { name: /^Reschedule$/i }).first();
		await tap(page, reschedToggle, recorder, { pauseAfter: 600 });
	}
	const daySelect = reschedForm.locator('button[data-select-trigger]').nth(0);
	if (await daySelect.isVisible().catch(() => false)) {
		await tap(page, daySelect, recorder, { pauseAfter: 550 });
		const dayOpts = page.locator('[role="option"]');
		const dOptCount = await dayOpts.count();
		await tap(page, dayOpts.nth(Math.min(IS_MOBILE ? 2 : 1, dOptCount - 1)), recorder, { pauseAfter: 550 });
	}
	const timeSelect = reschedForm.locator('button[data-select-trigger]').nth(1);
	if (await timeSelect.isVisible().catch(() => false)) {
		await tap(page, timeSelect, recorder, { pauseAfter: 550 });
		const timeOpts = page.locator('[role="option"]');
		const tOptCount = await timeOpts.count();
		await tap(page, timeOpts.nth(Math.min(IS_MOBILE ? 3 : 2, tOptCount - 1)), recorder, { pauseAfter: 550 });
	}
	const moveVisitBtn = reschedForm.getByRole('button', { name: /Move visit/i }).first();
	await tap(page, moveVisitBtn, recorder, { pauseAfter: 1100, waitNav: true });
	await page.waitForTimeout(800);
	results.push(await recorder.stopClip());

	// =========================================================================
	// CLIP 03: COMPLETE MEDICAL TIMELINE & HISTORY
	// =========================================================================
	await gotoAndWait(page, '/patient/history', recorder, 1000);
	await recorder.startClip(
		{
			id: 'patient-timeline',
			number: '03',
			title: 'Complete Medical Timeline & History',
			filename: `patient-03-timeline-${modeArg}.mp4`
		},
		'Medical History & Focused Filters'
	);
	await page.waitForTimeout(850);
	const consultsBtn = page.getByRole('button', { name: /Consultations/i }).first();
	if (await consultsBtn.isVisible().catch(() => false)) {
		await tap(page, consultsBtn, recorder, { pauseAfter: 900 });
		await smoothScroll(page, 260, 10, 32);
		await page.waitForTimeout(750);
		await smoothScroll(page, -260, 10, 28);
	}
	const diagBtn = page.getByRole('button', { name: /Diagnostics/i }).first();
	if (await diagBtn.isVisible().catch(() => false)) {
		await tap(page, diagBtn, recorder, { pauseAfter: 800 });
	}
	const allHistBtn = page.getByRole('button', { name: /All history/i }).first();
	if (await allHistBtn.isVisible().catch(() => false)) {
		await tap(page, allHistBtn, recorder, { pauseAfter: 650 });
	}

	await recorder.setCaption('Timeline & Calendar Views');
	const histCalBtn = page.getByRole('button', { name: /^Calendar$/i }).first();
	if (await histCalBtn.isVisible().catch(() => false)) {
		await tap(page, histCalBtn, recorder, { pauseAfter: 950 });
		const histTlBtn = page.getByRole('button', { name: /^Timeline$/i }).first();
		await tap(page, histTlBtn, recorder, { pauseAfter: 650 });
	}
	await smoothScroll(page, IS_MOBILE ? 480 : 380, 14, 34);
	await page.waitForTimeout(950);
	results.push(await recorder.stopClip());

	// =========================================================================
	// CLIP 04: PRESCRIPTIONS, DAILY DOSE PLAN & MEDICATION NOTES
	// =========================================================================
	await gotoAndWait(page, '/patient/prescriptions', recorder, 1000);
	await recorder.startClip(
		{
			id: 'patient-prescriptions',
			number: '04',
			title: 'Prescriptions, Daily Dose Plan & Medication Notes',
			filename: `patient-04-prescriptions-${modeArg}.mp4`
		},
		'Daily Dose Plan & Orders'
	);
	await page.waitForTimeout(900);
	await smoothScroll(page, 240, 10, 34);
	await page.waitForTimeout(700);
	const ordersTab = page.getByRole('button', { name: /^Orders$/i }).first();
	if (await ordersTab.isVisible().catch(() => false)) {
		await tap(page, ordersTab, recorder, { pauseAfter: 950 });
	}
	const calTab = page.getByRole('button', { name: /^Calendar$/i }).first();
	if (await calTab.isVisible().catch(() => false)) {
		await tap(page, calTab, recorder, { pauseAfter: 850 });
	}

	// Leave a real medication note for doctors on Today view
	await recorder.setCaption('Medication Notes & OTC Care Plan');
	const todayTab = page.getByRole('button', { name: /^Today$/i }).first();
	if (await todayTab.isVisible().catch(() => false)) {
		await tap(page, todayTab, recorder, { pauseAfter: 650 });
	}
	const noteForm = page.locator('form[action="?/note"]').first();
	if (await noteForm.isVisible().catch(() => false)) {
		const noteInput = noteForm.locator('textarea, input[type="text"]').first();
		await typeInto(page, noteInput, 'Taking with breakfast, well tolerated.', recorder, {
			delay: 28,
			pauseAfter: 400
		});
		const saveNoteBtn = noteForm.locator('button[type="submit"]').first();
		await tap(page, saveNoteBtn, recorder, { pauseAfter: 950, waitNav: true });
	}

	const otcLink = page.getByRole('link', { name: /Care plan & OTC/i }).first();
	if (await otcLink.isVisible().catch(() => false)) {
		await tap(page, otcLink, recorder, { pauseAfter: 850, waitNav: true });
		await smoothScroll(page, 360, 12, 34);
		await page.waitForTimeout(850);
	}
	results.push(await recorder.stopClip());

	// =========================================================================
	// CLIP 05: TO-DO LIST, MONITORING PLANS & STACKABLE GRAPHS
	// =========================================================================
	await gotoAndWait(page, '/patient/tasks', recorder, 1000);
	await recorder.startClip(
		{
			id: 'patient-tasks-monitoring',
			number: '05',
			title: 'To-Do List, Monitoring Plans & Stackable Graphs',
			filename: `patient-05-tasks-monitoring-${modeArg}.mp4`
		},
		'To-Do Checklist & Follow-Ups'
	);
	await page.waitForTimeout(950);
	await smoothScroll(page, IS_MOBILE ? 520 : 380, 14, 34);
	await page.waitForTimeout(950);

	await recorder.setCaption('My Tracking & Stackable Graphs');
	const viewDataLink = page.getByRole('link', { name: /View data/i }).first();
	await tap(page, viewDataLink, recorder, { pauseAfter: 950, waitNav: true });
	await smoothScroll(page, IS_MOBILE ? 360 : 280, 12, 34);
	await page.waitForTimeout(900);
	const medGraphsBtn = page.getByRole('button', { name: /Med graphs/i }).first();
	if (await medGraphsBtn.isVisible().catch(() => false)) {
		await tap(page, medGraphsBtn, recorder, { pauseAfter: 900 });
	}

	await recorder.setCaption('At-Home Vitals History');
	await gotoAndWait(page, '/patient/vitals', recorder, 900);
	const thirtyDays = page.getByRole('button', { name: /^30 days$/i }).first();
	if (await thirtyDays.isVisible().catch(() => false)) {
		await tap(page, thirtyDays, recorder, { pauseAfter: 750 });
	}
	const allDays = page.getByRole('button', { name: /^All$/i }).first();
	if (await allDays.isVisible().catch(() => false)) {
		await tap(page, allDays, recorder, { pauseAfter: 850 });
	}
	await smoothScroll(page, IS_MOBILE ? 340 : 260, 12, 34);
	await page.waitForTimeout(850);
	results.push(await recorder.stopClip());

	// =========================================================================
	// CLIP 06: SELF-REPORTING SYMPTOMS, TREATMENTS & SCANS
	// =========================================================================
	await gotoAndWait(page, '/patient/report', recorder, 900);
	await recorder.startClip(
		{
			id: 'patient-self-reports',
			number: '06',
			title: 'Self-Reporting Symptoms, Treatments & Scans',
			filename: `patient-06-self-reports-${modeArg}.mp4`
		},
		'Filing a Health Event'
	);
	await page.waitForTimeout(750);

	const kindTrigger = page.locator('main button[data-select-trigger]').first();
	if (await kindTrigger.isVisible().catch(() => false)) {
		await tap(page, kindTrigger, recorder, { pauseAfter: 500 });
		const symptomOpt = page.getByRole('option', { name: /^Symptom$/i }).first();
		if (await symptomOpt.isVisible().catch(() => false)) {
			await tap(page, symptomOpt, recorder, { pauseAfter: 600 });
		}
	}

	const titleInput = page.locator('input[name="title"]').first();
	if (await titleInput.isVisible().catch(() => false)) {
		await typeInto(page, titleInput, 'Mild evening headache', recorder, { delay: 32, pauseAfter: 350 });
	}
	const durationInput = page.locator('input[name="duration"]').first();
	if (await durationInput.isVisible().catch(() => false)) {
		await typeInto(page, durationInput, '2 hours', recorder, { delay: 35, pauseAfter: 300 });
	}
	const sevTrigger = page.locator('main button[data-select-trigger]').nth(1);
	if (await sevTrigger.isVisible().catch(() => false)) {
		await tap(page, sevTrigger, recorder, { pauseAfter: 450 });
		const modOpt = page.getByRole('option', { name: /^Moderate$/i }).first();
		if (await modOpt.isVisible().catch(() => false)) {
			await tap(page, modOpt, recorder, { pauseAfter: 450 });
		}
	}
	const detailArea = page.locator('textarea[name="detail"]').first();
	if (await detailArea.isVisible().catch(() => false)) {
		await typeInto(page, detailArea, 'Started around 4 PM, eased with rest and water.', recorder, {
			delay: 24,
			pauseAfter: 450
		});
	}

	await recorder.setCaption('Attachments & Physician Alerts');
	const tellBtn = page.getByRole('button', { name: /Tell a physician/i }).first();
	if (await tellBtn.isVisible().catch(() => false)) {
		await tap(page, tellBtn, recorder, { pauseAfter: 650 });
		const firstDocCheck = page.locator('input[name="notify_doctor"]').first();
		if (await firstDocCheck.isVisible().catch(() => false)) {
			await tap(page, firstDocCheck, recorder, { pauseAfter: 550 });
		}
	}
	await smoothScroll(page, 260, 12, 34);
	await page.waitForTimeout(850);
	results.push(await recorder.stopClip());

	// =========================================================================
	// CLIP 07: MY PHYSICIANS, QR CODE & RECORD ACCESS CONTROL
	// =========================================================================
	await gotoAndWait(page, '/patient/sharing', recorder, 1000);
	await recorder.startClip(
		{
			id: 'patient-access',
			number: '07',
			title: 'My Physicians, QR Code & Record Access Control',
			filename: `patient-07-access-${modeArg}.mp4`
		},
		'QR Code & One-Time Access Code'
	);
	await page.waitForTimeout(850);
	await smoothScroll(page, IS_MOBILE ? 360 : 280, 14, 34);
	await page.waitForTimeout(650);
	const genCodeBtn = page.getByRole('button', { name: /Generate a new code|Generate code/i }).first();
	if (await genCodeBtn.isVisible().catch(() => false)) {
		await tap(page, genCodeBtn, recorder, { pauseAfter: 950, waitNav: true });
	}
	const hideBtn = page.getByRole('button', { name: /Hide screen/i }).first();
	if (await hideBtn.isVisible().catch(() => false)) {
		await tap(page, hideBtn, recorder, { pauseAfter: 850 });
		const showBtn = page.getByRole('button', { name: /Show screen/i }).first();
		if (await showBtn.isVisible().catch(() => false)) {
			await tap(page, showBtn, recorder, { pauseAfter: 650 });
		}
	}

	await recorder.setCaption('My Physicians Access Switches');
	const physLink = page.getByRole('link', { name: /My physicians/i }).first();
	await tap(page, physLink, recorder, { pauseAfter: 950, waitNav: true });
	// Toggle 2nd physician switch off and back on to show instant control
	const secondSwitch = page.locator('main button[role="switch"], main input[type="checkbox"]').nth(1);
	if (await secondSwitch.isVisible().catch(() => false)) {
		await tap(page, secondSwitch, recorder, { pauseAfter: 850, waitNav: true });
		const secondSwitchBack = page.locator('main button[role="switch"], main input[type="checkbox"]').nth(1);
		if (await secondSwitchBack.isVisible().catch(() => false)) {
			await tap(page, secondSwitchBack, recorder, { pauseAfter: 850, waitNav: true });
		}
	} else {
		await page.waitForTimeout(900);
	}
	results.push(await recorder.stopClip());

	// =========================================================================
	// CLIP 08: MY CIRCLE — TRUSTED ACCESS & DELEGATED APPROVAL
	// =========================================================================
	await gotoAndWait(page, '/patient/circle', recorder, 1000);
	await recorder.startClip(
		{
			id: 'patient-circle',
			number: '08',
			title: 'My Circle: Trusted Access & Delegated Approval',
			filename: `patient-08-circle-${modeArg}.mp4`
		},
		'Charts Shared With You'
	);
	await page.waitForTimeout(1150);

	await recorder.setCaption('People You Granted Access');
	const grantedTab = page
		.getByRole('tab', { name: /I granted access/i })
		.or(page.getByRole('button', { name: /I granted access/i }))
		.first();
	if (await grantedTab.isVisible().catch(() => false)) {
		await tap(page, grantedTab, recorder, { pauseAfter: 850 });
	}
	await smoothScroll(page, IS_MOBILE ? 360 : 280, 14, 34);
	await page.waitForTimeout(750);
	// Toggle "Accept doctor requests" on first trustee and back to demonstrate delegated approval
	const acceptToggle = page.locator('button[role="switch"][aria-label*="Accept doctor requests" i], button[aria-label*="Accept doctor requests" i]').first();
	if (await acceptToggle.isVisible().catch(() => false)) {
		await tap(page, acceptToggle, recorder, { pauseAfter: 850, waitNav: true });
		await tap(page, acceptToggle, recorder, { pauseAfter: 750, waitNav: true });
	} else {
		await smoothScroll(page, 260, 12, 34);
		await page.waitForTimeout(900);
	}
	results.push(await recorder.stopClip());

	// =========================================================================
	// CLIP 09: VAXX CARD, CERTIFICATES, BILLING & PRIVACY CONTROLS
	// =========================================================================
	await gotoAndWait(page, '/patient/vaccinations', recorder, 900);
	await recorder.startClip(
		{
			id: 'patient-records-privacy',
			number: '09',
			title: 'Vaxx Card, Certificates, Billing & Privacy Controls',
			filename: `patient-09-records-privacy-${modeArg}.mp4`
		},
		'Vaccination Card & Certificates'
	);
	await page.waitForTimeout(950);
	const vaxSwitch = page.locator('button[role="switch"]').first();
	if (await vaxSwitch.isVisible().catch(() => false)) {
		await tap(page, vaxSwitch, recorder, { pauseAfter: 850 });
	}
	await gotoAndWait(page, '/patient/certificates', recorder, 900);
	await page.waitForTimeout(750);
	const certLink = page.locator('a[href^="/patient/certificates/"]').first();
	if (await certLink.isVisible().catch(() => false)) {
		await tap(page, certLink, recorder, { pauseAfter: 1000, waitNav: true });
	}

	await recorder.setCaption('Billing Statements & Breakdown');
	await gotoAndWait(page, '/patient/billing', recorder, 900);
	await page.waitForTimeout(700);
	const breakdownBtn = page.getByRole('button', { name: /Breakdown/i }).first();
	if (await breakdownBtn.isVisible().catch(() => false)) {
		await tap(page, breakdownBtn, recorder, { pauseAfter: 1150 });
		await page.keyboard.press('Escape');
		await page.waitForTimeout(450);
	}

	await recorder.setCaption('Profile & Screen Privacy Controls');
	await gotoAndWait(page, '/patient/profile', recorder, 900);
	const profHide = page.getByRole('button', { name: /Hide screen/i }).first();
	if (await profHide.isVisible().catch(() => false)) {
		await tap(page, profHide, recorder, { pauseAfter: 900 });
		const profShow = page.getByRole('button', { name: /Show screen/i }).first();
		if (await profShow.isVisible().catch(() => false)) {
			await tap(page, profShow, recorder, { pauseAfter: 650 });
		}
	}
	const recordsBtn = page.getByRole('button', { name: /Records & care/i }).first();
	if (await recordsBtn.isVisible().catch(() => false)) {
		await tap(page, recordsBtn, recorder, { pauseAfter: 850 });
	}
	await smoothScroll(page, IS_MOBILE ? 380 : 300, 14, 34);
	await page.waitForTimeout(900);
	results.push(await recorder.stopClip());

	const manifest = {
		source: `recorded-live-patient-${modeArg}-${VIEWPORT.width}x${VIEWPORT.height}@${SCALE}x`,
		portal: 'patient',
		viewport: modeArg,
		resolution: `${OUT_W}x${OUT_H}`,
		cdnEnvVar: 'DEMO_VIDEO_CDN_URL',
		clips: results
	};
	await writeFile(join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
	console.log(`\nSaved ${modeArg} patient manifest (${results.length} clips) to ${join(OUT_DIR, 'manifest.json')}`);

	await browser.close();
}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});
