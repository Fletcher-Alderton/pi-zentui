import type { Theme } from "@earendil-works/pi-coding-agent";
import { type Component, truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import { safeWidth } from "./bounds.ts";

/**
 * Rounded-corner tool cards for the `self` render shell.
 *
 * Pi's default shell wraps call and result in a square `Box` filled with the
 * theme tool background. With `renderShell: "self"` the renderer owns that
 * framing, so this wrapper paints the same background colours itself
 * (pending/error/success, mirroring the host choice) as one filled shape
 * whose corners are rounded: corner cells are filled triangles in the
 * fill colour on the default background, and walls/runs are solid fill cells
 * with no border glyphs. The call component draws the top corners and the
 * result component the bottom corners; both share one host state object,
 * which the result renderer marks before any component renders, so the
 * call component knows whether a result will close the box.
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

type FgToken = "success" | "muted" | "error";

/** Border-glyph foreground matching the fill state (green/red/grey). */
function fgTokenFor(token: BgToken): FgToken {
	if (token === "toolErrorBg") return "error";
	if (token === "toolPendingBg") return "muted";
	return "success";
}

function stateText(theme: Theme, token: BgToken, text: string): string {
	try {
		return theme.fg(fgTokenFor(token), text);
	} catch {
		return text;
	}
}

/** Foreground sequence matching a background open (48;5;n / 48;2;… → 38;…). */
function fgOpenFromBg(open: string): string {
	return open.replace(/\[48([;:])/, "[38$1");
}

/**
 * One corner cell: a three-quadrant block glyph (▟▙▜▛) in the fill colour
 * on the terminal's default background (49m). The cell is filled except
 * the outer quadrant, so the coloured shape's corner notch is a quarter
 * cell instead of a full-cell step — the finest sub-cell rounding the
 * grid can express with widely supported glyphs. Walls and runs keep
 * state-coloured border glyphs over the fill (the standard construction).
 */
function cornerCell(theme: Theme, token: BgToken, open: string, glyph: string): string {
	const fgOpen = fgOpenFromBg(open);
	if (fgOpen && fgOpen !== open) return `\x1b[49m${fgOpen}${glyph}\x1b[0m`;
	return paint(theme, token, open, stateText(theme, token, glyph));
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
			// Border glyphs in the state foreground over the state fill:
			// green outline on success, red on error, muted while pending.
			const wall = paint(theme, token, open, stateText(theme, token, "│"));
			const run = paint(
				theme,
				token,
				open,
				stateText(theme, token, "─".repeat(Math.max(0, width - 2))),
			);
			const padding = " ".repeat(pad);
			const rows: string[] = [];
			if (role === "call") {
				rows.push(
					`${cornerCell(theme, token, open, "▟")}${run}${cornerCell(theme, token, open, "▙")}`,
				);
			}
			for (const line of inner.render(innerWidth)) {
				const clipped =
					visibleWidth(line) > innerWidth ? truncateToWidth(line, innerWidth, "") : line;
				const missing = innerWidth - visibleWidth(clipped);
				const filled = missing > 0 ? clipped + " ".repeat(missing) : clipped;
				rows.push(`${wall}${paint(theme, token, open, `${padding}${filled}${padding}`)}${wall}`);
			}
			if (role === "result" || !state.hasResult) {
				rows.push(
					`${cornerCell(theme, token, open, "▜")}${run}${cornerCell(theme, token, open, "▛")}`,
				);
				// One blank row after a finished result: breathing room before
				// whatever follows (usually the final assistant reply).
				if (role === "result") rows.push("");
			}
			return rows;
		},
	};
}
