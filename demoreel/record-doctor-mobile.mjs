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

const BASE_URL = 'https://careos.dot42.dev';
const OUT_DIR = join(process.cwd(), 'demoreel', 'splits', 'doctor-mobile');
const FRAMES_ROOT = join(
	'C:/Users/noor_/.gemini/antigravity/brain/6e2cd172-0d2a-4d9a-9794-057ece97e638/scratch',
	'mobile-frames'
);

const VIEWPORT = { width: 390, height: 736 }; // exact 9:17 phone bezel aspect ratio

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

class MobileClipRecorder {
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
				// ignore if page closed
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
		await this.page.waitForTimeout(120);

		this.startMs = Date.now();
		this.phases.push({ offsetSec: 0, timestamp: '0:00', label: firstPhaseLabel });
		this.recording = true;

		await this.cdp.send('Page.startScreencast', {
			format: 'jpeg',
			quality: 94,
			maxWidth: VIEWPORT.width * 2,
			maxHeight: VIEWPORT.height * 2,
			everyNthFrame: 1
		});

		// Force an immediate paint frame so frame 1 is right at t=0
		await this.page
			.evaluate(() => {
				window.__demoPulse?.();
			})
			.catch(() => {});
	}

	async stopClip() {
		await this.page
			.evaluate(() => {
				window.__demoPulse?.();
			})
			.catch(() => {});
		await this.page.waitForTimeout(250);

		this.recording = false;
		const endMs = Date.now();
		try {
			await this.cdp.send('Page.stopScreencast');
		} catch {
			// ignore
		}
		// Give any in-flight frame writes a moment to flush
		await new Promise((r) => setTimeout(r, 250));

		if (this.frames.length < 2) {
			throw new Error(`Too few frames captured for ${this.clipMeta.id}: ${this.frames.length}`);
		}

		// Build ffmpeg concat script with exact per-frame durations
		const lines = [];
		for (let i = 0; i < this.frames.length; i += 1) {
			const cur = this.frames[i];
			const nextTs = i + 1 < this.frames.length ? this.frames[i + 1].ts : endMs;
			const durSec = Math.max(0.02, Math.min(2.5, (nextTs - cur.ts) / 1000));
			const escaped = cur.file.replace(/\\/g, '/').replace(/'/g, "'\\''");
			lines.push(`file '${escaped}'`);
			lines.push(`duration ${durSec.toFixed(4)}`);
		}
		const lastEsc = this.frames[this.frames.length - 1].file.replace(/\\/g, '/').replace(/'/g, "'\\''");
		lines.push(`file '${lastEsc}'`);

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
			`scale=${VIEWPORT.width * 2}:${VIEWPORT.height * 2}:flags=lanczos,fps=30,format=yuv420p`,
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
			`  [${this.clipMeta.number}] ${this.clipMeta.filename} | ${durationSec}s | ${this.frames.length} captured frames`
		);

		return {
			...this.clipMeta,
			durationSec,
			duration: fmtDuration(durationSec),
			chapters: this.phases
		};
	}
}

