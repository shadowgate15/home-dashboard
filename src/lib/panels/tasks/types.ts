// Provider-neutral shape of /api/tasks.
export type TaskRow = {
	id: string;
	content: string;
	/** The Section the Task sits in; absent for a Task outside any Section. */
	sectionId?: string;
};

export type TasksResponse =
	| { configured: false }
	| { configured: true; problem: 'token-rejected' | 'project-missing' }
	| { configured: true; sections: { id: string; name: string }[]; tasks: TaskRow[] };
