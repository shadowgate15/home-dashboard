<script lang="ts">
	import fontUrl from '@fontsource-variable/ibm-plex-sans/files/ibm-plex-sans-latin-wght-normal.woff2?url';
	import './layout.css';
	import favicon from '#lib/assets/favicon.svg';
	import { QueryClient, QueryClientProvider } from '@tanstack/svelte-query';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	// One client for the whole app. Nothing is hydrated from SSR: the server renders only the shell.
	const queryClient = new QueryClient({
		defaultOptions: { queries: { refetchOnReconnect: true } }
	});
</script>

<svelte:head>
	<link rel="preload" as="font" type="font/woff2" href={fontUrl} crossorigin="anonymous" />
	<meta name="apple-mobile-web-app-capable" content="yes" />
	<meta name="apple-mobile-web-app-status-bar-style" content="black" />
	<!-- Must match --color-canvas in layout.css: a meta tag can't read a CSS variable. -->
	<meta name="theme-color" content="#0c0c0c" />
	<link rel="icon" href={favicon} />
</svelte:head>

<QueryClientProvider client={queryClient}>
	{@render children()}
</QueryClientProvider>
