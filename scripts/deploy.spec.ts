import { describe, expect, it } from 'vitest';
import { deploy, type Run } from './deploy.ts';

type Call = { command: string; input?: string };

// Answers each external command from a script keyed by its command line.
function fakeRun(answers: Record<string, { exitCode?: number; stdout?: string }> = {}) {
	const calls: Call[] = [];
	const run: Run = (cmd, args, options) => {
		const command = [cmd, ...args].join(' ');
		calls.push({ command, input: options?.input });
		const answer = answers[command] ?? {};
		return Promise.resolve({
			exitCode: answer.exitCode ?? 0,
			stdout: answer.stdout ?? '',
			stderr: ''
		});
	};
	return { run, calls };
}

const env = { KUBE_CONTEXT: 'home' };
const sha = '0123456789abcdef0123456789abcdef01234567';
const resolvesHead = { 'git rev-parse --verify HEAD^{commit}': { stdout: `${sha}\n` } };
const ciRuns = `gh run list --workflow ci.yml --commit ${sha} --branch main --event push --json conclusion`;
const ciPassed = { [ciRuns]: { stdout: '[{"conclusion":"success"}]' } };
const imageTags =
	'gh api --paginate /users/shadowgate15/packages/container/home-dashboard/versions --jq .[].metadata.container.tags[]';
const imagePublished = { [imageTags]: { stdout: `latest\n${sha}\n` } };
const rendered = [
	'kind: Deployment',
	'spec:',
	'  template:',
	'    spec:',
	'      containers:',
	'        - image: ghcr.io/shadowgate15/home-dashboard:latest',
	''
].join('\n');
const renders = { 'kubectl kustomize deploy/k8s': { stdout: rendered } };

describe('deploy', () => {
	it('refuses to run without KUBE_CONTEXT', async () => {
		const { run, calls } = fakeRun();
		await expect(deploy([], {}, run)).rejects.toThrow(/KUBE_CONTEXT/);
		expect(calls).toEqual([]);
	});

	it('refuses to deploy HEAD from a dirty working tree', async () => {
		const { run } = fakeRun({ 'git status --porcelain': { stdout: ' M README.md\n' } });
		await expect(deploy([], env, run)).rejects.toThrow(/dirty/i);
	});

	it('refuses a commit that is not on origin/main', async () => {
		const { run, calls } = fakeRun({
			...resolvesHead,
			[`git merge-base --is-ancestor ${sha} origin/main`]: { exitCode: 1 }
		});
		await expect(deploy([], env, run)).rejects.toThrow(/origin\/main/);
		expect(calls.map((c) => c.command)).toContain('git fetch --quiet origin main');
	});

	it('refuses a commit whose CI run on main did not succeed', async () => {
		const { run } = fakeRun({
			...resolvesHead,
			[ciRuns]: { stdout: '[{"conclusion":"failure"},{"conclusion":""}]' }
		});
		await expect(deploy([], env, run)).rejects.toThrow(/CI/);
	});

	it('refuses a commit with no image in GHCR', async () => {
		const { run } = fakeRun({
			...resolvesHead,
			...ciPassed,
			[imageTags]: { stdout: 'feedfacefeedfacefeedfacefeedfacefeedface\n' }
		});
		await expect(deploy([], env, run)).rejects.toThrow(/image/i);
	});

	it('applies the manifests with the image pinned to the commit, then waits for the rollout', async () => {
		const { run, calls } = fakeRun({ ...resolvesHead, ...ciPassed, ...imagePublished, ...renders });
		await deploy([], env, run);
		expect(calls.slice(-2)).toEqual([
			{
				command: 'kubectl --context home apply -f -',
				input: rendered.replace(':latest', `:${sha}`)
			},
			{
				command:
					'kubectl --context home --namespace home-dashboard rollout status deployment/dashboard --timeout=180s',
				input: undefined
			}
		]);
	});

	it('deploys an explicit older commit without checking the working tree', async () => {
		const old = 'feedfacefeedfacefeedfacefeedfacefeedface';
		const { run, calls } = fakeRun({
			[`git rev-parse --verify ${old}^{commit}`]: { stdout: `${old}\n` },
			[ciRuns.replace(sha, old)]: { stdout: '[{"conclusion":"success"}]' },
			[imageTags]: { stdout: `${old}\n` },
			...renders
		});
		await deploy([old], env, run);
		const commands = calls.map((c) => c.command);
		expect(commands).not.toContain('git status --porcelain');
		expect(calls.find((c) => c.command.endsWith('apply -f -'))?.input).toContain(
			`home-dashboard:${old}`
		);
	});
});
