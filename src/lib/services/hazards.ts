/**
 * Hazard reports (tables in supabase/04_hazards.sql).
 */
import { Ban, CloudRain, Construction, Ellipsis, MapPinOff, TriangleAlert } from '@lucide/svelte';
import { auth } from '#lib/stores/auth.svelte.ts';
import { supabase } from '#lib/supabase.ts';
import { distanceToLine } from '#lib/geo.ts';
import type { LngLat } from '#lib/types.ts';

export type HazardKind =
	'hazard' | 'closure' | 'construction' | 'map_issue' | 'bad_weather' | 'other';

type KindInfo = {
	kind: HazardKind;
	label: string;
	icon: typeof TriangleAlert;
	/** the type's colour on the map (pin fill), so types can be told apart at a glance */
	color: string;
	/** icon colour that reads on top of `color` */
	ink: string;
	/** the type inside a sentence, one and many: "around the closure", "passes 2 closures" */
	noun: [one: string, many: string];
	/** an example description, shown in the empty box so people know what to write */
	hint: string;
	/** common descriptions, offered as one-tap chips so nobody has to type mid-ride */
	phrases: string[];
};

/** Longest description the Report sheet accepts. */
export const DESCRIPTION_MAX = 280;
/** shortest description a new report may have (supabase/17_hazard_clearing.sql) */
export const DESCRIPTION_MIN = 3;

/**
 * The report types offered in the Report sheet, in the sketch's order. Bad Weather
 * was dropped after usability testing (riders won't report rain, and it isn't tied
 * to one spot); old weather reports still show until they expire.
 */
export const HAZARD_KINDS: KindInfo[] = [
	// amber warning, red "no entry", roadworks orange: the colours road signs use
	{
		kind: 'hazard',
		label: 'Hazard',
		icon: TriangleAlert,
		color: '#f2b100',
		ink: '#1c2420',
		noun: ['hazard', 'hazards'],
		hint: 'e.g. Big pothole on the left side',
		phrases: ['Pothole', 'Fallen tree', 'Slippery', 'Broken glass', 'Flooded']
	},
	{
		kind: 'closure',
		label: 'Closure',
		icon: Ban,
		color: '#d5312b',
		ink: '#ffffff',
		noun: ['closure', 'closures'],
		hint: 'e.g. Path fenced off until the bridge',
		phrases: ['Whole path blocked', 'Can walk the bike past', 'Use the road instead']
	},
	{
		kind: 'construction',
		label: 'Construction',
		icon: Construction,
		color: '#c85a00',
		ink: '#ffffff',
		noun: ['construction site', 'construction sites'],
		hint: 'e.g. Works take up half the path',
		phrases: ['Whole path blocked', 'Narrow gap', 'Walk your bike']
	},
	{
		kind: 'map_issue',
		label: 'Map Issue',
		icon: MapPinOff,
		color: '#6b4fbb',
		ink: '#ffffff',
		noun: ['map issue', 'map issues'],
		hint: "e.g. The map shows a path, but there's a wall",
		phrases: ['No path here', 'Path missing from the map', 'Wrong turn shown']
	},
	{
		kind: 'other',
		label: 'Others',
		icon: Ellipsis,
		color: '#5f6d66',
		ink: '#ffffff',
		noun: ['other report', 'other reports'],
		hint: 'What should other riders know?',
		phrases: ['Crowded', 'Poor lighting']
	}
];

const RETIRED_KINDS: KindInfo[] = [
	{
		kind: 'bad_weather',
		label: 'Bad Weather',
		icon: CloudRain,
		color: '#1f7a8c',
		ink: '#ffffff',
		noun: ['bad weather report', 'bad weather reports'],
		hint: '',
		phrases: []
	}
];

/** Label and icon for any kind, including retired ones on old reports. */
export const kindInfo = (kind: HazardKind): KindInfo =>
	[...HAZARD_KINDS, ...RETIRED_KINDS].find((k) => k.kind === kind) ?? HAZARD_KINDS[0];

export const kindLabel = (kind: HazardKind) => kindInfo(kind).label;

/**
 * What a report's pin says on the map: the reporter's own words when they gave
 * any ("Pothole. Slippery"), else just the type. Presentation feedback: a pin
 * that only says "Hazard" is too vague to decide whether to take a route past it.
 * (The pin's colour and icon already show the type.)
 */
export const hazardTitle = (h: Pick<Hazard, 'kind' | 'description'>) =>
	h.description.trim() || kindLabel(h.kind);

/** The type as it reads inside a sentence: "closure", "construction site". */
export const kindNoun = (kind: HazardKind) => kindInfo(kind).noun[0];

