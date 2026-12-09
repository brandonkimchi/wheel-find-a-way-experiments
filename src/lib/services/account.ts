/**
 * Your account: username and profile photo (supabase/09_avatars.sql).
 */
import { auth } from '#lib/stores/auth.svelte.ts';
import { supabase } from '#lib/supabase.ts';

export const USERNAME_RULE = /^[A-Za-z0-9_.]{3,20}$/;
const AVATAR_PX = 256;

function db() {
	if (!supabase) throw new Error('Accounts are not set up');
	return supabase;
}

function me() {
	const id = auth.memberId;
	if (!id) throw new Error('Not logged in');
	return id;
}

/** Change your username. Throws 'taken' if someone else has it. */
export async function setUsername(username: string) {
	const { error } = await db().from('profiles').update({ username }).eq('id', me());
	// 23505 = unique index on lower(username)
	if (error?.code === '23505') throw new Error('taken');
	if (error) throw error;
	await auth.loadProfile();
}

/** Shrink and centre-crop a photo to a small square JPEG. */
async function squareJpeg(file: File): Promise<Blob> {
	const img = await createImageBitmap(file);
	const side = Math.min(img.width, img.height);
	const canvas = document.createElement('canvas');
	canvas.width = canvas.height = AVATAR_PX;
	canvas
		.getContext('2d')!
		.drawImage(
			img,
			(img.width - side) / 2,
			(img.height - side) / 2,
			side,
			side,
			0,
			0,
			AVATAR_PX,
			AVATAR_PX
		);
	img.close();
	return new Promise((resolve, reject) =>
		canvas.toBlob(
			(b) => (b ? resolve(b) : reject(new Error('Could not read that image'))),
			'image/jpeg',
			0.85
		)
	);
}

/** Your files in the avatars bucket, so old photos can be removed. */
async function myAvatarFiles(): Promise<string[]> {
	const { data, error } = await db().storage.from('avatars').list(me());
	if (error) throw error;
	return data.map((f) => `${me()}/${f.name}`);
}

/** Upload a new profile photo (shrunk first) and use it. */
export async function setAvatar(file: File) {
	const uid = me();
	const blob = await squareJpeg(file);
	const old = await myAvatarFiles();
	// a new file name each time, so browsers don't keep showing the old cached photo
	const path = `${uid}/${Date.now()}.jpg`;
	const bucket = db().storage.from('avatars');
	const { error } = await bucket.upload(path, blob, { contentType: 'image/jpeg' });
	if (error) throw error;
	const url = bucket.getPublicUrl(path).data.publicUrl;
	const res = await db().from('profiles').update({ avatar_url: url }).eq('id', uid);
	if (res.error) throw res.error;
	if (old.length) await bucket.remove(old);
	await auth.loadProfile();
}

/**
 * Delete your account and everything in it (supabase/10_launch_fixes.sql).
 * Photo files are removed first, since storage isn't cleaned up by the database.
 */
export async function deleteAccount() {
	const old = await myAvatarFiles();
	if (old.length) await db().storage.from('avatars').remove(old);
	const { error } = await db().rpc('delete_my_account');
	if (error) throw error;
	// the login no longer exists, so just forget it on this device
	await db().auth.signOut({ scope: 'local' });
}

/** Go back to the default icon. */
export async function removeAvatar() {
	const old = await myAvatarFiles();
	const { error } = await db().from('profiles').update({ avatar_url: null }).eq('id', me());
	if (error) throw error;
	if (old.length) await db().storage.from('avatars').remove(old);
	await auth.loadProfile();
}
