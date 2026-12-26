<script lang="ts">
	import { onDestroy } from 'svelte';
	import { portal } from './portal';
	import { createAddMutation, newRequestId } from './query';
	import { ADD_TITLE_MAX } from './types';

	// The sheet is mounted per draft, so closing it discards the draft.
	let { onclose }: { onclose: () => void } = $props();

	const add = createAddMutation();
	// One per draft, so a repeated attempt at the same draft is applied at most once.
	const requestId = newRequestId();

	let title = $state('');
	let saving = $state(false);
	let failed = $state(false);
	const blank = $derived(!title.trim());
	// Cancel stays tappable while adding. A reply that lands after it must not close a later draft.
	let closed = false;
	onDestroy(() => (closed = true));

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		if (blank || saving) return;
		saving = true;
		failed = false;
		try {
			await add.mutateAsync({ requestId, content: title.trim(), priority: 1, sectionId: null });
			if (!closed) onclose();
		} catch {
			failed = true;
		} finally {
			saving = false;
		}
	}

	// A microtask, because the portal moves the sheet into <body> after this runs, and moving a
	// focused node blurs it. The open tap flushes synchronously, so this is still inside the
	// tap's gesture, which iOS Safari needs before it raises the on-screen keyboard.
	const autofocus = (el: HTMLInputElement) => queueMicrotask(() => el.focus());
</script>

<div {@attach portal} class="sheet fixed inset-0 z-40">
	<!-- A tap on the dimmed Dashboard does nothing, so a stray touch never loses the draft. -->
	<div data-add-backdrop class="absolute inset-0 bg-black/60" aria-hidden="true"></div>
	<form
		aria-label="Add Task"
		class="absolute top-4 left-1/2 max-h-[420px] w-[calc(100vw-32px)] -translate-x-1/2 overflow-hidden rounded-2xl text-text shadow-2xl ring-1 ring-white/10"
		onsubmit={submit}
	>
		<fieldset disabled={saving} class="flex flex-col gap-3 px-6 pt-5">
			<input
				{@attach autofocus}
				type="text"
				bind:value={title}
				placeholder="What needs doing?"
				enterkeyhint="go"
				maxlength={ADD_TITLE_MAX}
				autocapitalize="sentences"
				autocomplete="off"
				aria-label="Task name"
				class="min-h-20 w-full rounded-none border-0 border-b-2 border-muted/40 bg-transparent px-1 text-4xl font-semibold text-text placeholder:text-muted/70 focus:border-accent focus:ring-0 disabled:opacity-60"
			/>
		</fieldset>
		<div class="flex items-center justify-end gap-3 px-6 pt-3 pb-4">
			<div class="min-w-0 flex-1">
				{#if failed}
					<p
						role="alert"
						class="rounded-xl border-2 border-danger/60 bg-danger/15 px-3 py-2 text-base font-semibold"
					>
						Couldn't add the Task
					</p>
				{/if}
			</div>
			<button
				type="button"
				class="min-h-12 min-w-28 rounded-xl px-5 text-lg font-semibold text-muted active:bg-muted/20"
				onclick={onclose}
			>
				Cancel
			</button>
			<button
				type="submit"
				disabled={blank || saving}
				class="min-h-12 min-w-40 rounded-xl bg-accent px-6 text-lg font-bold text-canvas disabled:bg-muted/30 disabled:text-muted"
			>
				{saving ? 'Adding…' : 'Add'}
			</button>
		</div>
	</form>
</div>

<style>
	/* The native pickers the sheet will hold follow this. */
	.sheet {
		color-scheme: dark;
	}
	/* Seasonal surfaces are translucent; the sheet must read as solid over the dim. */
	.sheet form {
		background-color: var(--color-canvas);
		background-image: linear-gradient(var(--color-surface), var(--color-surface));
	}
</style>