async function waitStable(page, ms = 400) {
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

async function smoothScroll(page, deltaY, steps = 14, delayMs = 32) {
	const step = deltaY / steps;
	for (let i = 0; i < steps; i += 1) {
		await page.evaluate((dy) => window.scrollBy(0, dy), step);
		await page.waitForTimeout(delayMs);
	}
}

async function scrollLocatorIntoView(page, locator) {
	await locator.waitFor({ state: 'visible', timeout: 12000 });
	await locator.evaluate((el) => {
		el.scrollIntoView({ behavior: 'smooth', block: 'center' });
	});
	await page.waitForTimeout(450);
}

async function tap(page, locator, recorder, { pauseBefore = 260, pauseAfter = 450, waitNav = false } = {}) {
	await scrollLocatorIntoView(page, locator);
	const box = await locator.boundingBox();
	if (box) {
		const cx = box.x + box.width / 2;
		const cy = box.y + box.height / 2;
		await page
			.evaluate(({ x, y }) => window.__demoTapRipple?.(x, y), { x: cx, y: cy })
			.catch(() => {});
	}
	await page.waitForTimeout(pauseBefore);
	if (waitNav) {
		await Promise.all([
			page.waitForLoadState('networkidle').catch(() => {}),
			locator.click()
		]);
		await waitStable(page, pauseAfter);
		await reapplyCaption(page, recorder);
	} else {
		await locator.click();
		await page.waitForTimeout(pauseAfter);
		await reapplyCaption(page, recorder);
	}
}

async function typeInto(page, locator, text, recorder, { clear = true, delay = 36, pauseAfter = 350 } = {}) {
	await scrollLocatorIntoView(page, locator);
	const box = await locator.boundingBox();
	if (box) {
		await page
			.evaluate(({ x, y }) => window.__demoTapRipple?.(x, y), {
				x: box.x + Math.min(40, box.width / 2),
				y: box.y + box.height / 2
			})
			.catch(() => {});
	}
	await locator.click();
	if (clear) {
		await locator.fill('');
	}
	await locator.pressSequentially(text, { delay });
	await page.waitForTimeout(pauseAfter);
	await reapplyCaption(page, recorder);
}

async function main() {
	await mkdir(OUT_DIR, { recursive: true });
	await mkdir(FRAMES_ROOT, { recursive: true });

	const browser = await chromium.launch({ headless: true });
	const context = await browser.newContext({
		viewport: VIEWPORT,
		deviceScaleFactor: 2,
		isMobile: true,
		hasTouch: true,
		colorScheme: 'light'
	});

	// Inject crisp mobile caption pill & tap ripple overlay across all navigations
	await context.addInitScript(() => {
		let currentText = '';

		function ensureOverlay() {
			if (!document.body) return null;
			let wrap = document.getElementById('__demo_caption_wrap');
			if (!wrap) {
				wrap = document.createElement('div');
				wrap.id = '__demo_caption_wrap';
				wrap.style.cssText = [
					'position:fixed',
					'left:12px',
					'right:12px',
					'bottom:78px',
					'z-index:2147483646',
					'display:flex',
					'justify-content:center',
					'pointer-events:none',
					'transition:bottom 180ms ease'
				].join(';');

				const pill = document.createElement('div');
				pill.id = '__demo_caption_pill';
				pill.style.cssText = [
					'background:rgba(15,23,42,0.88)',
					'color:#ffffff',
					'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Inter,sans-serif',
					'font-size:13px',
					'font-weight:600',
					'letter-spacing:-0.01em',
					'line-height:1.25',
					'padding:7px 13px',
					'border-radius:999px',
					'border:1px solid rgba(255,255,255,0.14)',
					'box-shadow:0 6px 20px rgba(15,23,42,0.28)',
					'backdrop-filter:blur(8px)',
					'max-width:100%',
					'text-align:center',
					'white-space:nowrap',
					'overflow:hidden',
					'text-overflow:ellipsis',
					'opacity:0',
					'transition:opacity 160ms ease'
				].join(';');
				wrap.appendChild(pill);
				document.body.appendChild(wrap);
			}
			const hasBottomNav = Boolean(
				document.querySelector('nav.fixed.bottom-0, nav[aria-label="Primary"], nav[class*="bottom-0"]')
			);
			wrap.style.bottom = hasBottomNav ? '78px' : '18px';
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
			if (pill && currentText) {
				pill.setAttribute('data-pulse', String(Date.now()));
			}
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
				'transition:transform 360ms cubic-bezier(0.22,1,0.36,1), opacity 360ms ease'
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
	});

	const page = await context.newPage();
	const cdp = await context.newCDPSession(page);
	const recorder = new MobileClipRecorder(page, cdp);
	const results = [];

	// Authenticate once before clip 01 starts
	await page.goto(`${BASE_URL}/doctors/login`, { waitUntil: 'networkidle' });
	await page.fill('input[type="email"]', 'testdoctor1@clinica.privata');
	await page.fill('input[type="password"]', 'testdoctor');
	await Promise.all([
		page.waitForURL((u) => u.pathname === '/doctor' || u.pathname.startsWith('/doctor/'), { timeout: 15000 }),
		page.getByRole('button', { name: 'Sign in' }).click()
	]);
	await waitStable(page, 600);

	// =========================================================================
	// CLIP 01: DAILY SCHEDULE & BOOKINGS (4 phases)
	// =========================================================================
	await recorder.startClip(
		{
			id: 'schedule',
			number: '01',
			title: 'Daily Schedule & Bookings',
			filename: 'doctor-01-daily-schedule-mobile.mp4'
		},
		'Daily Clinic Schedule Overview'
	);
	await page.waitForTimeout(1400);
	await smoothScroll(page, 460, 18, 38);
	await page.waitForTimeout(900);
	await smoothScroll(page, 460, 18, 38);
	await page.waitForTimeout(900);
	await smoothScroll(page, -920, 14, 30);
	await page.waitForTimeout(600);

	// Phase 2: Rescheduling a Same-Day Visit
	await recorder.setCaption('Rescheduling a Same-Day Visit');
	const todayCard = page.locator('section[aria-labelledby="today-heading"] li').nth(2);
	await scrollLocatorIntoView(page, todayCard);
	const bookingSummary = todayCard.locator('details > summary').first();
	if (await bookingSummary.isVisible().catch(() => false)) {
		await tap(page, bookingSummary, recorder, { pauseAfter: 500 });
	}
	const todayReschedForm = todayCard.locator('form[action="?/reschedule"]');
	if (!(await todayReschedForm.isVisible().catch(() => false))) {
		const reschedBtn = todayCard.getByRole('button', { name: /^Reschedule$/i }).first();
		if (await reschedBtn.isVisible().catch(() => false)) {
			await tap(page, reschedBtn, recorder, { pauseAfter: 500 });
		}
	}
	const todayTimeTrigger = todayCard.locator('form[action="?/reschedule"] button[data-select-trigger]').nth(1);
	if (await todayTimeTrigger.isVisible().catch(() => false)) {
		await tap(page, todayTimeTrigger, recorder, { pauseAfter: 450 });
		const timeOpt = page.locator('[role="option"]').nth(2);
		await tap(page, timeOpt, recorder, { pauseAfter: 450 });
		const moveBtn = todayCard.locator('form[action="?/reschedule"] button[type="submit"]');
		await tap(page, moveBtn, recorder, { pauseAfter: 900, waitNav: true });
		await page.waitForTimeout(900);
	}

	// Phase 3: Canceling Visits with Patient Notes
	await recorder.setCaption('Canceling Visits with Patient Notes');
	const upcomingSection = page.locator('section[aria-labelledby="upcoming-heading"]');
	await scrollLocatorIntoView(page, upcomingSection);
	await page.waitForTimeout(500);

	// Find first non-cancelled upcoming item
	const activeUpcoming = upcomingSection.locator('ol > li').filter({ hasNotText: 'CANCELLED' });
	const cancelTarget = activeUpcoming.first();
	if (await cancelTarget.isVisible().catch(() => false)) {
		await tap(page, cancelTarget.locator('details > summary').first(), recorder, { pauseAfter: 500 });
		const cancelToggle = cancelTarget.getByRole('button', { name: /Cancel visit|Decline/i }).first();
		await tap(page, cancelToggle, recorder, { pauseAfter: 450 });
		const noteBox = cancelTarget.locator('form[action="?/decline"] textarea[name="note"]');
		await typeInto(page, noteBox, 'Reviewed your scans — no follow-up visit needed.', recorder, {
			delay: 30,
			pauseAfter: 450
		});
		const confirmCancel = cancelTarget.locator('form[action="?/decline"] button[type="submit"]');
		await tap(page, confirmCancel, recorder, { pauseAfter: 1000, waitNav: true });
		await page.waitForTimeout(800);
	}

	// Phase 4: Moving an Upcoming Appointment
	await recorder.setCaption('Moving an Upcoming Appointment');
	const moveTarget = upcomingSection.locator('ol > li').filter({ hasNotText: 'CANCELLED' }).first();
	if (await moveTarget.isVisible().catch(() => false)) {
		await tap(page, moveTarget.locator('details > summary').first(), recorder, { pauseAfter: 500 });
		const moveReschedForm = moveTarget.locator('form[action="?/reschedule"]');
		if (!(await moveReschedForm.isVisible().catch(() => false))) {
			const reschedBtn2 = moveTarget.getByRole('button', { name: /^Reschedule$/i }).first();
			if (await reschedBtn2.isVisible().catch(() => false)) {
				await tap(page, reschedBtn2, recorder, { pauseAfter: 450 });
			}
		}
		const dayTrigger = moveTarget.locator('form[action="?/reschedule"] button[data-select-trigger]').nth(0);
		if (await dayTrigger.isVisible().catch(() => false)) {
			await tap(page, dayTrigger, recorder, { pauseAfter: 450 });
			const dayOpt = page.locator('[role="option"]').first();
			await tap(page, dayOpt, recorder, { pauseAfter: 450 });
			const timeTrigger2 = moveTarget.locator('form[action="?/reschedule"] button[data-select-trigger]').nth(1);
			await tap(page, timeTrigger2, recorder, { pauseAfter: 450 });
			const timeOpt2 = page.locator('[role="option"]').nth(1);
			await tap(page, timeOpt2, recorder, { pauseAfter: 450 });
			const submitMove = moveTarget.locator('form[action="?/reschedule"] button[type="submit"]');
			await tap(page, submitMove, recorder, { pauseAfter: 1000, waitNav: true });
			await page.waitForTimeout(900);
		}
	}

	results.push(await recorder.stopClip());

	// =========================================================================
	// CLIP 02: PRACTICE ANALYTICS OVERVIEW (1 phase)
	// =========================================================================
	const dataNavLink = page.locator('nav a[href="/doctor/analytics"]').filter({ visible: true }).first();
	await dataNavLink.click();
	await waitStable(page, 600);

	await recorder.startClip(
		{
			id: 'practice-analytics',
			number: '02',
			title: 'Practice Analytics Overview',
			filename: 'doctor-02-practice-analytics-mobile.mp4'
		},
		'Practice Analytics Overview'
	);
	await page.waitForTimeout(1000);
	const threeMonths = page.getByRole('radio', { name: /3 months/i });
	if (await threeMonths.isVisible().catch(() => false)) {
		await tap(page, threeMonths, recorder, { pauseAfter: 900 });
	}
	const sixMonths = page.getByRole('radio', { name: /6 months/i });
	if (await sixMonths.isVisible().catch(() => false)) {
		await tap(page, sixMonths, recorder, { pauseAfter: 900 });
	}
	await smoothScroll(page, 420, 16, 36);
	await page.waitForTimeout(1200);
	results.push(await recorder.stopClip());

	// =========================================================================
	// CLIP 03: PATIENT DIRECTORY, CHART & TIMELINE (2 phases)
	// =========================================================================
	await page.goto(`${BASE_URL}/doctor/analytics/patients`, { waitUntil: 'networkidle' });
	await waitStable(page, 500);

	await recorder.startClip(
		{
			id: 'patient-directory-timeline',
			number: '03',
			title: 'Patient Directory, Chart & Timeline',
			filename: 'doctor-03-patient-directory-timeline-mobile.mp4'
		},
		'Patient Directory and Visit History'
	);
	await page.waitForTimeout(900);

	// Expand Test Patient row to preview recent visits inline
	const testPatientRow = page.locator('tbody tr').filter({ hasText: 'PID-TESTPATIENT' }).first();
	await scrollLocatorIntoView(page, testPatientRow);
	const expandBtn = testPatientRow.locator('button').last();
	await tap(page, expandBtn, recorder, { pauseAfter: 1100 });
	await smoothScroll(page, 200, 10, 32);
	await page.waitForTimeout(900);

	// Phase 2: Patient Chart and Timeline
	await recorder.setCaption('Patient Chart and Timeline');
	const chartLink = testPatientRow.locator('a[href*="/doctor/patients/PID-TESTPATIENT"]').first();
	await tap(page, chartLink, recorder, { pauseAfter: 800, waitNav: true });

	const calBtn = page.getByRole('button', { name: /^Calendar$/i }).first();
	if (await calBtn.isVisible().catch(() => false)) {
		await tap(page, calBtn, recorder, { pauseAfter: 900 });
		const tlBtn = page.getByRole('button', { name: /^Timeline$/i }).first();
		await tap(page, tlBtn, recorder, { pauseAfter: 650 });
	}
	const consultsFilter = page.getByRole('button', { name: /Consults/i }).first();
	if (await consultsFilter.isVisible().catch(() => false)) {
		await tap(page, consultsFilter, recorder, { pauseAfter: 700 });
	}
	const allFilter = page.getByRole('button', { name: /^All/i }).first();
	if (await allFilter.isVisible().catch(() => false)) {
		await tap(page, allFilter, recorder, { pauseAfter: 600 });
	}
	await smoothScroll(page, 380, 14, 34);
	await page.waitForTimeout(900);
	await smoothScroll(page, -380, 12, 28);
	await page.waitForTimeout(400);
	results.push(await recorder.stopClip());

	// =========================================================================
	// CLIP 04: CLINICAL INTAKE & CONSULTATION NOTES (1 phase)
	// =========================================================================
	// Ensure we are at top of Test Patient chart and start consultation
	await page.evaluate(() => window.scrollTo(0, 0));
	await page.waitForTimeout(250);
	const startConsultLink = page
		.getByRole('link', { name: /Start consultation|Continue consultation|Resume/i })
		.first();
	await Promise.all([
		page.waitForURL('**/consult**', { timeout: 15000 }),
		startConsultLink.click()
	]);
	await waitStable(page, 500);
	// If resumed onto /orders, jump back to intake /consult
	if (page.url().includes('/consult/orders')) {
		await page.goto(`${BASE_URL}/doctor/patients/PID-TESTPATIENT/consult`, { waitUntil: 'networkidle' });
		await waitStable(page, 400);
	}

	await recorder.startClip(
		{
			id: 'clinical-intake',
			number: '04',
			title: 'Clinical Intake & Consultation Notes',
			filename: 'doctor-04-clinical-intake-mobile.mp4'
		},
		'Clinical Intake and Notes'
	);
	await page.waitForTimeout(900);

	// Log Vital Sign
	await tap(page, page.getByRole('button', { name: /Vital Sign/i }).first(), recorder, { pauseAfter: 350 });
	await typeInto(page, page.locator('#entry-label'), 'BP 128/82 mmHg', recorder, { delay: 36, pauseAfter: 300 });
	await tap(page, page.getByRole('button', { name: /Add to log/i }).first(), recorder, { pauseAfter: 600 });
	await page
		.waitForFunction(() => (document.querySelector('#entry-label')?.value ?? '') === '', null, { timeout: 8000 })
		.catch(() => {});

	// Log Observation
	await tap(page, page.getByRole('button', { name: /Observation/i }).first(), recorder, { pauseAfter: 350 });
	await typeInto(page, page.locator('#entry-label'), 'Clear lung fields bilaterally', recorder, {
		delay: 32,
		pauseAfter: 300
	});
	await tap(page, page.getByRole('button', { name: /Add to log/i }).first(), recorder, { pauseAfter: 600 });
	await page
		.waitForFunction(() => (document.querySelector('#entry-label')?.value ?? '') === '', null, { timeout: 8000 })
		.catch(() => {});

	// Log Symptom
	await tap(page, page.getByRole('button', { name: /Symptom/i }).first(), recorder, { pauseAfter: 350 });
	await typeInto(page, page.locator('#entry-label'), 'Mild evening cough for 3 days', recorder, {
		delay: 32,
		pauseAfter: 300
	});
	await tap(page, page.getByRole('button', { name: /Add to log/i }).first(), recorder, { pauseAfter: 650 });
	await page
		.waitForFunction(() => (document.querySelector('#entry-label')?.value ?? '') === '', null, { timeout: 8000 })
		.catch(() => {});

	// Narrative note
	await typeInto(
		page,
		page.locator('#narrative'),
		'Blood pressure stable; mild dry cough without fever. Starting symptomatic therapy and ordering follow-up stress test.',
		recorder,
		{ delay: 22, pauseAfter: 700 }
	);

	// Proceed to orders & disposition
	await tap(
		page,
		page.getByRole('button', { name: /Proceed to orders and disposition/i }).first(),
		recorder,
		{ pauseAfter: 700, waitNav: true }
	);
	await page.waitForURL('**/consult/orders**', { timeout: 15000 }).catch(() => {});
	await waitStable(page, 400);
	results.push(await recorder.stopClip());

	// =========================================================================
	// CLIP 05: STRUCTURED E-PRESCRIPTION ORDERS (1 phase)
	// =========================================================================
	await page.evaluate(() => window.scrollTo(0, 0));
	await page.waitForTimeout(300);

	await recorder.startClip(
		{
			id: 'eprescriptions',
			number: '05',
			title: 'Structured e-Prescription Orders',
			filename: 'doctor-05-eprescriptions-mobile.mp4'
		},
		'Structured e-Prescription Orders'
	);
	await page.waitForTimeout(700);

	// Medication 1: Panadol
	await tap(page, page.locator('#section-rx').getByRole('button', { name: /Add medication/i }), recorder, {
		pauseAfter: 450
	});
	await typeInto(page, page.locator('#med-title'), 'Panadol', recorder, { delay: 45, pauseAfter: 550 });
	const panadolMatch = page.locator('#section-rx ul button').first();
	if (await panadolMatch.isVisible().catch(() => false)) {
		await tap(page, panadolMatch, recorder, { pauseAfter: 400 });
	}
	await tap(page, page.locator('label:has(input[name="frequency"][value="Twice a day"])'), recorder, {
		pauseAfter: 350
	});
	await tap(page, page.locator('label:has(input[name="meal"][value="Without food"])'), recorder, {
		pauseAfter: 350
	});
	await tap(page, page.getByRole('button', { name: /Save medication/i }), recorder, { pauseAfter: 700 });
	await page.locator('#med-title').waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {});
	await waitStable(page, 400);

	// Medication 2: Amoxicillin (frequency-ranked autocomplete)
	await tap(page, page.locator('#section-rx').getByRole('button', { name: /Add medication/i }), recorder, {
		pauseAfter: 450
	});
	await typeInto(page, page.locator('#med-title'), 'amox', recorder, { delay: 65, pauseAfter: 700 });
	const amoxMatch = page.locator('#section-rx ul button').first();
	if (await amoxMatch.isVisible().catch(() => false)) {
		await tap(page, amoxMatch, recorder, { pauseAfter: 450 });
	}
	await tap(page, page.locator('label:has(input[name="frequency"][value="Three times a day"])'), recorder, {
		pauseAfter: 350
	});
	await tap(page, page.locator('label:has(input[name="meal"][value="With food"])'), recorder, {
		pauseAfter: 350
	});
	await tap(page, page.getByRole('button', { name: /Save medication/i }), recorder, { pauseAfter: 800 });
	await page.locator('#med-title').waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {});
	await waitStable(page, 600);
	results.push(await recorder.stopClip());

	// =========================================================================
	// CLIP 06: DIAGNOSTIC TESTS & VACCINATIONS (2 phases)
	// =========================================================================
	const diagSection = page.locator('#section-diagnostics');
	await scrollLocatorIntoView(page, diagSection);
	await page.waitForTimeout(350);

	await recorder.startClip(
		{
			id: 'diagnostics-vaccinations',
			number: '06',
			title: 'Diagnostic Tests & Vaccinations',
			filename: 'doctor-06-diagnostics-vaccinations-mobile.mp4'
		},
		'Ordering Diagnostic Tests'
	);
	await page.waitForTimeout(600);
	await tap(page, diagSection.getByRole('button', { name: /Order diagnostic/i }), recorder, { pauseAfter: 450 });
	await typeInto(page, page.locator('#test-title'), 'Stress test', recorder, { delay: 45, pauseAfter: 400 });
	await tap(page, diagSection.locator('.picker-trigger'), recorder, { pauseAfter: 450 });
	await tap(page, page.getByRole('option', { name: /^High$/i }), recorder, { pauseAfter: 400 });
	await tap(page, diagSection.getByRole('button', { name: /Save diagnostic/i }), recorder, { pauseAfter: 800 });
	await page.locator('#test-title').waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {});
	await waitStable(page, 450);

	// Phase 2: Scheduling Patient Vaccinations
	await recorder.setCaption('Scheduling Patient Vaccinations');
	const vaxSection = page.locator('#section-vaccines');
	await scrollLocatorIntoView(page, vaxSection);
	await page.waitForTimeout(450);
	await tap(page, vaxSection.getByRole('button', { name: /Order a dose for later/i }), recorder, {
		pauseAfter: 450
	});
	await typeInto(page, page.locator('#vax-order-name'), 'Covid vaccine', recorder, { delay: 45, pauseAfter: 350 });
	await typeInto(page, page.locator('#vax-order-note'), 'Schedule within 2 weeks', recorder, {
		delay: 32,
		pauseAfter: 400
	});
	await tap(page, vaxSection.getByRole('button', { name: /Put on the patient to-do list/i }), recorder, {
		pauseAfter: 900
	});
	await page.locator('#vax-order-name').waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {});
	await waitStable(page, 600);
	results.push(await recorder.stopClip());

	// =========================================================================
	// CLIP 07: BILLING, MEDICAL CERTIFICATES & SIGN-OFF (3 phases)
	// =========================================================================
	const billSection = page.locator('#section-billing');
	await scrollLocatorIntoView(page, billSection);
	await page.waitForTimeout(350);

	await recorder.startClip(
		{
			id: 'billing-certificates-signoff',
			number: '07',
			title: 'Billing, Medical Certificates & Sign-Off',
			filename: 'doctor-07-billing-certificates-signoff-mobile.mp4'
		},
		'Itemized Consultation Billing'
	);
	await page.waitForTimeout(600);
	await tap(page, billSection.locator('label:has-text("List each charge")'), recorder, { pauseAfter: 450 });
	await typeInto(page, page.locator('#bill-desc-0'), 'Consultation fee', recorder, { delay: 38, pauseAfter: 250 });
	await typeInto(page, page.locator('#bill-amt-0'), '1200', recorder, { delay: 45, pauseAfter: 350 });
	await tap(page, billSection.getByRole('button', { name: /Add a charge/i }), recorder, { pauseAfter: 400 });
	await typeInto(page, page.locator('#bill-desc-1'), 'Blood pressure check', recorder, {
		delay: 36,
		pauseAfter: 250
	});
	await typeInto(page, page.locator('#bill-amt-1'), '300', recorder, { delay: 45, pauseAfter: 650 });

	// Phase 2: Issuing a Medical Certificate
	await recorder.setCaption('Issuing a Medical Certificate');
	const issueCertBtn = billSection.getByRole('button', { name: /Issue certificate/i });
	await tap(page, issueCertBtn, recorder, { pauseAfter: 450 });
	await typeInto(page, page.locator('#cert-reason'), 'Bed rest needed for 7 days', recorder, {
		delay: 36,
		pauseAfter: 400
	});
	// Pick Rest ends date via DatePicker trigger or calendar
	const restEndsTrigger = page.locator('#cert-until').first();
	await tap(page, restEndsTrigger, recorder, { pauseAfter: 500 });
	const availableDays = page.locator('[role="gridcell"] button:not([disabled]), [data-calendar-day]:not([data-disabled])');
	const dayCount = await availableDays.count();
	if (dayCount > 0) {
		await tap(page, availableDays.nth(Math.min(dayCount - 1, 24)), recorder, { pauseAfter: 550 });
	}
	await tap(page, billSection.getByRole('button', { name: /Save certificate/i }), recorder, { pauseAfter: 800 });
	await page.locator('#cert-reason').waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {});
	await waitStable(page, 500);

	// Phase 3: Authorizing Orders and Sign-Off
	await recorder.setCaption('Authorizing Orders and Sign-Off');
	const finalizeSection = page.locator('#section-finalize');
	await scrollLocatorIntoView(page, finalizeSection);
	await page.waitForTimeout(500);
	await typeInto(page, page.locator('#consult-title'), 'Follow-up & respiratory check', recorder, {
		delay: 36,
		pauseAfter: 550
	});
	await tap(
		page,
		finalizeSection.getByRole('button', { name: /Authorize orders and finalize consultation/i }),
		recorder,
		{ pauseAfter: 900, waitNav: true }
	);
	await page.waitForURL((u) => !u.pathname.includes('/consult/orders'), { timeout: 15000 }).catch(() => {});
	await waitStable(page, 500);
	results.push(await recorder.stopClip());

	// =========================================================================
	// CLIP 08: REVIEWING THE SAVED CONSULTATION (1 phase)
	// =========================================================================
	await page.goto(`${BASE_URL}/doctor/patients/PID-TESTPATIENT`, { waitUntil: 'networkidle' });
	await waitStable(page, 500);
	await page.evaluate(() => window.scrollTo(0, 0));
	await page.waitForTimeout(300);

	await recorder.startClip(
		{
			id: 'saved-consultation',
			number: '08',
			title: 'Reviewing the Saved Consultation',
			filename: 'doctor-08-saved-consultation-mobile.mp4'
		},
		'Reviewing the Saved Consultation'
	);
	await page.waitForTimeout(700);
	const consultsBtn = page.getByRole('button', { name: /Consults/i }).first();
	if (await consultsBtn.isVisible().catch(() => false)) {
		await tap(page, consultsBtn, recorder, { pauseAfter: 700 });
	}
	const openConsultBtn = page.getByRole('link', { name: /Open consultation/i }).first();
	await tap(page, openConsultBtn, recorder, { pauseAfter: 900, waitNav: true });
	await smoothScroll(page, 450, 16, 38);
	await page.waitForTimeout(900);
	await smoothScroll(page, 480, 16, 38);
	await page.waitForTimeout(1000);
	await smoothScroll(page, 420, 14, 38);
	await page.waitForTimeout(1000);
	results.push(await recorder.stopClip());

	// =========================================================================
	// CLIP 09: CLINIC & AT-HOME VISITATION HOURS (2 phases)
	// =========================================================================
	await page.goto(`${BASE_URL}/doctor/profile`, { waitUntil: 'networkidle' });
	await waitStable(page, 600);
	const clinicHoursToggle = page.getByRole('button', { name: /Clinic consultation hours/i }).first();
	await scrollLocatorIntoView(page, clinicHoursToggle);
	await page.waitForTimeout(350);

	await recorder.startClip(
		{
			id: 'clinic-visitation-hours',
			number: '09',
			title: 'Clinic & At-Home Visitation Hours',
			filename: 'doctor-09-clinic-visitation-hours-mobile.mp4'
		},
		'Clinic Consultation Hours'
	);
	await page.waitForTimeout(700);
	await tap(page, clinicHoursToggle, recorder, { pauseAfter: 700 });
	await smoothScroll(page, 340, 14, 36);
	await page.waitForTimeout(700);

	// Open clinic Day picker to show weekday selection
	const clinicDayBtn = page.locator('#clinic-day').first();
	if (await clinicDayBtn.isVisible().catch(() => false)) {
		await tap(page, clinicDayBtn, recorder, { pauseAfter: 650 });
		const wedOption = page.getByRole('option', { name: /^Wednesday$/i }).first();
		if (await wedOption.isVisible().catch(() => false)) {
			await tap(page, wedOption, recorder, { pauseAfter: 700 });
		}
	}

	// Phase 2: At-Home Visitation Schedule
	await recorder.setCaption('At-Home Visitation Schedule');
	const homeHoursToggle = page.getByRole('button', { name: /At-home visitation/i }).first();
	await tap(page, homeHoursToggle, recorder, { pauseAfter: 700 });
	await smoothScroll(page, 320, 14, 36);
	await page.waitForTimeout(500);

	const homeDayBtn = page.locator('#home-day').first();
	if (await homeDayBtn.isVisible().catch(() => false)) {
		await tap(page, homeDayBtn, recorder, { pauseAfter: 550 });
		const satOption = page.getByRole('option', { name: /^Saturday$/i }).first();
		if (await satOption.isVisible().catch(() => false)) {
			await tap(page, satOption, recorder, { pauseAfter: 500 });
		}
	}

	const homeStart0 = page.locator('#home-start-0');
	const homeEnd0 = page.locator('#home-end-0');
	await scrollLocatorIntoView(page, homeStart0);
	await homeStart0.fill('09:00');
	await page.waitForTimeout(400);
	await homeEnd0.fill('12:00');
	await page.waitForTimeout(450);

	const homeForm = page.locator('form[action="?/add"]').filter({ has: page.locator('input[name="kind"][value="home"]') });
	const addRangeBtn = homeForm.getByRole('button', { name: /Add another range/i });
	if (await addRangeBtn.isVisible().catch(() => false)) {
		await tap(page, addRangeBtn, recorder, { pauseAfter: 450 });
		const homeStart1 = page.locator('#home-start-1');
		const homeEnd1 = page.locator('#home-end-1');
		if (await homeStart1.isVisible().catch(() => false)) {
			await homeStart1.fill('15:00');
			await page.waitForTimeout(350);
			await homeEnd1.fill('17:30');
			await page.waitForTimeout(450);
		}
	}
	await tap(page, homeForm.getByRole('button', { name: /Save visitation hours/i }), recorder, {
		pauseAfter: 1000,
		waitNav: true
	});
	await page.waitForTimeout(900);
	results.push(await recorder.stopClip());

	// Save manifest for CDN upload & demo-features wiring
	const manifest = {
		source: 'recorded-live-mobile-390x736@2x',
		portal: 'doctor',
		viewport: 'mobile',
		resolution: `${VIEWPORT.width * 2}x${VIEWPORT.height * 2}`,
		cdnEnvVar: 'DEMO_VIDEO_CDN_URL',
		clips: results
	};
	await writeFile(join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
	console.log(`\nSaved mobile manifest with ${results.length} clips to ${join(OUT_DIR, 'manifest.json')}`);

	await browser.close();
}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});
