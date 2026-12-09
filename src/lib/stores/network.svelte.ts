/**
 * Whether the phone has a connection, from the browser's online/offline events.
 * "Online" only means a network is up, not that our servers answer, so pages
 * still show their own error when a request fails.
 */
class NetworkStore {
	online = $state(typeof navigator === 'undefined' ? true : navigator.onLine);

	constructor() {
		if (typeof window === 'undefined') return;
		addEventListener('online', () => (this.online = true));
		addEventListener('offline', () => (this.online = false));
	}
}

export const network = new NetworkStore();
