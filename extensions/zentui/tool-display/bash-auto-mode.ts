/* Bash `auto` output mode adapted from `@xzzpig/pi-tool-display` 0.2.0.
 * MIT License
 *
 * Copyright (c) 2026 xzzpig contributors, and MasuRii (pi-tool-display)
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
import type { ToolDisplayConfig } from "./types.ts";

/**
 * Bash output mode `auto`: streams a live tail preview while a command is
 * running and collapses to the summary line count once it finishes.
 *
 * Implemented as a config normalizer so the mode dispatch in
 * `renderBashDisplayResult` needs no further seams: while running (or on
 * error) `auto` resolves to `opencode` with a forced `tail` live preview,
 * and after a successful completion it resolves to `summary`. Run it before
 * the partial/error branches consume the config.
 */
export function resolveBashAutoOutputMode<T extends ToolDisplayConfig>(
	config: T,
	options: { isPartial: boolean },
	isError: boolean,
): T {
	if (config.bashOutputMode !== "auto") {
		return config;
	}
	return {
		...config,
		bashOutputMode: options.isPartial || isError ? "opencode" : "summary",
		bashLivePreviewMode: "tail",
	} as T;
}
