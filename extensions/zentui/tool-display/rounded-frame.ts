import type { Theme } from "@earendil-works/pi-coding-agent";
import { type Component, truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import { safeWidth } from "./bounds.ts";

/**
 * Rounded-corner tool cards for the `self` render shell.
 *
 * Pi's default shell wraps call and result in a square `Box` filled with the
 * theme tool background. With `renderShell: "self"` the renderer owns that
 * framing, so this wrapper paints the same background colours itself
 * (pending/error/success, mirroring the host choice) inside `╭╮╰╯` borders.
 * The call component draws the top border and the result component the
 * bottom border; both share one host state object, which the result
 * renderer marks before any component renders, so the call component knows
 * whether a result will close the box.
 */
export interface RoundedToolState {
	hasResult: boolean;
	isError: boolean;
	isPartial: boolean;
}

type BgToken = "toolPendingBg" | "toolErrorBg" | "toolSuccessBg";

const STATE_KEY = "__zentuiRoundedToolCard";

export function roundedToolState(state: unknown): RoundedToolState | undefined {
	if (!state || typeof state !== "object") return undefined;
	const record = state as { [key: string]: unknown };
	const existing = record[STATE_KEY] as RoundedToolState | undefined;
	if (existing && typeof existing === "object") return existing;
	const created: RoundedToolState = { hasResult: false, isError: false, isPartial: false };
	record[STATE_KEY] = created;
	return created;
}

export function markRoundedResult(
	state: RoundedToolState | undefined,
	options: { isPartial: boolean },
	isError: boolean,
): void {
	if (!state) return;
	state.hasResult = true;
	state.isPartial = options.isPartial;
	state.isError = isError;
}

function bgTokenFor(state: RoundedToolState): BgToken {
	if (state.isError) return "toolErrorBg";
	if (state.isPartial) return "toolPendingBg";
	return "toolSuccessBg";
}

function bgOpen(theme: Theme, token: BgToken): string {
	try {
		if (typeof theme.bg !== "function") return "";
		const probe = theme.bg(token, "\u0001");
		const index = probe.indexOf("\u0001");
		return index > 0 ? probe.slice(0, index) : "";
	} catch {
		return "";
	}
}

function paint(theme: Theme, token: BgToken, open: string, text: string): string {
	try {
		if (typeof theme.bg !== "function") return text;
		// Inner rows may close styles with a full reset; reopen the background
		// after it so the fill (and the closing border) survives to line end.
		const repaired = open
			? text.replaceAll("\x1b[0m", `\x1b[0m${open}`).replaceAll("\x1b[49m", `\x1b[49m${open}`)
			: text;
		return theme.bg(token, repaired);
	} catch {
		return text;
	}
}

function borderText(theme: Theme, text: string): string {
	try {
		return theme.fg("accent", text);
	} catch {
		return text;
	}
}

export function roundedToolComponent(
	inner: Component,
	role: "call" | "result",
	theme: Theme,
	state: RoundedToolState | undefined,
	outputPad: number | undefined,
): Component {
	const pad = Number.isFinite(outputPad) ? Math.min(3, Math.max(0, Math.floor(outputPad ?? 1))) : 1;
	return {
		invalidate() {
			inner.invalidate();
		},
		render(rawWidth: number) {
			const width = safeWidth(rawWidth);
			if (!width) return [];
			const innerWidth = width - 2 - pad * 2;
			if (!state || innerWidth < 1) return inner.render(width);
			const token = bgTokenFor(state);
			const open = bgOpen(theme, token);
			const side = borderText(theme, "│");
			const padding = " ".repeat(pad);
			const rows: string[] = [];
			if (role === "call") {
				rows.push(paint(theme, token, open, borderText(theme, `╭${"─".repeat(width - 2)}╮`)));
			}
			for (const line of inner.render(innerWidth)) {
				const clipped =
					visibleWidth(line) > innerWidth ? truncateToWidth(line, innerWidth, "") : line;
				const missing = innerWidth - visibleWidth(clipped);
				const filled = missing > 0 ? clipped + " ".repeat(missing) : clipped;
				rows.push(paint(theme, token, open, `${side}${padding}${filled}${padding}${side}`));
			}
			if (role === "result" || !state.hasResult) {
				rows.push(paint(theme, token, open, borderText(theme, `╰${"─".repeat(width - 2)}╯`)));
			}
			return rows;
		},
	};
}
