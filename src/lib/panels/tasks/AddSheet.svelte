<script lang="ts">
	import CalendarDays from '@lucide/svelte/icons/calendar-days';
	import X from '@lucide/svelte/icons/x';
	import { onDestroy } from 'svelte';
	import { DUE_CHIPS, chipDate, shortDate, type DueChip } from './dueChips';
	import { portal } from './portal';
	import { PRIORITY_RING, toApiPriority, type DisplayPriority } from './priority';
	import { AddError, createAddMutation, draftRequestId, type AddErrorReason } from './query';
	import { ADD_TITLE_MAX, type SectionRef } from './types';

	// The sheet is mounted per draft, so closing it discards the draft and resets every choice.
	let {
		onclose,
		sections,
		locale,
		timeZone,
		now
	}: {
		onclose: () => void;
		/** Every Section of the Tasks project, in order. */
		sections: SectionRef[];
		/** All default to the Kiosk's own; tests pass them to pin the dates. */
		locale?: string;
		timeZone?: string;
		now?: Date;
	} = $props();

	const add = createAddMutation();
	// One per draft, so a repeated attempt at the same draft is applied at most once.
	const requestId = draftRequestId();

	let title = $state('');
	// The chip that set `dueDate`, or 'picked' for the native date input.
	let dueChip = $state<DueChip | 'picked'>();
	let dueDate = $state<string>();
	// The native date input's value.
	let pickerValue = $state('');
	let priority = $state<DisplayPriority>(4);
	let sectionId = $state<string | null>(null);

	const pickedLabel = $derived(
		dueChip === 'picked' && dueDate ? shortDate(dueDate, locale) : 'Pick a date'
	);

	function chooseChip(chip: DueChip) {
		pickerValue = '';
		if (dueChip === chip) return clearDue();
		dueChip = chip;
		dueDate = chipDate(chip, now ?? new Date(), timeZone);
	}
	function pick() {
		if (!pickerValue) return clearDue();
		dueChip = 'picked';
		dueDate = pickerValue;
	}
	function clearDue() {
		dueChip = dueDate = undefined;
		pickerValue = '';
	}
	// Desktop browsers open the picker only from its own icon; iOS Safari opens it on any tap.
	const openPicker = (e: MouseEvent) => {
		try {
			(e.currentTarget as HTMLInputElement).showPicker?.();
		} catch {
			// Already open, or not allowed outside a tap: the tap itself still opens it.
		}
	};
	let failed = $state<AddErrorReason>();
	let failedDetail = $state<string>();
	// What each failure says. Setup problems offer only Cancel: retrying can't help.
	const FAILURES: Record<AddErrorReason, { copy: string; retry: boolean }> = {
		'host-unreachable': { copy: "Can't reach the Dashboard server", retry: true },
		'upstream-unreachable': { copy: "Todoist isn't responding", retry: true },
		'upstream-error': { copy: 'Todoist is having trouble', retry: true },
		'rate-limited': { copy: 'Too many requests. Wait a moment.', retry: true },
		'token-rejected': { copy: 'Todoist token rejected', retry: false },
		'project-missing': { copy: 'Tasks project not found', retry: false },
		'section-missing': { copy: 'That section no longer exists', retry: true },
		rejected: { copy: 'Todoist rejected this Task', retry: true },
		unknown: { copy: "Couldn't add the Task", retry: true }
	};
	const failure = $derived(failed && FAILURES[failed]);
	const blank = $derived(!title.trim());
	// Cancel stays tappable while adding. A reply that lands after it must not close a later draft.
	let closed = false;
	onDestroy(() => (closed = true));

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		if (blank || add.isPending || (failure && !failure.retry)) return;
		failed = failedDetail = undefined;
		try {
			await add.mutateAsync({
				requestId,
				content: title.trim(),
				...(dueDate && { dueDate }),
				priority: toApiPriority(priority),
				sectionId
			});
			if (!closed) onclose();
		} catch (err) {
			failed = err instanceof AddError ? err.reason : 'unknown';
			failedDetail = err instanceof AddError ? err.detail : undefined;
			// Its chip is gone once the Sections refetch; Try again files the Task under none.
			if (failed === 'section-missing') sectionId = null;
		}
	}

	// An abandoned sheet closes itself, so the Dashboard doesn't sit dimmed under the keyboard.
	// Any touch or keystroke inside the sheet restarts the countdown; it pauses while adding.
	const IDLE_MS = 2 * 60 * 1000;
	let idle: ReturnType<typeof setTimeout> | undefined;
	function restartIdle() {
		clearTimeout(idle);
		idle = add.isPending ? undefined : setTimeout(onclose, IDLE_MS);
	}
	$effect(() => {
		restartIdle();
		return () => clearTimeout(idle);
	});

	// A microtask, because the portal moves the sheet into <body> after this runs, and moving a
	// focused node blurs it. The open tap flushes synchronously, so this is still inside the
	// tap's gesture, which iOS Safari needs before it raises the on-screen keyboard.
	const autofocus = (el: HTMLInputElement) => queueMicrotask(() => el.focus());

	const fieldLabelClass = 'text-xs font-semibold tracking-wider text-muted uppercase';
	const chipClass = (on: boolean) =>
		`flex min-h-12 min-w-12 shrink-0 items-center justify-center gap-2 rounded-full border-2 px-4 text-lg whitespace-nowrap disabled:opacity-60 ${
			on ? 'border-accent bg-accent/20 font-semibold text-text' : 'border-muted/40 text-text'
		}`;
