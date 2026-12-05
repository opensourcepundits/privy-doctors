export type OfflineRole = 'patient' | 'doctor';

export type OfflineSummary =
	| {
			role: 'patient';
			visits: number;
			prescriptions: number;
			labs: number;
			imaging: number;
			tasks: number;
	  }
	| {
			role: 'doctor';
			todayCount: number;
			upcomingCount: number;
			referralCount: number;
			patientChartsCount: number;
	  };

export type OfflineManifest = {
	authenticated: true;
	userId: number;
	role: OfflineRole;
	home: '/patient' | '/doctor';
	label: string;
	scopeLabel: string;
	routes: string[];
	files: string[];
	summary: OfflineSummary;
	generatedAt: string;
};

export type OfflineMeta = {
	userId: number;
	role: OfflineRole;
	home: '/patient' | '/doctor';
	label: string;
	scopeLabel: string;
	summary: OfflineSummary;
	syncedAt: string;
	routeCount: number;
	fileCount: number;
	routeTimes?: Record<string, number>;
};
