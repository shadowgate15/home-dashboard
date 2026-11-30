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
	/** The Section the Task sits in; absent for a Task outside any Section. */
	sectionId?: string;
	/** Todoist's API priority: 4 is the most urgent (p1), 1 the default. */
	priority?: number;
	description?: string;
	labels?: string[];
	due?: TaskDue;
};

export type TasksResponse =
	| { configured: false }
	| { configured: true; sections: { id: string; name: string }[]; tasks: TaskRow[] };
