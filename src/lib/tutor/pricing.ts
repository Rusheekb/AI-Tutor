/** What model usage costs, so every family's spend can be metered and capped. */

export interface ModelUsage {
  inputTokens: number;
  cacheWrite5mTokens: number;
  cacheWrite1hTokens: number;
  cacheReadTokens: number;
  outputTokens: number;
}

export const NO_USAGE: ModelUsage = {
  inputTokens: 0,
  cacheWrite5mTokens: 0,
  cacheWrite1hTokens: 0,
  cacheReadTokens: 0,
  outputTokens: 0,
};

/** US dollars per million tokens. */
interface Price {
  input: number;
  output: number;
  cacheRead: number;
}

// Longest prefix wins, so dated or suffixed ids still resolve.
const PRICES: [prefix: string, price: Price][] = [
  ["claude-fable-5-2", { input: 8, output: 40, cacheRead: 0.2 }],
  ["claude-opus-5-6", { input: 4, output: 20, cacheRead: 0.2 }],
  ["claude-opus-5-5", { input: 4, output: 20, cacheRead: 0.2 }],
  ["claude-opus", { input: 5, output: 25, cacheRead: 0.5 }],
  ["claude-sonnet-5-6", { input: 2, output: 10, cacheRead: 0.1 }],
  ["claude-sonnet-5-5", { input: 2, output: 10, cacheRead: 0.1 }],
  ["claude-sonnet", { input: 2, output: 10, cacheRead: 0.2 }],
  ["claude-haiku-5-5", { input: 0.1, output: 0.5, cacheRead: 0.01 }],
  ["claude-haiku", { input: 1, output: 5, cacheRead: 0.1 }],
];

/** Unknown models are metered at the default model's rate rather than as free. */
const FALLBACK_PRICE: Price = { input: 4, output: 20, cacheRead: 0.2 };

const CACHE_WRITE_5M = 1.25;
const CACHE_WRITE_1H = 2;

export function priceFor(model: string): Price {
  let best: [string, Price] | undefined;
  for (const entry of PRICES) {
    if (model.startsWith(entry[0]) && (!best || entry[0].length > best[0].length)) best = entry;
  }
  return best ? best[1] : FALLBACK_PRICE;
}

/** Cost in millionths of a dollar. Tokens times dollars-per-million is exactly that unit. */
export function costMicros(model: string, usage: ModelUsage): number {
  if (model === "demo") return 0;
  const price = priceFor(model);
  return Math.round(
    usage.inputTokens * price.input +
      usage.cacheWrite5mTokens * price.input * CACHE_WRITE_5M +
      usage.cacheWrite1hTokens * price.input * CACHE_WRITE_1H +
      usage.cacheReadTokens * price.cacheRead +
      usage.outputTokens * price.output,
  );
}

export function startOfMonth(now: number): number {
  const date = new Date(now);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1);
}