</script>

<div {@attach portal} class="sheet fixed inset-0 z-40">
	<!-- A tap on the dimmed Dashboard does nothing, so a stray touch never loses the draft. -->
	<div data-add-backdrop class="absolute inset-0 bg-black/60" aria-hidden="true"></div>
	<!-- The form's listeners only watch for activity, to restart the idle countdown. -->
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
	<form
		aria-label="Add Task"
		class="absolute top-4 left-1/2 max-h-[420px] w-[calc(100vw-32px)] -translate-x-1/2 overflow-hidden rounded-2xl text-text shadow-2xl ring-1 ring-white/10"
		onsubmit={submit}
		onpointerdown={restartIdle}
		onkeydown={restartIdle}
		oninput={restartIdle}
	>
		<!-- min-w-0: a fieldset is min-content wide by default, which would stop the Sections scrolling. -->
		<fieldset disabled={add.isPending} class="flex min-w-0 flex-col gap-3 px-6 pt-5">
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
			<div class="flex flex-col gap-1">
				<div class="flex items-baseline gap-2">
					<span class={fieldLabelClass}>Due</span>
					<span data-testid="due-shown" class="text-sm {dueDate ? 'text-text' : 'text-muted'}">
						{dueDate ? shortDate(dueDate, locale) : 'No date'}
					</span>
				</div>
				<div role="radiogroup" aria-label="Due date" class="flex flex-wrap items-center gap-2">
					{#each DUE_CHIPS as c (c.chip)}
						<button
							type="button"
							role="radio"
							aria-checked={dueChip === c.chip}
							class={chipClass(dueChip === c.chip)}
							onclick={() => chooseChip(c.chip)}
						>
							{c.label}
						</button>
					{/each}
					<!-- A chip over a transparent native date input, so a tap opens the native picker. -->
					<div
						role="radio"
						aria-checked={dueChip === 'picked'}
						aria-label={pickedLabel}
						tabindex="-1"
						class="relative {chipClass(dueChip === 'picked')}"
					>
						<CalendarDays class="size-5" aria-hidden="true" />
						<span>{pickedLabel}</span>
						<input
							type="date"
							aria-label="Choose a date"
							bind:value={pickerValue}
							onclick={openPicker}
							onchange={pick}
							class="absolute inset-0 size-full cursor-pointer opacity-0"
						/>
					</div>
					{#if dueDate}
						<button
							type="button"
							aria-label="Clear due date"
							class="flex size-12 items-center justify-center rounded-full text-muted active:bg-muted/20"
							onclick={clearDue}
						>
							<X class="size-6" aria-hidden="true" />
						</button>
					{/if}
				</div>
			</div>
			<div class="flex gap-8">
				<div class="flex flex-col gap-1">
					<span class={fieldLabelClass}>Priority</span>
					<div role="radiogroup" aria-label="Priority" class="flex gap-2">
						{#each [1, 2, 3, 4] as const as n (n)}
							<button
								type="button"
								role="radio"
								aria-checked={priority === n}
								class={chipClass(priority === n)}
								onclick={() => (priority = n)}
							>
								<span data-ring class="size-5 rounded-full border-[3px] {PRIORITY_RING[n]}"></span>
								<span>p{n}</span>
							</button>
						{/each}
					</div>
				</div>
				<div class="flex min-w-0 flex-1 flex-col gap-1">
					<span class={fieldLabelClass}>Section</span>
					<div
						role="radiogroup"
						aria-label="Section"
						class="flex gap-2 overflow-x-auto overscroll-contain"
					>
						{#each [{ id: null, name: 'No Section' }, ...sections] as s (s.id)}
							<button
								type="button"
								role="radio"
								aria-checked={sectionId === s.id}
								class={chipClass(sectionId === s.id)}
								onclick={() => (sectionId = s.id)}
							>
								{s.name}
							</button>
						{/each}
					</div>
				</div>
			</div>
		</fieldset>
		<div class="flex items-center justify-end gap-3 px-6 pt-3 pb-4">
			<div class="min-w-0 flex-1">
				{#if failure}
					<p
						role="alert"
						class="rounded-xl border-2 border-danger/60 bg-danger/15 px-3 py-2 text-base font-semibold wrap-anywhere"
					>
						{failure.copy}{failed === 'rejected' && failedDetail ? `: ${failedDetail}` : ''}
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
			{#if !failure || failure.retry}
				<!-- Try again resends the same requestId, so it can't add the Task twice. -->
				<button
					type="submit"
					disabled={blank || add.isPending}
					class="min-h-12 min-w-40 rounded-xl bg-accent px-6 text-lg font-bold text-canvas disabled:bg-muted/30 disabled:text-muted"
				>
					{add.isPending ? 'Adding…' : failure ? 'Try again' : 'Add'}
				</button>
			{/if}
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
