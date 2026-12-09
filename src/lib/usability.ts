import { study } from '#lib/stores/study.svelte.ts';
import { supabase } from '#lib/supabase.ts';

/**
 * Usability test timing: "you spot a hazard, report it, then realise you picked the
 * wrong type and undo it". Measures from tapping Report on the map to the undo
 * going through, and saves one row per undo to `task_timings`
 * (supabase/19_guest_reports.sql) to read in the Supabase table editor.
 *
 *   report_ms  Report tapped → report saved
 *   undo_ms    report saved → undo went through
 *   total_ms   Report tapped → undo went through (the task time)
 *
 * Only a report sent in this visit, after tapping Report, is timed. Opening the
 * sheet and closing it without sending starts the clock again next time.
 */
/**
 * Usability study: which way of removing a report participants get.
 *   1 = old UI: Undo on the "Reported" message for 5 s, else Profile → Reported hazards
 *   2 = new UI: Undo for 8 s, else tap your pin → Remove my report
 * Saved with each timing (ui_version, supabase/22_study_v1.sql).
 *
 * In this repo the version comes from how the app is started: `npm run dev:v1`
 * or `npm run dev:v2` (plain `npm run dev` is v1). In the study itself this was
 * a constant: 1 for the first round, 2 for the second.
 */
export const STUDY_UI: 1 | 2 = import.meta.env.MODE === 'v2' ? 2 : 1;
/** how long the "Reported" message and its Undo stay up (ms) */
export const UNDO_MS = STUDY_UI === 1 ? 5000 : 8000;

interface Pending {
	openedAt: number;
	sentAt?: number;
	hazardId?: string;
	kind?: string;
}

let pending: Pending | null = null;

export const reportTimer = {
	/** Report button tapped on the map. */
	opened() {
		pending = { openedAt: Date.now() };
	},

	/** The sheet closed without sending: nothing to time. */
	cancelled() {
		if (pending && !pending.hazardId) pending = null;
	},

	/** The report went through. */
	sent(hazardId: string, kind: string) {
		if (!pending || pending.hazardId) return;
		pending = { ...pending, sentAt: Date.now(), hazardId, kind };
	},

	/** The report was taken back: save how long the whole thing took. */
	async undone(hazardId: string, via: 'toast' | 'reroute card' | 'pin card' | 'profile page') {
		const p = pending;
		if (!p?.sentAt || p.hazardId !== hazardId) return;
		pending = null;
		const now = Date.now();
		const ids = study.ids;
		// the completion code shows straight away, even if saving fails below
		study.finished();
		const row = {
			task: 'report_then_undo',
			hazard_kind: p.kind,
			undo_via: via,
			report_ms: p.sentAt - p.openedAt,
			undo_ms: now - p.sentAt,
			total_ms: now - p.openedAt,
			started_at: new Date(p.openedAt).toISOString(),
			ui_version: STUDY_UI,
			...ids
		};
		if (!supabase) {
			// SIMULATION: this is the row the study saved to the task_timings table
			console.info('Task timing (not saved, simulation):', row);
			return;
		}
		const { error } = await supabase.from('task_timings').insert(row as Record<string, unknown>);
		if (error) console.error('Timing not saved:', error.message);
	}
};
