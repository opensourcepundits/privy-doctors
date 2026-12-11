import { requireSoloChart } from '#lib/server/guard';

export async function load({ params, locals }) {
	const chart = await requireSoloChart(locals, params.pid);
	return chart;
}
