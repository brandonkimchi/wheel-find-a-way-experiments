/** An optional button on the toast, e.g. "Undo" after reporting a hazard. */
export interface ToastAction {
	label: string;
	onclick: () => void;
}

/** Tiny app-wide toast for confirmation messages, optionally with one action button. */
class ToastState {
	message = $state<string | null>(null);
	action = $state<ToastAction | null>(null);
	/** px of fixed bottom bar (e.g. Ride & Record's controls) the toast should sit above */
	lift = $state(0);
	#timer: ReturnType<typeof setTimeout> | undefined;

	show(message: string, ms = 2200, action: ToastAction | null = null) {
		this.message = message;
		this.action = action;
		clearTimeout(this.#timer);
		this.#timer = setTimeout(() => this.hide(), ms);
	}

	hide() {
		this.message = null;
		this.action = null;
		clearTimeout(this.#timer);
	}

	/** Run the toast's action (if any) and dismiss it. */
	act() {
		const a = this.action;
		this.hide();
		a?.onclick();
	}
}

export const toast = new ToastState();
