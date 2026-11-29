import { SEASONAL_THEME } from '$app/env/private';
import type { LayoutServerLoad } from './$types';

// Only the override goes to the client, which resolves the theme from the Kiosk's local date.
export const load: LayoutServerLoad = () => ({ seasonalTheme: SEASONAL_THEME });
