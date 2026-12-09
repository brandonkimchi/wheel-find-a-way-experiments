/**
 * Photo uploads (hazard photos and profile photos) take JPG and PNG only.
 * Other kinds (GIF, WebP, HEIC, SVG, videos saved as "live photos"…) don't always
 * open the same way on every phone, so they're turned away with a clear message
 * instead of failing halfway through an upload.
 */

/** For `<input type="file" accept>`: the picker only offers JPG and PNG files. */
export const PHOTO_ACCEPT = 'image/jpeg,image/png';

/** What to tell someone who picked another kind of file. */
export const PHOTO_TYPE_MESSAGE = 'Use a JPG or PNG photo';

const TYPES = new Set(['image/jpeg', 'image/png']);
const EXTENSION = /\.(jpe?g|png)$/i;

/**
 * Is this file a JPG or PNG? Checked again in code because `accept` is only a hint:
 * a file can still be dragged in, or picked through "All files".
 */
export function isJpgOrPng(file: File): boolean {
	// some browsers leave the type empty; fall back to the file name then
	return file.type ? TYPES.has(file.type) : EXTENSION.test(file.name);
}
