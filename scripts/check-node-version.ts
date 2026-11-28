import { readFile } from 'node:fs/promises';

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
	const [nvmrc, dockerfile] = await Promise.all([
		readFile('.nvmrc', 'utf8'),
		readFile('Dockerfile', 'utf8')
	]);
	try {
		checkNodeVersion(nvmrc, dockerfile);
	} catch (error) {
		console.error(error instanceof Error ? error.message : error);
		process.exit(1);
	}
}
