import { defineConfig } from '@playwright/test';

export default defineConfig({
	webServer: {
		command: 'pnpm build && pnpm preview',
		port: 4173,
		// The server refuses to start without these. Every test stubs /api/weather, so the coordinates are arbitrary.
		env: {
			DATABASE_URL: process.env.DATABASE_URL ?? 'local.db',
			WEATHER_LATITUDE: process.env.WEATHER_LATITUDE ?? '41.8781',
			WEATHER_LONGITUDE: process.env.WEATHER_LONGITUDE ?? '-87.6298'
		}
	},
	testMatch: '**/*.e2e.{ts,js}'
});
