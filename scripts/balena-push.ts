import { execa, ExecaError } from 'execa';

export function parseArgs(argv: readonly string[]): { fleet?: string } {
	const result: { fleet?: string } = {};
	for (const arg of argv) {
		if (arg.startsWith('-')) throw new Error(`Unknown flag: ${arg}`);
		if (result.fleet !== undefined) throw new Error(`Unexpected argument: ${arg}`);
		result.fleet = arg;
	}
	return result;
}

export function resolveFleet(
	arg: string | undefined,
	env: Record<string, string | undefined>
): string {
	const fleet = arg || env.BALENA_FLEET;
	if (!fleet) {
		throw new Error('Usage: pnpm balena:push [fleet] (or set BALENA_FLEET)');
	}
	return fleet;
}

export function releaseTagArgs(sha: string, branch: string): string[] {
	return ['--release-tag', 'commit', sha, 'branch', branch];
}

export async function main(): Promise<void> {
	const { fleet: fleetArg } = parseArgs(process.argv.slice(2));
	const fleet = resolveFleet(fleetArg, process.env);

	const { stdout: sha } = await execa('git', ['rev-parse', '--short', 'HEAD']);
	const { stdout: branch } = await execa('git', ['rev-parse', '--abbrev-ref', 'HEAD']);

	await execa('balena', ['push', fleet, ...releaseTagArgs(sha, branch)], { stdio: 'inherit' });
}

if (import.meta.main) {
	main().catch((error: unknown) => {
		if (error instanceof ExecaError) {
			console.error(`Command failed: ${error.escapedCommand}`);
			process.exit(error.exitCode ?? 1);
		}
		console.error(error instanceof Error ? error.message : error);
		process.exit(1);
	});
}
