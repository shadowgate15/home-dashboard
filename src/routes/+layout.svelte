<script lang="ts">
	import fontUrl from '@fontsource-variable/ibm-plex-sans/files/ibm-plex-sans-latin-wght-normal.woff2?url';
	import './layout.css';
	import favicon from '#lib/assets/favicon.svg';
	import { onMount } from 'svelte';
	import { QueryClient, QueryClientProvider } from '@tanstack/svelte-query';
	import { resolveSeasonalTheme } from '#lib/seasons/seasons.ts';
	import { BACKGROUNDS } from '#lib/seasons/backgrounds.ts';
	import { EFFECTS } from '#lib/seasons/effects.ts';
	import { startNightlyReload } from '#lib/nightly-reload.ts';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();

	// The Kiosk's local date decides the theme, so it is resolved on the client after mount.
	// The Nightly reload picks up a date change.
	const BASE_CANVAS = '#0c0c0c';
	let theme = $state<ReturnType<typeof resolveSeasonalTheme>>();
	onMount(() => {
		theme = resolveSeasonalTheme(new Date(), data.seasonalTheme);
	});
	const Effect = $derived(theme?.effect ? EFFECTS[theme.effect.type] : undefined);
	const Background = $derived(theme?.background ? BACKGROUNDS[theme.background] : undefined);
	$effect(() => {
		const root = document.documentElement;
		if (theme) root.dataset.season = theme.name;
		else delete root.dataset.season;
	});

	// The Nightly reload: once a night, after /healthz answers. Its timer is sanctioned in CLAUDE.md.
	$effect(() => startNightlyReload());

	// One client for the whole app. Nothing is hydrated from SSR: the server renders only the shell.
	const queryClient = new QueryClient({
		defaultOptions: { queries: { refetchOnReconnect: true } }
	});
</script>

<svelte:head>
	<link rel="preload" as="font" type="font/woff2" href={fontUrl} crossorigin="anonymous" />
	<meta name="apple-mobile-web-app-capable" content="yes" />
	<meta name="apple-mobile-web-app-status-bar-style" content="black" />
	<!-- A meta tag can't read a CSS variable, so this repeats the base --color-canvas from layout.css. -->
	<meta name="theme-color" content={theme?.palette['--color-canvas'] ?? BASE_CANVAS} />
	<link rel="icon" href={favicon} />
</svelte:head>

{#if Background}
	<Background />
{/if}
{#if Effect && theme?.effect}
	<Effect count={theme.effect.count} size={theme.effect.size} speed={theme.effect.speed} />
{/if}

<QueryClientProvider client={queryClient}>
	{@render children()}
</QueryClientProvider>
