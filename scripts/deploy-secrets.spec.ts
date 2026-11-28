import { describe, expect, it } from 'vitest';
import { secretManifests } from './deploy-secrets.ts';

const envFile = [
	'# production values',
	'TODOIST_TOKEN=abc123',
	'ICS_URL="https://example.com/cal.ics?key=x=y"',
	'GHCR_USER=octo',
	'GHCR_TOKEN=ghp_secret',
	'KUBE_CONTEXT=home'
].join('\n');

describe('secretManifests', () => {
	it('puts app vars in dashboard-env and leaves deploy-time vars out', () => {
		const [appSecret] = secretManifests(envFile);
		expect(appSecret).toEqual({
			apiVersion: 'v1',
			kind: 'Secret',
			metadata: { name: 'dashboard-env', namespace: 'home-dashboard' },
			type: 'Opaque',
			stringData: {
				TODOIST_TOKEN: 'abc123',
				ICS_URL: 'https://example.com/cal.ics?key=x=y'
			}
		});
	});

	it('builds the ghcr-pull registry secret from GHCR_USER and GHCR_TOKEN', () => {
		const [, pullSecret] = secretManifests(envFile);
		expect(pullSecret).toEqual({
			apiVersion: 'v1',
			kind: 'Secret',
			metadata: { name: 'ghcr-pull', namespace: 'home-dashboard' },
			type: 'kubernetes.io/dockerconfigjson',
			stringData: {
				'.dockerconfigjson':
					'{"auths":{"ghcr.io":{"username":"octo","password":"ghp_secret","auth":"b2N0bzpnaHBfc2VjcmV0"}}}'
			}
		});
	});

	it('names every missing GHCR credential', () => {
		expect(() => secretManifests('TODOIST_TOKEN=abc123\nGHCR_TOKEN=')).toThrow(
			/GHCR_USER, GHCR_TOKEN/
		);
	});
});
