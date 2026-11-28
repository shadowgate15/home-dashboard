import { readFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { execa } from 'execa';

const NAMESPACE = 'home-dashboard';
export const ENV_FILE = '.env.production';
const DEPLOY_VARS = new Set(['GHCR_USER', 'GHCR_TOKEN', 'KUBE_CONTEXT']);

type Secret = {
	apiVersion: 'v1';
	kind: 'Secret';
	metadata: { name: string; namespace: string };
	type: string;
	stringData: Record<string, string>;
};

export function secretManifests(envFileContents: string): Secret[] {
	const env = parseEnv(envFileContents) as Record<string, string>;
	const missing = ['GHCR_USER', 'GHCR_TOKEN'].filter((key) => !env[key]);
	if (missing.length > 0) {
		throw new Error(`Missing in ${ENV_FILE}: ${missing.join(', ')}`);
	}
	const appVars = Object.fromEntries(Object.entries(env).filter(([key]) => !DEPLOY_VARS.has(key)));
	return [
		{
			apiVersion: 'v1',
			kind: 'Secret',
			metadata: { name: 'dashboard-env', namespace: NAMESPACE },
			type: 'Opaque',
			stringData: appVars
		},
		{
			apiVersion: 'v1',
			kind: 'Secret',
			metadata: { name: 'ghcr-pull', namespace: NAMESPACE },
			type: 'kubernetes.io/dockerconfigjson',
			stringData: { '.dockerconfigjson': dockerConfigJson(env.GHCR_USER, env.GHCR_TOKEN) }
		}
	];
}

function dockerConfigJson(username: string, password: string): string {
	const auth = Buffer.from(`${username}:${password}`).toString('base64');
	return JSON.stringify({ auths: { 'ghcr.io': { username, password, auth } } });
}

export async function main(): Promise<void> {
	const context = process.env.KUBE_CONTEXT;
	if (!context) throw new Error('Set KUBE_CONTEXT to the kube context of the Host cluster.');
	const manifests = secretManifests(await readFile(ENV_FILE, 'utf8'));
	const namespace = { apiVersion: 'v1', kind: 'Namespace', metadata: { name: NAMESPACE } };
	const list = { apiVersion: 'v1', kind: 'List', items: [namespace, ...manifests] };
	await execa('kubectl', ['--context', context, 'apply', '-f', '-'], {
		input: JSON.stringify(list),
		stdout: 'inherit',
		stderr: 'inherit'
	});
}

if (import.meta.main) {
	main().catch((error: unknown) => {
		console.error(error instanceof Error ? error.message : error);
		process.exit(1);
	});
}
