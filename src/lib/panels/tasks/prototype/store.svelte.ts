/* eslint-disable -- PROTOTYPE, throwaway */
// PROTOTYPE — throwaway. Wayfinder ticket "Task row and tap-to-complete behaviour" (#40).
// In-memory stand-in for the Todoist "Dashboard" project. No network, no persistence:
// reload the page (or tap Reset) to get the fixtures back.

export type Priority = 1 | 2 | 3 | 4; // Todoist API: 4 = p1 (urgent) … 1 = p4 (none)

export type Task = {
	id: string;
	content: string;
	description?: string;
	section?: string; // undefined = no section (shown first)
	parentId?: string;
	priority: Priority;
	labels: string[];
	due?: { date: string; time?: string; recurring?: string };
};

export type Row = Task & { depth: number; childCount: number };

const day = (offset: number) => {
	const d = new Date();
	d.setDate(d.getDate() + offset);
	return d.toISOString().slice(0, 10);
};

const fixtures = (): Task[] => [
	{
		id: 'bins',
		content: 'Take the bins out',
		priority: 3,
		labels: ['chores'],
		due: { date: day(0), time: '19:00', recurring: 'every Mon' }
	},
	{
		id: 'permission',
		content: 'Sign the school trip permission slip',
		description: 'Return to Ms. Ortega by Wednesday. $12 cash in the envelope.',
		priority: 4,
		labels: ['school'],
		due: { date: day(-1) }
	},
	{
		id: 'vet',
		content: 'Book the vet for Biscuit',
		priority: 1,
		labels: [],
		due: { date: day(2) }
	},
	{ id: 'lightbulb', content: 'Replace the hallway lightbulb', priority: 1, labels: [] },
	{
		id: 'plants',
		content: 'Water the plants',
		priority: 2,
		labels: ['chores'],
		due: { date: day(0), recurring: 'every 3 days' }
	},
	{
		id: 'party',
		content: 'Plan Mia’s birthday party',
		description: 'Saturday the 12th, 2pm. Budget about $150.',
		section: 'Projects',
		priority: 3,
		labels: [],
		due: { date: day(12) }
	},
	{
		id: 'party-invites',
		parentId: 'party',
		content: 'Send invites',
		section: 'Projects',
		priority: 1,
		labels: [],
		due: { date: day(3) }
	},
	{
		id: 'party-cake',
		parentId: 'party',
		content: 'Order the cake',
		section: 'Projects',
		priority: 1,
		labels: []
	},
	{
		id: 'party-cake-flavour',
		parentId: 'party-cake',
		content: 'Ask Mia: chocolate or lemon?',
		section: 'Projects',
		priority: 1,
		labels: []
	},
	{
		id: 'shed',
		content: 'Clear out the shed',
		section: 'Projects',
		priority: 1,
		labels: ['weekend']
	},
	{
		id: 'milk',
		content: 'Milk',
		section: 'Shopping',
		priority: 1,
		labels: []
	},
	{
		id: 'batteries',
		content: 'AA batteries (for the remote)',
		section: 'Shopping',
		priority: 1,
		labels: []
	}
];

const nextDate = (date: string, rule: string) => {
	const d = new Date(date + 'T12:00:00');
	d.setDate(d.getDate() + (rule.includes('3 days') ? 3 : 7));
	return d.toISOString().slice(0, 10);
};

export const store = $state({ tasks: fixtures(), night: false, stale: false, log: [] as string[] });

export function reset() {
	store.tasks = fixtures();
	store.log = [];
}

const log = (msg: string) => {
	store.log = [`${new Date().toLocaleTimeString()} ${msg}`, ...store.log].slice(0, 6);
};

const descendants = (id: string): string[] =>
	store.tasks.filter((t) => t.parentId === id).flatMap((t) => [t.id, ...descendants(t.id)]);

export const subtreeSize = (id: string) => descendants(id).length;

/** Mirrors the spike: recurring → stays open with the next date; otherwise the whole subtree closes. */
export function complete(id: string) {
	const t = store.tasks.find((x) => x.id === id);
	if (!t) return;
	if (t.due?.recurring) {
		t.due = { ...t.due, date: nextDate(t.due.date, t.due.recurring) };
		log(`POST /tasks/${id}/close → recurring, next ${t.due.date}`);
		return;
	}
	const gone = new Set([id, ...descendants(id)]);
	store.tasks = store.tasks.filter((x) => !gone.has(x.id));
	log(`POST /tasks/${id}/close → closed ${gone.size} Task(s)`);
}

/** Display order per the spike: no-section first, then sections in order, subtasks under parents. */
export function rows(): Row[] {
	const sections = [undefined, 'Projects', 'Shopping'];
	const out: Row[] = [];
	const walk = (parentId: string | undefined, section: string | undefined, depth: number) => {
		for (const t of store.tasks.filter((x) => x.parentId === parentId && x.section === section)) {
			out.push({ ...t, depth, childCount: subtreeSize(t.id) });
			walk(t.id, section, depth + 1);
		}
	};
	for (const s of sections) walk(undefined, s, 0);
	return out;
}

/** "Today 7 PM", "Yesterday", "Wed", "Dec 12". */
export function dueLabel(due: NonNullable<Task['due']>) {
	const today = new Date(day(0) + 'T12:00:00');
	const d = new Date(due.date + 'T12:00:00');
	const diff = Math.round((d.getTime() - today.getTime()) / 86_400_000);
	const name =
		diff === 0
			? 'Today'
			: diff === 1
				? 'Tomorrow'
				: diff === -1
					? 'Yesterday'
					: diff > 1 && diff < 7
						? d.toLocaleDateString(undefined, { weekday: 'short' })
						: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
	const time = due.time
		? ' ' +
			new Date(`${due.date}T${due.time}`).toLocaleTimeString(undefined, {
				hour: 'numeric',
				minute: '2-digit'
			})
		: '';
	return { text: name + time, overdue: diff < 0 };
}

/** Todoist's priority flag colours (p1 red, p2 orange, p3 blue), as tokens Night mode dims. */
export const PRIORITY_COLOR: Record<Priority, string | undefined> = {
	4: 'var(--color-p1)',
	3: 'var(--color-p2)',
	2: 'var(--color-p3)',
	1: undefined
};

/** Re-adds one Task (its subtasks stay closed, as the spike found for /reopen). */
export function reopen(task: Task) {
	const parentOpen = store.tasks.some((p) => p.id === task.parentId);
	store.tasks = [...store.tasks, { ...task, parentId: parentOpen ? task.parentId : undefined }];
	log(`POST /tasks/${task.id}/reopen → back without subtasks`);
}
