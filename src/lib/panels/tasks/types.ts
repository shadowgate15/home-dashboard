// Provider-neutral shape of /api/tasks.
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
	/** Todoist's API priority: 4 is the most urgent (p1), 1 the default. */
	priority?: number;
	description?: string;
	labels?: string[];
	due?: TaskDue;
};

export type TasksResponse =
	| { configured: false }
	| { configured: true; problem: 'token-rejected' | 'project-missing' }
	| { configured: true; sections: { id: string; name: string }[]; tasks: TaskRow[] };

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
	/** Todoist's API priority: 4 is p1, 1 (the default) is p4. */
	priority: 1 | 2 | 3 | 4;
	sectionId: string | null;
};

/** Why the Host could not Add a Task. */
export type AddFailure = {
	reason:
		| 'upstream-unreachable'
		| 'upstream-error'
		| 'rate-limited'
		| 'token-rejected'
		| 'project-missing'
		| 'section-missing'
		| 'rejected';
	/** Only for 'rejected': Todoist's own short error text. */
	message?: string;
};
