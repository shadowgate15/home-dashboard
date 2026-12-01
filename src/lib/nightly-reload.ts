/** Kiosk-local time of the Nightly reload: just after midnight, so date-driven looks flip early. */
const RELOAD_HOUR = 0;
const RELOAD_MINUTE = 5;

/** The first reload time strictly after the page loaded. Once it has passed, the reload is due. */
export function nextReloadAt(loadedAt: Date): Date {
	const at = new Date(loadedAt);
	at.setHours(RELOAD_HOUR, RELOAD_MINUTE, 0, 0);
	if (at <= loadedAt) at.setDate(at.getDate() + 1);
	return at;
}

/** Wait between failed /healthz checks. */
const RETRY_MS = 5 * 60_000;
/** A hung check counts as a failure after this long. */
const CHECK_TIMEOUT_MS = 10_000;

type Deps = { reload?: () => void; fetch?: typeof globalThis.fetch };

/**
 * Schedules the Nightly reload. It reloads only after /healthz answers 200, so a down server
 * never strands the Kiosk on Safari's error page, and retries every few minutes until then.
 * Returns a cleanup that cancels it.
 */
export function startNightlyReload({
	reload = () => location.reload(),
	fetch = globalThis.fetch
}: Deps = {}): () => void {
	const deadline = nextReloadAt(new Date());
	let timer: ReturnType<typeof setTimeout> | undefined;

	let check: AbortController | undefined;

	// AbortController plus a timer rather than AbortSignal.timeout, which needs iOS 16.
	async function healthy() {
		check = new AbortController();
		const timeout = setTimeout(() => check?.abort(), CHECK_TIMEOUT_MS);
		try {
			const res = await fetch('/healthz', { cache: 'no-store', signal: check.signal });
			return res.status === 200;
		} catch {
			return false;
		} finally {
			clearTimeout(timeout);
			check = undefined;
		}
	}

	let checking = false;
	let stopped = false;

	async function attempt() {
		checking = true;
		const ok = await healthy();
		checking = false;
		if (stopped) return;
		if (ok) reload();
		else timer = setTimeout(() => void attempt(), RETRY_MS);
	}

	// Recomputed on wake: iOS suspends timers, so the deadline may already have passed.
	// visibilitychange also fires as the screen turns off, which must not cut a retry short.
	function sync() {
		if (checking || document.visibilityState === 'hidden') return;
		clearTimeout(timer);
		timer = setTimeout(() => void attempt(), Math.max(0, deadline.getTime() - Date.now()));
	}

	sync();
	document.addEventListener('visibilitychange', sync);
	window.addEventListener('pageshow', sync);

	return () => {
		stopped = true;
		clearTimeout(timer);
		check?.abort();
		document.removeEventListener('visibilitychange', sync);
		window.removeEventListener('pageshow', sync);
	};
}
