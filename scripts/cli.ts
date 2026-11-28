// Shared plumbing for the scripts run through `pnpm <script>`.

export function requireKubeContext(env: Record<string, string | undefined>): string {
	const context = env.KUBE_CONTEXT;
	if (!context) throw new Error('Set KUBE_CONTEXT to the kube context of the Host cluster.');
	return context;
}

// Runs a script's entry point and turns any error into a message and exit code 1.
export function runCli(main: () => unknown): void {
	Promise.resolve()
		.then(main)
		.catch((error: unknown) => {
			console.error(error instanceof Error ? error.message : error);
			process.exit(1);
		});
}
