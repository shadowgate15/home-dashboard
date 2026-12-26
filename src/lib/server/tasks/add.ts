import { isoDateToDay } from '#lib/iso-date.ts';
import { ADD_TITLE_MAX, type AddFailure, type AddTaskRequest } from '#lib/panels/tasks/types.ts';
import { toRow, type Task } from './rows.ts';
import { TodoistStatus, findTasksProject, statusFailure, todoistFetch } from './todoist.ts';

type SyncCommandStatus = 'ok' | { error?: unknown; error_tag?: string };
type SyncResponse = {
	sync_status?: Record<string, SyncCommandStatus>;
	temp_id_mapping?: Record<string, string>;
};

/** Whether `value` is a real calendar date written as `YYYY-MM-DD`. */
const isCalendarDate = (value: unknown): value is string =>
	typeof value === 'string' && isoDateToDay(value) !== undefined;

/** The request body as an AddTaskRequest with its title trimmed, or undefined when it isn't one. */
export function parseAdd(body: unknown): AddTaskRequest | undefined {
	if (typeof body !== 'object' || body === null) return undefined;
	const { requestId, content, dueDate, priority, sectionId } = body as Record<string, unknown>;
	const title = typeof content === 'string' ? content.trim() : '';
	if (typeof requestId !== 'string' || !requestId) return undefined;
	if (!title || title.length > ADD_TITLE_MAX) return undefined;
	if (priority !== 1 && priority !== 2 && priority !== 3 && priority !== 4) return undefined;
	if (sectionId !== null && typeof sectionId !== 'string') return undefined;
	if (dueDate !== undefined && !isCalendarDate(dueDate)) return undefined;
	return {
		requestId,
		content: title,
		...(dueDate !== undefined && { dueDate }),
		priority,
		sectionId
	};
}

/** Why an Add failed, as the Kiosk is told it. */
class AddFailed extends Error {
	constructor(readonly failure: AddFailure) {
		super(`tasks: Add failed: ${failure.reason}`);
	}
}

/**
 * A refusal for some other reason, with only Todoist's short top-level `error` text, never the
 * rest of its body (`error_extra` is jargon and may echo what was sent).
 */
function rejected(error: unknown): AddFailure {
	const message = typeof error === 'string' ? error.trim().slice(0, 200) : '';
	return { reason: 'rejected', ...(message && { message }) };
}

/** The reason for a failed Todoist HTTP response. */
async function failureOf(res: Response): Promise<AddFailure> {
	const failure = statusFailure(res.status);
	if (failure) return failure;
	const body = (await res.json().catch(() => undefined)) as { error?: unknown } | undefined;
	return rejected(body?.error);
}

/** The reason a Sync command failed, told apart by `error_tag`, never by message text. */
function commandFailure(status: SyncCommandStatus | undefined): AddFailure {
	if (typeof status !== 'object') return { reason: 'upstream-error' };
	if (status.error_tag === 'PROJECT_NOT_FOUND') return { reason: 'project-missing' };
	// A Section id Todoist never had; a deleted one is caught by checkSection.
	if (status.error_tag === 'SECTION_NOT_FOUND') return { reason: 'section-missing' };
	return rejected(status.error);
}

/**
 * Fails with section-missing unless `sectionId` is a live Section of the Tasks project. Todoist
 * doesn't refuse a deleted Section: it adds the Task with no Section, without saying so. A
 * Section deleted between this check and the add still lands the Task unsectioned.
 */
async function checkSection(token: string, sectionId: string, projectId: string) {
	const res = await todoistFetch(token, `/sections/${encodeURIComponent(sectionId)}`);
	if (res.status === 404) throw new AddFailed({ reason: 'section-missing' });
	if (!res.ok) throw new AddFailed(await failureOf(res));
	const section = (await res.json()) as { project_id?: string; is_deleted?: boolean };
	if (section.is_deleted || section.project_id !== projectId) {
		throw new AddFailed({ reason: 'section-missing' });
	}
}

/** The Sync API's item_add for `add` in `projectId`. */
const itemAdd = (add: AddTaskRequest, projectId: string) => ({
	type: 'item_add',
	// Both are the Kiosk's requestId, so a resent Add is applied once.
	uuid: add.requestId,
	temp_id: add.requestId,
	args: {
		content: add.content,
		project_id: projectId,
		priority: add.priority,
		section_id: add.sectionId,
		...(add.dueDate && { due: { date: add.dueDate } })
	}
});

/** Adds `add` to the Tasks project and answers the added Task's row. Throws on any failure. */
export async function addTask(token: string, add: AddTaskRequest) {
	const project = await findTasksProject(token);
	if (!project) throw new AddFailed({ reason: 'project-missing' });
	if (add.sectionId) await checkSection(token, add.sectionId, project.id);
	const res = await todoistFetch(token, '/sync', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ commands: [itemAdd(add, project.id)] })
	});
	if (!res.ok) throw new AddFailed(await failureOf(res));
	const body = (await res.json()) as SyncResponse;
	const status = body.sync_status?.[add.requestId];
	const id = body.temp_id_mapping?.[add.requestId];
	if (status !== 'ok') throw new AddFailed(commandFailure(status));
	if (!id) throw new Error('tasks: Todoist item_add gave no Task id');
	const added = await todoistFetch(token, `/tasks/${encodeURIComponent(id)}`);
	if (!added.ok) throw new AddFailed(await failureOf(added));
	// An added Task is top level, in the Section it was added to.
	const task = (await added.json()) as Task;
	return toRow(task, 0, task.section_id);
}

/** What the Kiosk is told about an error `addTask` threw. */
export function addFailure(err: unknown): AddFailure {
	if (err instanceof AddFailed) return err.failure;
	if (err instanceof TodoistStatus) return statusFailure(err.status) ?? { reason: 'rejected' };
	// fetch rejects with a TypeError when Todoist can't be reached, and with a DOMException
	// (TimeoutError) when todoistFetch's 10 s timeout fires.
	if (err instanceof TypeError || err instanceof DOMException) {
		return { reason: 'upstream-unreachable' };
	}
	return { reason: 'upstream-error' };
}
