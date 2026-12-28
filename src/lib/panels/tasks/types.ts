// Provider-neutral shape of /api/tasks.
import type { ApiPriority } from './priority';

/** A Section of the Tasks project, as the Panel names it. */
export type SectionRef = { id: string; name: string };

export type TaskDue = {
	/** Calendar date, 'YYYY-MM-DD': local for a floating due, UTC when `instant` is set. */
	date: string;
	/** 'HH:mm', present only when the due has a time. UTC when `instant` is set. */
	time?: string;
	/** ISO instant ('…Z') of a fixed-timezone due; its local date and time depend on the Kiosk's zone. */
	instant?: string;
	recurring: boolean;
};

export type TaskRow = {
	id: string;
	content: string;
	/** Nesting level: 0 for a top-level Task, 1 for its subtasks, and so on. */
	depth: number;
	/** The Section the Task sits in (a subtask shares its parent's); null outside any Section. */
	sectionId: string | null;
	parentId: string | null;
	priority?: ApiPriority;
	description?: string;
	labels?: string[];
	due?: TaskDue;
};

export type TasksResponse =
	| { configured: false }
	| { configured: true; problem: 'token-rejected' | 'project-missing' }
	| TaskList;

/** The Tasks project's Sections and open Tasks, in the order the Todoist app shows them. */
export type TaskList = { configured: true; sections: SectionRef[]; tasks: TaskRow[] };

/** The list in a response; undefined when there is none, or the Panel isn't set up. */
export const taskList = (data: TasksResponse | undefined): TaskList | undefined =>
	data?.configured && 'tasks' in data ? data : undefined;

/** The longest title an Add accepts. Todoist silently cuts a longer one to this length. */
export const ADD_TITLE_MAX = 2048;

/** The Kiosk's request to Add a Task. */
export type AddTaskRequest = {
	/** One per draft, so a repeated attempt is applied at most once. */
	requestId: string;
	/** Trimmed and non-empty. */
	content: string;
	/** `YYYY-MM-DD`, resolved on the Kiosk in its own zone. Absent for no due date. */
	dueDate?: string;
	priority: ApiPriority;
	sectionId: string | null;
};

/** Every reason the Host gives for not adding a Task. */
export const ADD_FAILURE_REASONS = [
	'upstream-unreachable',
	'upstream-error',
	'rate-limited',
	'token-rejected',
	'project-missing',
	'section-missing',
	'rejected'
] as const;

/** Why the Host could not Add a Task. */
export type AddFailure = {
	reason: (typeof ADD_FAILURE_REASONS)[number];
	/** Only for 'rejected': Todoist's own short error text. */
	message?: string;
};
