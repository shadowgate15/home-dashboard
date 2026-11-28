import { describe, expect, it } from 'vitest';
import { checkNodeVersion } from './check-node-version.ts';

describe('checkNodeVersion', () => {
	const dockerfile = 'FROM node:26-slim AS build\nRUN x\nFROM node:26-slim\n';

	it('passes when versions match', () => {
		expect(() => checkNodeVersion('26\n', dockerfile)).not.toThrow();
	});

	it('tolerates whitespace and a full version in .nvmrc', () => {
		expect(() => checkNodeVersion('  v26.1.0 \n\n', dockerfile)).not.toThrow();
	});

	it('throws naming both versions on mismatch', () => {
		expect(() => checkNodeVersion('24\n', dockerfile)).toThrow(/24.*26|26.*24/);
	});

	it('fails when any stage differs', () => {
		const multi = 'FROM node:26-slim AS build\nFROM node:24-slim\n';
		expect(() => checkNodeVersion('26', multi)).toThrow(/24/);
	});

	it('throws when the Dockerfile has no node slim FROM line', () => {
		expect(() => checkNodeVersion('26', 'FROM alpine:3\nRUN x\n')).toThrow(/FROM node/);
	});
});
