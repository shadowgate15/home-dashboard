import { defineConfig } from 'lint-staged/config';

// Glob groups run concurrently, so each file must match exactly one group;
// within a group, ESLint fixes first and Prettier formats last.
export default defineConfig({
	'*.{js,ts,svelte}': ['eslint --fix --no-warn-ignored', 'prettier --write'],
	'!(*.{js,ts,svelte})': 'prettier --write --ignore-unknown'
});
