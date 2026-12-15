import { AsyncLocalStorage } from 'node:async_hooks';

export type ChartViewer =
	| { role: 'patient' }
	| { role: 'doctor'; doctorId: number };

const viewerStore = new AsyncLocalStorage<ChartViewer | null>();

export function runWithChartViewer<T>(viewer: ChartViewer | null, fn: () => T): T {
	return viewerStore.run(viewer, fn);
}

export function currentChartViewer(): ChartViewer | null {
	return viewerStore.getStore() ?? null;
}
