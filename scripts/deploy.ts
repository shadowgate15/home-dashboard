import { execa } from 'execa';

export const IMAGE = 'ghcr.io/shadowgate15/home-dashboard';
const PACKAGE_VERSIONS = '/user/packages/container/home-dashboard/versions';

export type RunResult = { exitCode: number; stdout: string; stderr: string };
export type Run = (cmd: string, args: string[], options?: { input?: string }) => Promise<RunResult>;

export async function deploy(
	argv: readonly string[],
	env: Record<string, string | undefined>,
	run: Run
): Promise<void> {
	const context = env.KUBE_CONTEXT;
	if (!context) throw new Error('Set KUBE_CONTEXT to the kube context of the Host cluster.');
	if (argv.length > 1) throw new Error('Usage: pnpm k8s:deploy [sha]');
	const [ref] = argv;
	if (ref === undefined) {
		const status = await run('git', ['status', '--porcelain']);
		if (status.stdout.trim() !== '') {
			throw new Error('Working tree is dirty. Commit or stash changes before deploying HEAD.');
		}
	}

	const sha = (
		await must(
			run('git', ['rev-parse', '--verify', `${ref ?? 'HEAD'}^{commit}`]),
			`resolve ${ref ?? 'HEAD'}`
		)
	).stdout.trim();

	await must(run('git', ['fetch', '--quiet', 'origin', 'main']), 'git fetch origin main');
	const onMain = await run('git', ['merge-base', '--is-ancestor', sha, 'origin/main']);
	if (onMain.exitCode !== 0) {
		throw new Error(`${sha} is not on origin/main. Only commits on main have images.`);
	}

	const ciArgs = ['run', 'list', '--workflow', 'ci.yml', '--commit', sha, '--branch', 'main'];
	const runs = await must(
		run('gh', [...ciArgs, '--event', 'push', '--json', 'conclusion']),
		'list CI runs'
	);
	const conclusions = (JSON.parse(runs.stdout || '[]') as { conclusion: string }[]).map(
		(r) => r.conclusion
	);
	if (!conclusions.includes('success')) {
		throw new Error(
			`CI has not succeeded for ${sha} on main yet (runs: ${conclusions.join(', ') || 'none'}).`
		);
	}

	const tags = await must(
		run('gh', ['api', '--paginate', PACKAGE_VERSIONS, '--jq', '.[].metadata.container.tags[]']),
		'list GHCR image tags (does your gh token have read:packages?)'
	);
	if (!tags.stdout.split('\n').includes(sha)) {
		throw new Error(`No image ${IMAGE}:${sha} in GHCR.`);
	}

	const manifests = await must(run('kubectl', ['kustomize', 'deploy/k8s']), 'render deploy/k8s');
	const kubectl = (...args: string[]) => ['--context', context, ...args];
	await must(
		run('kubectl', kubectl('apply', '-f', '-'), { input: pinImage(manifests.stdout, sha) }),
		'apply manifests'
	);
	await must(
		run(
			'kubectl',
			kubectl(
				'--namespace',
				'home-dashboard',
				'rollout',
				'status',
				'deployment/dashboard',
				'--timeout=180s'
			)
		),
		'roll out deployment/dashboard'
	);
}

function pinImage(manifests: string, sha: string): string {
	const image = new RegExp(`(image: ${IMAGE.replaceAll('.', '\\.')}):\\S+`, 'g');
	if (!manifests.match(image)) throw new Error(`deploy/k8s renders no ${IMAGE} image to pin.`);
	return manifests.replace(image, `$1:${sha}`);
}

async function must(pending: Promise<RunResult>, what: string): Promise<RunResult> {
	const result = await pending;
	if (result.exitCode !== 0) {
		throw new Error(`Failed to ${what}: ${result.stderr.trim() || `exit code ${result.exitCode}`}`);
	}
	return result;
}

const execaRun: Run = async (cmd, args, options) => {
	const { exitCode, stdout, stderr } = await execa(cmd, args, {
		input: options?.input,
		reject: false,
		stderr: ['pipe', 'inherit']
	});
	return { exitCode: exitCode ?? 1, stdout: String(stdout), stderr: String(stderr) };
};

if (import.meta.main) {
	deploy(process.argv.slice(2), process.env, execaRun).catch((error: unknown) => {
		console.error(error instanceof Error ? error.message : error);
		process.exit(1);
	});
}
