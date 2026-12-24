/**
 * Exact arithmetic for the tutor's `calculate` tool.
 *
 * A tutor must never tell a child a right answer is wrong. Language models
 * occasionally slip on arithmetic, so before judging an answer the tutor can
 * check it here, in exact fractions, with no floating point and no `eval`.
 *
 * Grammar: + - * / ^ with parentheses, unary minus, integers, decimals,
 * percentages (`15%`), and `×`, `÷`, `−`, `:` as aliases. Mixed numbers are
 * written with a plus sign: `2 + 3/4`.
 */

export class CalculationError extends Error {}

function gcd(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) [x, y] = [y, x % y];
  return x;
}

export class Rational {
  readonly n: bigint;
  readonly d: bigint;

  constructor(numerator: bigint, denominator: bigint = 1n) {
    if (denominator === 0n) throw new CalculationError("Division by zero");
    const sign = denominator < 0n ? -1n : 1n;
    const divisor = gcd(numerator, denominator) || 1n;
    this.n = (sign * numerator) / divisor;
    this.d = (sign * denominator) / divisor;
  }

  add(other: Rational): Rational {
    return new Rational(this.n * other.d + other.n * this.d, this.d * other.d);
  }

  subtract(other: Rational): Rational {
    return new Rational(this.n * other.d - other.n * this.d, this.d * other.d);
  }

  multiply(other: Rational): Rational {
    return new Rational(this.n * other.n, this.d * other.d);
  }

  divide(other: Rational): Rational {
    if (other.n === 0n) throw new CalculationError("Division by zero");
    return new Rational(this.n * other.d, this.d * other.n);
  }

  power(exponent: Rational): Rational {
    if (exponent.d !== 1n) throw new CalculationError("Only whole-number exponents are supported");
    const e = exponent.n < 0n ? -exponent.n : exponent.n;
    if (e > 64n) throw new CalculationError("Exponent too large");
    if (exponent.n < 0n && this.n === 0n) throw new CalculationError("Division by zero");
    const bits = BigInt(Math.max(this.n.toString(16).length, this.d.toString(16).length) * 4);
    if (bits * e > 20_000n) throw new CalculationError("Result too large");
    const raised = new Rational(this.n ** e, this.d ** e);
    return exponent.n < 0n ? new Rational(raised.d, raised.n) : raised;
  }

  get isInteger(): boolean {
    return this.d === 1n;
  }

  toFractionString(): string {
    return this.isInteger ? this.n.toString() : `${this.n}/${this.d}`;
  }

  /** `7/4` as `1 3/4`; null when the value is a whole number or a proper fraction. */
  toMixedString(): string | null {
    const magnitude = this.n < 0n ? -this.n : this.n;
    if (this.isInteger || magnitude < this.d) return null;
    const whole = magnitude / this.d;
    const rest = magnitude % this.d;
    return `${this.n < 0n ? "-" : ""}${whole} ${rest}/${this.d}`;
  }

  /** Decimal expansion to `places` digits, flagged when it does not terminate there. */
  toDecimal(places = 10): { text: string; exact: boolean } {
    const negative = this.n < 0n;
    const magnitude = negative ? -this.n : this.n;
    const whole = magnitude / this.d;
    let rest = magnitude % this.d;
    let digits = "";
    while (rest !== 0n && digits.length < places) {
      rest *= 10n;
      digits += (rest / this.d).toString();
      rest %= this.d;
    }
    const body = digits.length > 0 ? `${whole}.${digits}` : whole.toString();
    return { text: `${negative ? "-" : ""}${body}`, exact: rest === 0n };
  }
}

type Token = { type: "number"; value: Rational } | { type: "op"; value: string };

const ALIASES: Record<string, string> = { "×": "*", "·": "*", x: "*", X: "*", "÷": "/", ":": "/", "−": "-", "–": "-" };

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    const raw = input[i]!;
    if (/\s/.test(raw)) {
      i += 1;
      continue;
    }
    const char = ALIASES[raw] ?? raw;
    if (/[0-9.]/.test(char)) {
      let end = i;
      while (end < input.length && /[0-9.]/.test(input[end]!)) end += 1;
      const text = input.slice(i, end);
      if (!/^(\d+\.?\d*|\.\d+)$/.test(text)) throw new CalculationError(`Not a number: ${text}`);
      const [whole = "", fraction = ""] = text.split(".");
      let value = new Rational(BigInt((whole || "0") + fraction), 10n ** BigInt(fraction.length));
      if (input[end] === "%") {
        value = value.divide(new Rational(100n));
        end += 1;
      }
      tokens.push({ type: "number", value });
      i = end;
      continue;
    }
    if ("+-*/^()".includes(char)) {
      tokens.push({ type: "op", value: char });
      i += 1;
      continue;
    }
    throw new CalculationError(`Unexpected character: ${raw}`);
  }
  return tokens;
}

export function evaluate(expression: string): Rational {
  if (expression.length > 200) throw new CalculationError("Expression too long");
  // 1,250 is one number, not two.
  const tokens = tokenize(expression.replace(/(\d),(?=\d{3}(?!\d))/g, "$1"));
  let position = 0;

  const peek = (): Token | undefined => tokens[position];
  const takeOp = (...values: string[]): string | null => {
    const token = tokens[position];
    if (token?.type === "op" && values.includes(token.value)) {
      position += 1;
      return token.value;
    }
    return null;
  };

  function sum(): Rational {
    let left = product();
    for (let op = takeOp("+", "-"); op; op = takeOp("+", "-")) {
      const right = product();
      left = op === "+" ? left.add(right) : left.subtract(right);
    }
    return left;
  }

  function product(): Rational {
    let left = unary();
    for (;;) {
      const op = takeOp("*", "/");
      if (op) {
        const right = unary();
        left = op === "*" ? left.multiply(right) : left.divide(right);
        continue;
      }
      // Implicit multiplication: 2(3 + 4)
      const next = peek();
      if (next?.type === "op" && next.value === "(") {
        left = left.multiply(unary());
        continue;
      }
      return left;
    }
  }

  function unary(): Rational {
    if (takeOp("-")) return new Rational(0n).subtract(unary());
    if (takeOp("+")) return unary();
    return power();
  }

  function power(): Rational {
    const base = atom();
    if (takeOp("^")) return base.power(unary());
    return base;
  }

  function atom(): Rational {
    const token = peek();
    if (!token) throw new CalculationError("Expression ended early");
    if (token.type === "number") {
      position += 1;
      return token.value;
    }
    if (takeOp("(")) {
      const inner = sum();
      if (!takeOp(")")) throw new CalculationError("Missing closing parenthesis");
      return inner;
    }
    throw new CalculationError(`Unexpected "${token.value}"`);
  }

  const result = sum();
  if (position < tokens.length) throw new CalculationError("Could not read the whole expression");
  return result;
}

/** A human- and model-readable answer, in every form a child might give it. */
export function describe(value: Rational): string {
  const decimal = value.toDecimal();
  if (value.isInteger) return value.n.toString();
  const forms = [value.toFractionString()];
  const mixed = value.toMixedString();
  if (mixed) forms.push(mixed);
  forms.push(decimal.exact ? decimal.text : `${decimal.text}… (repeating or long decimal)`);
  return forms.join(" = ");
}
