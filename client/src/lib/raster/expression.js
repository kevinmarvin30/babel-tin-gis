/** Raster Calculator: a small recursive-descent parser. No eval, so typed text can never run as code. */
const FUNCS = {
  abs: [1, Math.abs], sqrt: [1, (a) => (a < 0 ? NaN : Math.sqrt(a))], ln: [1, (a) => (a <= 0 ? NaN : Math.log(a))],
  log10: [1, (a) => (a <= 0 ? NaN : Math.log10(a))], exp: [1, Math.exp], round: [1, Math.round], int: [1, Math.trunc],
  min: [2, Math.min], max: [2, Math.max], pow: [2, Math.pow],
};
export const CALC_FUNCTIONS = [...Object.keys(FUNCS), 'con', 'isnull'];
const TOKEN = /\s*(?:(\d+\.?\d*(?:e[-+]?\d+)?|\.\d+(?:e[-+]?\d+)?)|([A-Za-z_]\w*)|(<=|>=|==|!=|&&|\|\||[-+*/^()<>!,%]))/iy;

function tokenize(src) {
  const out = []; let pos = 0; const s = src.trimEnd();
  while (pos < s.length) {
    TOKEN.lastIndex = pos; const m = TOKEN.exec(s);
    if (!m) throw new Error(`Unexpected character "${s.slice(pos).trim()[0]}" in the expression.`);
    out.push(m[1] !== undefined ? { t: 'num', v: Number(m[1]) } : m[2] ? { t: 'id', v: m[2] } : { t: 'op', v: m[3] });
    pos = TOKEN.lastIndex;
  }
  return out;
}

/** Comparisons and logic yield 1/0, and NaN (NoData) if any operand is NaN. */
const guard = (f) => (a, b) => (a !== a || b !== b ? NaN : f(a, b) ? 1 : 0);
const BIN = {
  '||': [1, guard((a, b) => a || b)], '&&': [2, guard((a, b) => a && b)],
  '==': [3, guard((a, b) => a === b)], '!=': [3, guard((a, b) => a !== b)],
  '<': [4, guard((a, b) => a < b)], '>': [4, guard((a, b) => a > b)], '<=': [4, guard((a, b) => a <= b)], '>=': [4, guard((a, b) => a >= b)],
  '+': [5, (a, b) => a + b], '-': [5, (a, b) => a - b], '*': [6, (a, b) => a * b],
  '/': [6, (a, b) => (b === 0 ? NaN : a / b)], '%': [6, (a, b) => (b === 0 ? NaN : a % b)],
};

/** Compile to a function of the variables array, ordered as `names`. */
export function compileExpression(src, names) {
  const tk = tokenize(src); let i = 0; const used = new Set();
  if (!tk.length) throw new Error('Type an expression, for example (B - A) / (B + A).');
  const isOp = (v) => tk[i]?.t === 'op' && tk[i].v === v;
  const expect = (v) => { if (!isOp(v)) throw new Error(`Expected "${v}" ${tk[i] ? `before "${tk[i].v}"` : 'at the end'}.`); i++; };

  function binary(minPrec) {
    let left = unary();
    while (tk[i]?.t === 'op' && BIN[tk[i].v] && BIN[tk[i].v][0] >= minPrec) {
      const [prec, f] = BIN[tk[i].v]; i++;
      const l = left; const r = binary(prec + 1);
      left = (v) => f(l(v), r(v));
    }
    return left;
  }
  function unary() {
    if (isOp('-')) { i++; const a = unary(); return (v) => -a(v); }
    if (isOp('+')) { i++; return unary(); }
    if (isOp('!')) { i++; const a = unary(); return (v) => { const x = a(v); return x !== x ? NaN : x ? 0 : 1; }; }
    return power();
  }
  function power() {
    const base = primary();
    if (isOp('^')) { i++; const e = unary(); return (v) => base(v) ** e(v); }
    return base;
  }
  function call(name) {
    i++; const args = [];
    if (!isOp(')')) { args.push(binary(0)); while (isOp(',')) { i++; args.push(binary(0)); } }
    expect(')');
    const fn = name.toLowerCase(); const [a, b, c] = args;
    const need = (n) => { if (args.length !== n) throw new Error(`${fn}() takes ${n} value(s), but ${args.length} given.`); };
    if (fn === 'con') { need(3); return (v) => { const x = a(v); return x !== x ? NaN : x ? b(v) : c(v); }; }
    if (fn === 'isnull') { need(1); return (v) => { const x = a(v); return x !== x ? 1 : 0; }; }
    if (!Object.hasOwn(FUNCS, fn)) throw new Error(`Unknown function "${name}". Available: ${CALC_FUNCTIONS.join(', ')}.`);
    const [n, f] = FUNCS[fn]; need(n);
    return n === 1 ? (v) => f(a(v)) : (v) => f(a(v), b(v));
  }
  function primary() {
    const t = tk[i++];
    if (!t) throw new Error('The expression ends too early.');
    if (t.t === 'num') return () => t.v;
    if (t.t === 'op') {
      if (t.v !== '(') throw new Error(`Unexpected "${t.v}".`);
      const e = binary(0); expect(')'); return e;
    }
    if (isOp('(')) return call(t.v);
    const idx = names.findIndex((n) => n.toLowerCase() === t.v.toLowerCase());
    if (idx < 0) throw new Error(`Unknown raster "${t.v}". Available: ${names.join(', ')}.`);
    used.add(idx); return (v) => v[idx];
  }
  const fn = binary(0);
  if (i < tk.length) throw new Error(`Unexpected "${tk[i].v}".`);
  if (!used.size) throw new Error(`Use at least one raster in the expression: ${names.join(', ')}.`);
  return fn;
}
