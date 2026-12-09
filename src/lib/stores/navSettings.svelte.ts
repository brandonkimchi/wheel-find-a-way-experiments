/**
 * Navigation Settings (gear icon on the Navigate screen).
 * Remembered on this device only; storage can be unavailable (private mode), so
 * every read/write is guarded and the defaults always work.
 */
const KEY = 'wfaw.navSettings';

interface Settings {
	/** show bike parking around the destination after planning */
	showParking: boolean;
	/** rank route choices by least riding on roads (prefer park connectors) */
	avoidRoads: boolean;
	/** start a ride recording automatically when navigation starts */
	autoRecord: boolean;
	/**
	 * Demo mode: the rider starts at the demo origin and every ride is replayed as
	 * fake GPS, so navigation can be demoed and recorded from a chair. Works on the
	 * live site too (it used to be dev builds only), so the app can be presented there.
	 */
	simulate: boolean;
}

const DEFAULTS: Settings = {
	showParking: true,
	avoidRoads: false,
	autoRecord: false,
	simulate: false
};

function load(): Settings {
	try {
		return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
	} catch {
		return DEFAULTS;
	}
}

class NavSettings {
	#initial = load();
	showParking = $state(this.#initial.showParking);
	avoidRoads = $state(this.#initial.avoidRoads);
	autoRecord = $state(this.#initial.autoRecord);
	simulate = $state(this.#initial.simulate);

	save() {
		try {
			localStorage.setItem(
				KEY,
				JSON.stringify({
					showParking: this.showParking,
					avoidRoads: this.avoidRoads,
					autoRecord: this.autoRecord,
					simulate: this.simulate
				})
			);
		} catch {
			// not remembered, but still applies for this visit
		}
	}
}

export const navSettings = new NavSettings();
