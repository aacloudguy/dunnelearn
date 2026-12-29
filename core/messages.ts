/**
 * Messages the interface can translate (Round 5c). An error or status carries a stable
 * `code` and its `params` beside the English text; the UI looks up `err.<code>` in its
 * language files (static/i18n/) and falls back to the English, which the Python app and
 * the logs keep using.
 */

export type MessageParams = Record<string, string | number>;

/** An error with an English message and, when the UI has words for it, a code. */
export class CodedError extends Error {
  code = "";
  params: MessageParams = {};

  constructor(message: string, code = "", params: MessageParams = {}) {
    super(message);
    this.code = code;
    this.params = params;
  }
}

/** The code and params of an error, if it has them (for passing them on). */
export function codeOf(exc: unknown): { code: string; params: MessageParams } {
  return exc instanceof CodedError ? { code: exc.code, params: exc.params } : { code: "", params: {} };
}
