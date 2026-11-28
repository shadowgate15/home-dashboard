# sv

Everything you need to build a Svelte project, powered by [`sv`](https://github.com/sveltejs/cli).

## Creating a project

If you're seeing this, you've probably already done this step. Congrats!

```sh
# create a new project
npx sv create my-app
```

To recreate this project with the same configuration:

```sh
# recreate this project
pnpm dlx sv@1.7.1 create --template minimal --types ts --add prettier eslint vitest="usages:unit,component" playwright="demo:no" tailwindcss="plugins:typography,forms" devtools="plugins:rolldown,vite,vitest" drizzle="database:sqlite+sqlite:better-sqlite3" ai-tools="ide:claude-code+delivery:plugin+optInSkills:none" --install pnpm home-dashboard
```

## Adding features

Add features to your project with `sv add`:

```sh
npx sv add
```

For example, to add Tailwind CSS:

```sh
npx sv add tailwindcss
```

## Developing

Once you've created a project and installed dependencies with `npm install` (or `pnpm install` or `yarn`), start a development server:

```sh
npm run dev

# or start the server and open the app in a new browser tab
npm run dev -- --open
```

## Building

To create a production version of your app:

```sh
npm run build
```

You can preview the production build with `npm run preview`.

> To deploy your app, you may need to install an [adapter](https://svelte.dev/docs/kit/adapters) for your target environment.

## Git hooks

Running `pnpm install` sets up a [husky](https://typicode.github.io/husky/) pre-commit hook. The hook runs [lint-staged](https://github.com/lint-staged/lint-staged), which runs `eslint --fix` and `prettier --write` on staged files. To skip it, use `git commit --no-verify`.