/**
 * Reports counted by type, in plain words: "1 closure and 2 hazards".
 * Says *what* is on a route instead of just "3 reported hazards". Types come in
 * the Report sheet's order; '' for an empty list.
 */
export function describeHazards(list: { kind: HazardKind }[]): string {
	const parts = [...HAZARD_KINDS, ...RETIRED_KINDS].flatMap((k) => {
		const n = list.filter((h) => h.kind === k.kind).length;
		return n ? [`${n} ${k.noun[n === 1 ? 0 : 1]}`] : [];
	});
	if (parts.length <= 1) return parts.join('');
	return `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
}

export interface Hazard {
	id: string;
	user_id: string;
	kind: HazardKind;
	description: string;
	/** photo of the hazard (supabase/13_hazard_photos.sql); null on reports made before photos */
	photo_url?: string | null;
	lng: number;
	lat: number;
	created_at: string;
	yes_votes: number;
	no_votes: number;
	last_seen_at: string;
	active: boolean;
	/**
	 * Riders (not the reporter) who rode straight through it since it was last
	 * confirmed (supabase/17_hazard_clearing.sql). Two take a closure or
	 * construction off the map.
	 */
	passed_since?: number;
}

/**
 * SIMULATION: with no database, reports live here, in memory, until the page is
 * reloaded. Every function below that reads or changes reports uses this instead.
 */
let simulated: Hazard[] = [];

function db() {
	if (!supabase) throw new Error('Accounts are not set up');
	return supabase;
}

function me() {
	if (!auth.user) throw new Error('Not logged in');
	return auth.user.id;
}

/** Active hazards inside a box: [[west, south], [east, north]]. */
export async function hazardsIn([[w, s], [e, n]]: [LngLat, LngLat]): Promise<Hazard[]> {
	if (!supabase)
		return simulated.filter((h) => h.lng >= w && h.lng <= e && h.lat >= s && h.lat <= n);
	const { data, error } = await db()
		.from('hazard_status')
		.select('*')
		.eq('active', true)
		.gte('lng', w)
		.lte('lng', e)
		.gte('lat', s)
		.lte('lat', n)
		.limit(200);
	if (error) throw error;
	return data as Hazard[];
}

/** Your reports, newest first, including ones no longer shown. */
export async function myHazards(): Promise<Hazard[]> {
	if (!supabase) return [...simulated].reverse();
	const { data, error } = await db()
		.from('hazard_status')
		.select('*')
		.eq('user_id', me())
		.order('created_at', { ascending: false });
	if (error) throw error;
	return data as Hazard[];
}

/** Ids of hazards you've already answered "Is it still there?" for. */
export async function answeredIds(): Promise<Set<string>> {
	if (!auth.member) return new Set();
	const { data, error } = await db().from('hazard_votes').select('hazard_id').eq('user_id', me());
	if (error) throw error;
	return new Set(data.map((r) => r.hazard_id as string));
}

const PHOTO_BUCKET = 'hazard-photos';
/** longest side of an uploaded hazard photo, in pixels */
const PHOTO_PX = 1280;

/** Shrink a camera photo (often 4000+ px and several MB) to a JPEG of at most PHOTO_PX. */
async function shrinkPhoto(file: File): Promise<Blob> {
	const img = await createImageBitmap(file);
	const scale = Math.min(1, PHOTO_PX / Math.max(img.width, img.height));
	const canvas = document.createElement('canvas');
	canvas.width = Math.round(img.width * scale);
	canvas.height = Math.round(img.height * scale);
	canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
	img.close();
	return new Promise((resolve, reject) =>
		canvas.toBlob(
			(b) => (b ? resolve(b) : reject(new Error('Could not read that photo'))),
			'image/jpeg',
			0.8
		)
	);
}

/** The storage path inside a photo's public URL, e.g. "<user id>/<file>.jpg". */
const photoPath = (url: string) => url.split(`/${PHOTO_BUCKET}/`)[1];

/** Which step of sending a report failed, so the rider can be told what to do. */
export type ReportStep = 'guest' | 'photo' | 'upload' | 'save';

export class ReportError extends Error {
	constructor(
		readonly step: ReportStep,
		readonly cause: unknown
	) {
		super(`Report failed at ${step}`);
	}
}

/** Give up on a photo upload after this long: on a weak signal it can hang for minutes. */
const UPLOAD_TIMEOUT_MS = 45_000;

/**
 * Send a report with its photo; returns the new id (for Undo) and the photo's URL.
 * `onStep` says what it's doing (for "Uploading photo…" / "Sending…"). Failures
 * throw a ReportError naming the step.
 */
export async function reportHazard(
	kind: HazardKind,
	description: string,
	at: LngLat,
	photo: File | null,
	onStep?: (step: ReportStep) => void
) {
	if (!supabase) {
		onStep?.('save');
		const now = new Date().toISOString();
		const h: Hazard = {
			id: crypto.randomUUID(),
			user_id: me(),
			kind,
			description: description.trim(),
			photo_url: photo ? URL.createObjectURL(photo) : null,
			lng: at[0],
			lat: at[1],
			created_at: now,
			yes_votes: 0,
			no_votes: 0,
			last_seen_at: now,
			active: true
		};
		simulated = [...simulated, h];
		return { id: h.id, photo_url: h.photo_url ?? null };
	}

	// TEMPORARY (usability study): the photo is optional
	if (!photo) {
		onStep?.('save');
		const { data, error } = await db()
			.from('hazards')
			.insert({ kind, description: description.trim(), lng: at[0], lat: at[1] })
			.select('id')
			.single();
		if (error) throw new ReportError('save', error);
		return { id: data.id as string, photo_url: null };
	}

	onStep?.('photo');
	let blob: Blob;
	try {
		blob = await shrinkPhoto(photo);
	} catch (e) {
		throw new ReportError('photo', e);
	}

	onStep?.('upload');
	const path = `${me()}/${crypto.randomUUID()}.jpg`;
	const bucket = db().storage.from(PHOTO_BUCKET);
	try {
		const upload = await Promise.race([
			bucket.upload(path, blob, { contentType: 'image/jpeg' }),
			new Promise<never>((_, reject) =>
				setTimeout(() => reject(new Error('Photo upload timed out')), UPLOAD_TIMEOUT_MS)
			)
		]);
		if (upload.error) throw upload.error;
	} catch (e) {
		throw new ReportError('upload', e);
	}
	const photo_url = bucket.getPublicUrl(path).data.publicUrl;

	onStep?.('save');
	const { data, error } = await db()
		.from('hazards')
		.insert({ kind, description: description.trim(), lng: at[0], lat: at[1], photo_url })
		.select('id')
		.single();
	if (error) {
		// don't leave the photo behind when the report itself didn't save
		await bucket.remove([path]);
		throw new ReportError('save', error);
	}
	return { id: data.id as string, photo_url };
}

/** Report kinds that physically block the path and deserve a mid-ride warning. */
export const OBSTRUCTION_KINDS: ReadonlySet<HazardKind> = new Set([
	'closure',
	'construction',
	'hazard'
]);

export async function answerHazard(id: string, stillThere: boolean) {
	const { error } = await db()
		.from('hazard_votes')
		.upsert({ hazard_id: id, user_id: me(), still_there: stillThere, created_at: new Date() });
	if (error) throw error;
}

/** Change the description of your own report. */
export async function updateHazardDescription(id: string, description: string) {
	if (!supabase) {
		simulated = simulated.map((h) => (h.id === id ? { ...h, description: description.trim() } : h));
		return;
	}
	const { error } = await db()
		.from('hazards')
		.update({ description: description.trim() })
		.eq('id', id);
	if (error) throw error;
}

/**
 * What you did at someone's report while navigating, as evidence of whether it's
 * still there: 'passed' = rode straight through it, 'rerouted' = went around it.
 * One per rider per report (the latest wins). Only the outcome is sent, not the track.
 */
export async function recordOutcome(id: string, outcome: 'passed' | 'rerouted') {
	const { error } = await db()
		.from('hazard_passes')
		.upsert({ hazard_id: id, user_id: me(), outcome, created_at: new Date() });
	if (error) throw error;
}

export async function deleteHazard(id: string) {
	if (!supabase) {
		simulated = simulated.filter((h) => h.id !== id);
		return;
	}
	const { data, error } = await db()
		.from('hazards')
		.delete()
		.eq('id', id)
		.select('photo_url')
		.maybeSingle();
	if (error) throw error;
	// the photo goes with it; a leftover file is harmless, so don't fail the delete
	const path = data?.photo_url && photoPath(data.photo_url);
	if (path) {
		const res = await db().storage.from(PHOTO_BUCKET).remove([path]);
		if (res.error) console.error('Hazard photo not removed:', res.error);
	}
}

/** Active hazards within `metres` of a route line (the map turns those stretches red). */
export function hazardsOnRoute(line: LngLat[], list: Hazard[], metres = 30): Hazard[] {
	if (line.length < 2) return [];
	return list.filter((h) => distanceToLine([h.lng, h.lat], line) <= metres);
}
