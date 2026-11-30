// Provider-neutral shape of /api/tasks.
export type TaskRow = {
	id: string;
	content: string;
	/** Nesting level: 0 for a top-level Task, 1 for its subtasks, and so on. */
	depth: number;
	/** The Section the Task sits in (a subtask shares its parent's); null outside any Section. */
	sectionId: string | null;
	parentId: string | null;
};

export type TasksResponse =
	| { configured: false }
	| { configured: true; problem: 'token-rejected' | 'project-missing' }
	| { configured: true; sections: { id: string; name: string }[]; tasks: TaskRow[] };
