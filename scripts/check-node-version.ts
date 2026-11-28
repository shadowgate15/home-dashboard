import { readFile } from 'node:fs/promises';
import { runCli } from './cli.ts';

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

if (import.meta.main) {
	runCli(async () => {
		const [nvmrc, dockerfile] = await Promise.all([
			readFile('.nvmrc', 'utf8'),
			readFile('Dockerfile', 'utf8')
		]);
		checkNodeVersion(nvmrc, dockerfile);
	});
}
