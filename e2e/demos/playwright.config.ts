import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const camera = path.join(here, 'output', 'record-qr.y4m');

export default defineConfig({
	testDir: here,
	testMatch: '**/*.spec.ts',
	outputDir: path.join(here, 'output', 'test-results'),
	fullyParallel: false,
	workers: 1,
	retries: 0,
	timeout: 240_000,
	expect: { timeout: 20_000 },
	globalSetup: path.join(here, 'global-setup.ts'),
	reporter: [['list']],
	use: {
		...devices['Desktop Chrome'],
		baseURL: process.env.DEMO_BASE_URL ?? 'http://127.0.0.1:5173',
		viewport: { width: 1280, height: 800 },
		video: 'off',
		trace: 'off',
		actionTimeout: 20_000,
		navigationTimeout: 30_000,
		launchOptions: {
			slowMo: 160,
			args: [
				'--use-fake-ui-for-media-stream',
				'--use-fake-device-for-media-stream',
				`--use-file-for-fake-video-capture=${camera}`
			]
		}
	}
});
