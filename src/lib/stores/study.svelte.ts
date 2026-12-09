import { SIMULATION } from '#lib/simulation.ts';

/** from the CloudResearch Connect project; change it here if the study changes */
const COMPLETION_CODE = 'A1EC128DA5';

/**
 * A study participant. CloudResearch Connect opens the app with their IDs in the
 * link (?participantId=…&assignmentId=…&projectId=…; Prolific's PROLIFIC_PID /
 * STUDY_ID / SESSION_ID work too). They're kept in the browser so they survive
 * moving between screens, saved with the task timing (src/lib/usability.ts, the
 * participant's ID in its participant_id column), and the study card
 * (StudyCard.svelte) shows the completion code when they're done.
 */
interface Participant {
	pid: string;
	studyId: string | null;
	sessionId: string | null;
	done: boolean;
}

const KEY = 'wfaw.prolific';

function fromLink(): Participant | null {
	const q = new URLSearchParams(window.location.search);
	const pid = q.get('participantId') ?? q.get('PROLIFIC_PID') ?? q.get('PROLIFIPID');
	if (!pid) return null;
	return {
		pid,
		studyId: q.get('projectId') ?? q.get('STUDY_ID'),
		sessionId: q.get('assignmentId') ?? q.get('SESSION_ID'),
		done: false
	};
}

function saved(): Participant | null {
	try {
		return JSON.parse(localStorage.getItem(KEY) ?? 'null');
	} catch {
		return null;
	}
}

class StudyState {
	participant = $state<Participant | null>(null);

	constructor() {
		if (typeof window === 'undefined') return;
		const linked = fromLink();
		const kept = saved();
		if (SIMULATION) {
			// SIMULATION: the task card shows in v1 and v2 alike, with or without a
			// study link, and every page load starts the task again (the reports are
			// gone after a reload too)
			const demo = { pid: 'DEMO', studyId: null, sessionId: null };
			this.participant = { ...(linked ?? kept ?? demo), done: false };
		} else {
			// a new link (another session) starts fresh; a reload keeps where they were
			this.participant =
				linked && !(kept?.pid === linked.pid && kept.sessionId === linked.sessionId)
					? linked
					: kept;
		}
		this.#save();
	}

	/** columns for task_timings (empty for anyone not in the study) */
	get ids() {
		return this.participant ? { participant_id: this.participant.pid } : {};
	}

	readonly code = COMPLETION_CODE;
	/** where "Return to CloudResearch Connect" goes: marks the participant as complete */
	readonly returnUrl = `https://connect.cloudresearch.com/participant/project/${COMPLETION_CODE}/complete`;

	/** the task was done and its timing saved */
	finished() {
		if (!this.participant) return;
		this.participant = { ...this.participant, done: true };
		this.#save();
	}

	#save() {
		if (this.participant) localStorage.setItem(KEY, JSON.stringify(this.participant));
	}
}

export const study = new StudyState();
