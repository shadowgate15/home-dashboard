// Provider-neutral shape of /api/tasks.
export type TaskDue = {
	/** Local calendar date, 'YYYY-MM-DD'. */
	date: string;
	/** 'HH:mm', present only when the due has a time. */
	time?: string;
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
