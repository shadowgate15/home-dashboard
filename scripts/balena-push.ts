import { readFile } from 'node:fs/promises';
import { execa, ExecaError } from 'execa';

export function parseArgs(argv: readonly string[]): { fleet?: string; skipChecks: boolean } {
	const result: { fleet?: string; skipChecks: boolean } = { skipChecks: false };
	for (const arg of argv) {
		if (arg === '--skip-checks') {
			result.skipChecks = true;
			continue;
		}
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

export function checkNodeVersion(nvmrcContents: string, dockerfileContents: string): void {
	const nvmrcMajor = nvmrcContents.trim().replace(/^v/, '').split('.')[0];
	const matches = [...dockerfileContents.matchAll(/^FROM\s+node:(\d+)[^\s]*-slim\b/gm)];
	if (matches.length === 0) {
		throw new Error(
			'No "FROM node:<version>-slim" line found in the Dockerfile to check against .nvmrc'
		);
	}
	for (const match of matches) {
		if (match[1] !== nvmrcMajor) {
			throw new Error(
				`Node version drift: .nvmrc has ${nvmrcMajor} but the Dockerfile has node:${match[1]}-slim`
			);
		}
	}
}

export function shouldWarnBranch(branch: string): boolean {
	return branch !== 'main';
}

async function step(name: string, run: () => Promise<unknown>): Promise<void> {
	try {
		await run();
	} catch (error) {
		if (error instanceof ExecaError) {
			console.error(`Step failed: ${name} (${error.escapedCommand})`);
			process.exit(error.exitCode ?? 1);
		}
		console.error(
			`Step failed: ${name}: ${error instanceof Error ? error.message : String(error)}`
		);
		process.exit(1);
	}
}

export async function main(): Promise<void> {
	const { fleet: fleetArg, skipChecks } = parseArgs(process.argv.slice(2));
	const fleet = resolveFleet(fleetArg, process.env);

	await step('balena login check (is the balena CLI installed and are you logged in?)', () =>
		execa('balena', ['whoami'])
	);
	await step('clean working tree', async () => {
		const { stdout } = await execa('git', ['status', '--porcelain']);
		if (stdout.trim() !== '') throw new Error('Working tree is dirty. Commit or stash changes.');
	});

	let sha = '';
	let branch = '';
	await step('read git commit', async () => {
		sha = (await execa('git', ['rev-parse', '--short', 'HEAD'])).stdout;
	});
	await step('read git branch', async () => {
		branch = (await execa('git', ['rev-parse', '--abbrev-ref', 'HEAD'])).stdout;
	});
	if (shouldWarnBranch(branch)) {
		console.warn(`Warning: pushing from branch "${branch}", not main.`);
	}

	await step('node version check', async () => {
		const [nvmrc, dockerfile] = await Promise.all([
			readFile('.nvmrc', 'utf8'),
			readFile('Dockerfile', 'utf8')
		]);
		checkNodeVersion(nvmrc, dockerfile);
	});

	if (!skipChecks) {
		for (const args of [['lint'], ['check'], ['test:unit', '--run']]) {
			await step(`pnpm ${args.join(' ')}`, () => execa('pnpm', args, { stdio: 'inherit' }));
		}
	}

	await step('balena push', () =>
		execa('balena', ['push', fleet, ...releaseTagArgs(sha, branch)], { stdio: 'inherit' })
	);
}

if (import.meta.main) {
	main().catch((error: unknown) => {
		console.error(error instanceof Error ? error.message : error);
		process.exit(1);
	});
}
