import type { Theme } from "@earendil-works/pi-coding-agent";
import { describe, expect, it } from "vitest";
import { resolveBashAutoOutputMode } from "../extensions/zentui/tool-display/bash-auto-mode.js";
import { normalizeToolDisplayConfig } from "../extensions/zentui/tool-display/presets.js";
import {
	createToolDisplayRenderers,
	type ToolDisplayRenderContext,
} from "../extensions/zentui/tool-display/renderers.js";
import type { ToolDisplayConfig } from "../extensions/zentui/tool-display/types.js";
import { toolRenderContextDefaults } from "./tool-display-context-fixture.js";

// Adapted from `@xzzpig/pi-tool-display` tests/bash-auto-mode.test.ts (MIT).

const theme = {
	fg: (_token: string, text: string) => text,
	bold: (text: string) => text,
} as Theme;

function context(args: Record<string, unknown> = {}): ToolDisplayRenderContext {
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
	(lines ?? [])
		.map((line) => line.replace(/\x1b\[[0-9;]*m/g, "").trimEnd())
		.join("\n")
		.trim();

function renderBash(
	config: ToolDisplayConfig,
	text: string,
	options: { expanded?: boolean; isPartial?: boolean; isError?: boolean } = {},
): string {
	const renderer = createToolDisplayRenderers("bash", () => config);
	const ctx = context();
	return plain(
		renderer
			.renderResult?.(
				{ content: [{ type: "text", text }], details: undefined },
				{ expanded: options.expanded ?? false, isPartial: options.isPartial ?? false },
				theme,
				{ ...ctx, isError: options.isError ?? false },
			)
			.render(80),
	);
}

const auto = (patch: Record<string, unknown> = {}) =>
	normalizeToolDisplayConfig({ enabled: true, bashOutputMode: "auto", ...patch });

describe("resolveBashAutoOutputMode", () => {
	it("leaves non-auto configs untouched", () => {
		const config = normalizeToolDisplayConfig({ bashOutputMode: "summary" });
		expect(resolveBashAutoOutputMode(config, { isPartial: true }, false)).toBe(config);
		expect(resolveBashAutoOutputMode(config, { isPartial: false }, true)).toBe(config);
	});

	it("copies instead of mutating the auto config", () => {
		const config = auto({ bashLivePreviewMode: "head" });
		const resolved = resolveBashAutoOutputMode(config, { isPartial: true }, false);
		expect(config.bashOutputMode).toBe("auto");
		expect(config.bashLivePreviewMode).toBe("head");
		expect(resolved.bashOutputMode).toBe("opencode");
		expect(resolved.bashLivePreviewMode).toBe("tail");
		expect(resolved).not.toBe(config);
	});

	it("maps auto to opencode while running/on error and summary when done", () => {
		expect(resolveBashAutoOutputMode(auto(), { isPartial: true }, false).bashOutputMode).toBe(
			"opencode",
		);
		expect(resolveBashAutoOutputMode(auto(), { isPartial: false }, true).bashOutputMode).toBe(
			"opencode",
		);
		expect(resolveBashAutoOutputMode(auto(), { isPartial: false }, false).bashOutputMode).toBe(
			"summary",
		);
	});
});

describe("bash auto output mode", () => {
	it("streams a live tail preview using bashCollapsedLines even when head is configured", () => {
		const config = auto({ bashCollapsedLines: 1, previewLines: 4, bashLivePreviewMode: "head" });
		expect(renderBash(config, "alpha\nbeta\ngamma\n", { isPartial: true })).toBe(
			"gamma\n... (2 earlier lines • Ctrl+O to expand)",
		);
	});

	it("collapses to the summary line count after completion and expands fully", () => {
		const config = auto({ bashCollapsedLines: 1 });
		expect(renderBash(config, "alpha\nbeta\ngamma\n")).toBe(
			"↳ 3 lines returned • Ctrl+O to expand",
		);
		expect(renderBash(config, "alpha\nbeta\ngamma\n", { expanded: true })).toBe(
			"alpha\nbeta\ngamma",
		);
	});

	it("hides the live preview when bashCollapsedLines is 0 but still summarizes completion", () => {
		const config = auto({ bashCollapsedLines: 0 });
		expect(renderBash(config, "alpha\nbeta\ngamma\n", { isPartial: true })).toBe("");
		expect(renderBash(config, "alpha\nbeta\ngamma\n")).toBe(
			"↳ 3 lines returned • Ctrl+O to expand",
		);
	});

	it("renders failures with the opencode collapse budget", () => {
		const config = auto({ bashCollapsedLines: 1, previewLines: 4 });
		expect(
			renderBash(config, "npm ERR! missing script: test\nSee npm help run-script\n", {
				isError: true,
			}),
		).toBe("↳ command failed\nnpm ERR! missing script: test\n... (1 more line • Ctrl+O to expand)");
	});

	it("tail live preview also applies to opencode mode when explicitly configured", () => {
		const config = normalizeToolDisplayConfig({
			enabled: true,
			bashOutputMode: "opencode",
			bashCollapsedLines: 1,
			bashLivePreviewMode: "tail",
		});
		expect(renderBash(config, "alpha\nbeta\ngamma\n", { isPartial: true })).toBe(
			"gamma\n... (2 earlier lines • Ctrl+O to expand)",
		);
		// Completed output still previews from the head, unchanged.
		expect(renderBash(config, "alpha\nbeta\ngamma\n")).toBe(
			"alpha\n... (2 more lines • Ctrl+O to expand)",
		);
	});
});

describe("bash auto config normalization", () => {
	it("keeps the auto bash output mode and defaults the live preview to head", () => {
		expect(normalizeToolDisplayConfig({ bashOutputMode: "auto" }).bashOutputMode).toBe("auto");
		expect(normalizeToolDisplayConfig({}).bashOutputMode).toBe("opencode");
		expect(normalizeToolDisplayConfig({}).bashLivePreviewMode).toBe("head");
		expect(normalizeToolDisplayConfig({ bashLivePreviewMode: "tail" }).bashLivePreviewMode).toBe(
			"tail",
		);
		expect(normalizeToolDisplayConfig({ bashLivePreviewMode: "bogus" }).bashLivePreviewMode).toBe(
			"head",
		);
	});
});
