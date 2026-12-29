/**
 * The engines DunneLearn can annotate with.
 *
 * Built in: Claude (API), Gemini (API), Ollama (local). Add-ons add or replace an engine
 * with `registerEngine(factory)` before the core starts; in Python this was the
 * `dunnelearn.engines` entry-point group.
 */

import { ClaudeEngine } from "./claude.ts";
import { GeminiEngine } from "./gemini.ts";
import { OllamaEngine } from "./ollama.ts";
import type { Engine, EngineContext, EngineFactory } from "./base.ts";

export * from "./base.ts";
export { ClaudeEngine, GeminiEngine, OllamaEngine };
export type { ClaudeClient, ClaudeMessage } from "./claude.ts";
export type { GeminiClient, GeminiResponse } from "./gemini.ts";

export const BUILT_IN: readonly EngineFactory[] = [
  (ctx) => new ClaudeEngine(ctx),
  (ctx) => new GeminiEngine(ctx),
  (ctx) => new OllamaEngine(ctx),
];

const plugins: EngineFactory[] = [];

/** Add an engine (a plug-in). One with the name of a built-in replaces it. */
export function registerEngine(factory: EngineFactory): void {
  plugins.push(factory);
}

/** Every available engine by name: built-ins first, then plug-ins (which may replace one). */
export function loadEngines(
  ctx: EngineContext,
  extra: readonly EngineFactory[] = plugins,
  warn: (message: string) => void = console.warn,
): Map<string, Engine> {
  const engines = new Map<string, Engine>();
  for (const factory of BUILT_IN) {
    const engine = factory(ctx);
    engines.set(engine.name, engine);
  }
  for (const factory of extra) {
    try {
      const engine = factory(ctx);
      engines.set(engine.name, engine);
    } catch (exc) {
      // A broken plug-in must not stop the reader from starting.
      warn(`Could not load an engine plug-in: ${(exc as Error).message}`);
    }
  }
  return engines;
}
