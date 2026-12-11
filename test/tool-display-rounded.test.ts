import type { Theme } from "@earendil-works/pi-coding-agent";
import { visibleWidth } from "@earendil-works/pi-tui";
import { describe, expect, it } from "vitest";
import { normalizeToolDisplayConfig } from "../extensions/zentui/tool-display/presets.js";
import {
	createToolDisplayRenderers,
	type ToolDisplayRenderContext,
} from "../extensions/zentui/tool-display/renderers.js";
import { toolRenderContextDefaults } from "./tool-display-context-fixture.js";

// Rounded self-shell tool cards: coloured tool backgrounds kept, corners rounded.

const theme = {
	fg: (token: string, text: string) => {
		const code =
			token === "success"
				? "38;5;46"
				: token === "error"
					? "38;5;196"
					: token === "muted"
						? "38;5;244"
						: "38;5;99";
		return `\x1b[${code}m${text}\x1b[39m`;
	},
	bold: (text: string) => text,
	bg: (token: string, text: string) => {
		const code =
			token === "toolErrorBg" ? "48;5;196" : token === "toolPendingBg" ? "48;5;240" : "48;5;200";
		return `\x1b[${code}m${text}\x1b[0m`;
	},
} as unknown as Theme;

function context(args: { [key: string]: unknown } = {}): ToolDisplayRenderContext {
	return {
		...toolRenderContextDefaults,
		args,
		cwd: "/sandbox",
		toolCallId: "live",
		state: {},
		argsComplete: true,
		executionStarted: true,
		expanded: false,
		isPartial: false,
		isError: false,
		showImages: false,
		lastComponent: undefined,
		invalidate() {},
	};
}

const plain = (lines: readonly string[] | undefined) =>
	(lines ?? []).map((line) => line.replace(/\x1b\[[0-9;]*m/g, "").trimEnd());

function bashRenderer(roundedCorners: boolean) {
	const config = normalizeToolDisplayConfig({
		enabled: true,
		bashOutputMode: "auto",
		bashCollapsedLines: 2,
		roundedCorners,
	});
	return createToolDisplayRenderers("bash", () => config);
}

function renderCallAndResult(
	renderer: ReturnType<typeof bashRenderer>,
	ctx: ToolDisplayRenderContext,
	text: string,
	options: { isPartial?: boolean; isError?: boolean } = {},
) {
	const call = renderer.renderCall?.({ command: "seq 1 3" }, theme, ctx);
	const result = renderer.renderResult?.(
		{ content: [{ type: "text", text }], details: undefined },
		{ expanded: false, isPartial: options.isPartial ?? false },
		theme,
		{ ...ctx, isError: options.isError ?? false },
	);
	return { call, result };
}

describe("rounded tool corners", () => {
	it("uses the self shell and wraps call+result in one rounded coloured box", () => {
		const renderer = bashRenderer(true);
		expect(renderer.renderShell).toBe("self");
		const ctx = context({ command: "seq 1 3" });
		const { call, result } = renderCallAndResult(renderer, ctx, "1\n2\n3");
		const callLines = plain(call?.render(40));
		const resultLines = plain(result?.render(40));
		expect(callLines[0]).toMatch(/^▟─+▙$/);
		expect(callLines.some((line) => line.startsWith("▜"))).toBe(false);
		expect(callLines.slice(1).every((line) => line.startsWith("│"))).toBe(true);
		const allPlain = [...callLines, ...resultLines].join("\n");
		expect(allPlain).toContain("│");
		expect(allPlain).toContain("─");
		expect(resultLines[resultLines.length - 2]).toMatch(/^▜─+▛$/);
		// One blank row trails a finished result (spacing before following text).
		expect(resultLines[resultLines.length - 1]).toBe("");
		expect(resultLines.slice(0, -2).every((line) => line.endsWith("│"))).toBe(true);
		const rawCall = call?.render(40) ?? [];
		const rawResult = result?.render(40) ?? [];
		for (const line of [...rawCall, ...rawResult]) if (line) expect(visibleWidth(line)).toBe(40);
		// Success background is kept (48;5;200 in the stub theme).
		const raw = [...rawCall, ...rawResult].join("\n");
		expect(raw).toContain("48;5;200");
		// Walls/runs use the state foreground (success green here); corners
		// are quadrant blocks in the fill colour on the default background.
		expect(raw).toContain("\x1b[38;5;46m│");
		expect(raw).toContain("\x1b[49m\x1b[38;5;200m▟");
		expect(raw).toContain("▛");
	});

	it("closes the box on the call component while no result has been marked", () => {
		const renderer = bashRenderer(true);
		const ctx = context({ command: "seq 1 3" });
		const call = renderer.renderCall?.({ command: "seq 1 3" }, theme, ctx);
		const lines = plain(call?.render(40));
		expect(lines[0]).toMatch(/^▟/);
		expect(lines[lines.length - 1]).toMatch(/^▜─+▛$/);
	});

	it("paints pending background while partial and error background on failure", () => {
		const renderer = bashRenderer(true);
		const pendingCtx = context({ command: "seq 1 3" });
		const pending = renderCallAndResult(renderer, pendingCtx, "a\nb\nc\nd", {
			isPartial: true,
		});
		expect((pending.result?.render(40) ?? []).join("\n")).toContain("48;5;240");
		const errorCtx = context({ command: "seq 1 3" });
		const failed = renderCallAndResult(renderer, errorCtx, "boom\n", { isError: true });
		expect((failed.result?.render(40) ?? []).join("\n")).toContain("48;5;196");
	});

	it("leaves the default shell and unframed rows untouched when disabled", () => {
		const renderer = bashRenderer(false);
		expect(renderer.renderShell).toBe("default");
		const ctx = context({ command: "seq 1 3" });
		const { call, result } = renderCallAndResult(renderer, ctx, "1\n2\n3");
		const all = plain([...(call?.render(40) ?? []), ...(result?.render(40) ?? [])]).join("\n");
		expect(all).not.toContain("╭");
		expect(all).not.toContain("│");
	});

	it("normalizes roundedCorners as opt-in boolean only", () => {
		expect(normalizeToolDisplayConfig({}).roundedCorners).toBe(false);
		expect(normalizeToolDisplayConfig({ roundedCorners: true }).roundedCorners).toBe(true);
		expect(normalizeToolDisplayConfig({ roundedCorners: "yes" }).roundedCorners).toBe(false);
	});
});
