/* The verifier's core type/scope invariants (src/hir/verify.ts) had no direct unit tests before
 * this file — STA4003 (assignment before declaration), STA4004 (assignment type mismatch) and
 * STA4020 (missing HType) were reachable only by accident, through whatever golden fixture or
 * decision test happened to trip them. STA4004 in particular is not a hypothetical: it was a real
 * bug in this project's history (a `+=` fold that hardcoded H_NUMBER instead of inferring the
 * fold's actual result type), caught by this exact check — see plan-notes 46. Nothing here is
 * control-flow-specific; tests/unit/control-flow.test.ts covers STA4029/STA4040 instead. */

import { strict as assert } from 'node:assert';
import { test } from 'vitest';
import type {
  Declaration,
  Expression,
  MatchField,
  RegExpField,
} from '../../compiler/src/hir/nodes.ts';
import type { HType } from '../../compiler/src/hir/types.ts';
import { H_BOOLEAN, H_NUMBER, H_STRING, hPromise, hUnknown } from '../../compiler/src/hir/types.ts';
import { verifyHir } from '../../compiler/src/hir/verify.ts';
import {
  assign,
  decl,
  gateCodes,
  makeModule,
  num,
  span,
  str,
  verifiedStatements,
} from './helpers.ts';

test('a well-typed declaration followed by a matching assignment verifies clean', () => {
  const problems = verifyHir(makeModule([decl('x', num(1)), assign('x', num(2))]));
  assert.deepEqual(problems, []);
});

test('a dynamic Promise read only admits constructor with an unknown result', () => {
  const target: Expression = {
    kind: 'promise-static',
    method: 'resolve',
    arg: num(1),
    type: hPromise(H_NUMBER),
    span: span(1),
  };
  const check = (field: string, type: HType) => {
    const read: Expression = { kind: 'dyn-field-access', target, field, type, span: span(1) };
    return verifyHir(makeModule([decl('result', read, 'const', type)])).map((p) => p.code);
  };
  assert.deepEqual(check('constructor', hUnknown(false)), []);
  assert.deepEqual(check('then', hUnknown(false)), ['STA4059']);
  assert.deepEqual(check('constructor', H_NUMBER), ['STA4059']);
});

test('assigning to an identifier with no prior declaration is STA4003, not a crash', () => {
  const problems = verifyHir(makeModule([assign('y', num(1))]));
  assert.equal(problems.length, 1);
  assert.equal(problems[0]?.code, 'STA4003');
});

test('assigning a value whose type disagrees with the binding is STA4004', () => {
  // `let x: number = 1;` followed by `x = "hi"` -- a mismatch no runtime coercion should paper
  // over, since HIR values are already-typed by the time the verifier sees them.
  const problems = verifyHir(makeModule([decl('x', num(1)), assign('x', str('hi'))]));
  assert.equal(problems.length, 1);
  assert.equal(problems[0]?.code, 'STA4004');
});

test('a statement with no HType at all is STA4020, caught before anything reads its type', () => {
  const untyped: Declaration = {
    kind: 'declaration',
    type: undefined as unknown as HType,
    span: { start: 0, length: 0, line: 1 },
    name: 'x',
    declKind: 'let',
    value: num(1),
  };
  const problems = verifyHir(makeModule([untyped]));
  assert.equal(problems.length, 1);
  assert.equal(problems[0]?.code, 'STA4020');
});

/* plan.md §9 Task 6.28: a binding is in scope during its own initializer, but only a function
 * there may read it -- the read runs when the function is called, after the binding exists. */

test('an initializer whose closure reads its own binding verifies clean', () => {
  verifiedStatements(
    [
      'const g = (n: number): number => (n <= 0 ? 0 : 1 + g(n - 1));',
      'const walk = function (n: number): number { return n <= 0 ? 0 : walk(n - 1); };',
      'function main(): number {',
      '  const k = (n: number): number => (n <= 0 ? 0 : k(n - 1));',
      '  return k(4);',
      '}',
      'let h = (n: number): number => (n <= 0 ? 0 : 1 + h(n - 1));',
      'const o = { f: (n: number): number => (n <= 0 ? 0 : 1 + o.f(n - 1)) };',
      'console.log(g(1), walk(1), main(), h(1), o.f(1));',
    ].join('\n'),
  );
});

test('an initializer that reads its own binding outside any function is still STA4002', () => {
  const self: Expression = { kind: 'identifier', type: H_NUMBER, span: span(1), name: 'x' };
  const problems = verifyHir(makeModule([decl('x', self)]));
  assert.deepEqual(
    problems.map((p) => p.code),
    ['STA4002'],
  );
});

test('a closure that may run during its own initializer is refused at the gate', () => {
  for (const [mode, source] of [
    ['ts', 'const call = (cb: () => number): number => cb();\nconst y: number = call(() => y);'],
    ['js', 'const call = (cb) => cb();\nconst y = call(() => y);'],
    ['ts', "const z: string = '' + { toString(): string { return z; } };"],
  ] as const) {
    assert.deepEqual(gateCodes(source, mode), ['STA1214'], source);
  }
  assert.deepEqual(gateCodes('const o = { f: (): number => o.g, g: 1 };'), []);
});

/* STA4056: a boundary check that cannot fail is a lowering bug. A concrete value of ANOTHER type
 * is the js-mode edge where the checker's 2322 was suppressed against an annotated `.ts` binding
 * (plan-notes 301): that check is the one thing standing between a string and a `number` slot. */

function boundaryCheck(value: Expression, type: HType): Expression {
  return { kind: 'boundary-check', type, span: span(1), value, where: 'main.ts:1:1' };
}

test('a boundary check on a value that already has the checked type is STA4056', () => {
  const problems = verifyHir(makeModule([decl('x', boundaryCheck(num(1), H_NUMBER))]));
  assert.equal(problems.length, 1);
  assert.equal(problems[0]?.code, 'STA4056');
});

test('a boundary check on a concrete value of another type verifies clean', () => {
  const problems = verifyHir(makeModule([decl('x', boundaryCheck(str('10'), H_NUMBER))]));
  assert.deepEqual(problems, []);
});

/* Task 4.1's match reads (STA4089). Both halves of the node's contract are checkable and neither
 * is reachable from source: the gate proves the receiver with the CHECKER before the lowering ever
 * builds one, so a bad node here means the lowering built it from something that is not a match. */

function matchRead(field: MatchField, target: Expression, type: HType): Expression {
  return { kind: 'match-read', type, span: span(1), field, target };
}

/** An expression standing in for `re.exec(s)`: a match or null, which the HIR calls Unknown. An
 * indexed read is the shortest Unknown-typed expression the verifier accepts on its own -- under
 * `noUncheckedIndexedAccess` that IS its type -- so the test needs no binding in scope. */
function matchTarget(): Expression {
  return {
    kind: 'index-access',
    type: hUnknown(false),
    span: span(1),
    target: {
      kind: 'array-literal',
      type: { kind: 'array', element: H_STRING },
      span: span(1),
      elements: [],
    },
    index: num(0),
  };
}

test('a match read off an Unknown receiver, typed by its field, verifies clean', () => {
  assert.deepEqual(
    verifyHir(
      makeModule([
        decl('a', matchRead('index', matchTarget(), H_NUMBER)),
        decl('b', matchRead('length', matchTarget(), H_NUMBER)),
        decl('c', matchRead('input', matchTarget(), H_STRING)),
        decl('d', matchRead('groups', matchTarget(), hUnknown(false))),
      ]),
    ),
    [],
  );
});

test('a match read whose receiver is concretely typed is STA4089', () => {
  // A match-or-null cannot be an array: a node claiming one means the lowering built this read
  // from a value the checker never proved was a match.
  const target: Expression = {
    kind: 'array-literal',
    type: { kind: 'array', element: H_STRING },
    span: span(1),
    elements: [],
  };
  const problems = verifyHir(makeModule([decl('a', matchRead('index', target, H_NUMBER))]));
  assert.equal(problems.length, 1);
  assert.equal(problems[0]?.code, 'STA4089');
});

test('a match read whose result type is not the field’s is STA4089', () => {
  // `index` is a number the RUNTIME produced -- there is no annotation here to be wrong about, so
  // a string result is a lowering bug rather than a program making a claim.
  const problems = verifyHir(makeModule([decl('a', matchRead('index', matchTarget(), H_STRING))]));
  assert.equal(problems.length, 1);
  assert.equal(problems[0]?.code, 'STA4089');
});

/* Task 4.2's RegExp field reads (STA4090) -- the mirror of the above with the receiver pinned the
 * other way. A regexp IS concretely typed, and `jsrt_regexp_source` and friends dereference a
 * `JSRTRegExp` without asking, so a wrong receiver kind here is a wrong dereference. */

function regexpRead(field: RegExpField, target: Expression, type: HType): Expression {
  return { kind: 'regexp-read', type, span: span(1), field, target };
}

function regexpTarget(): Expression {
  return {
    kind: 'regexp-literal',
    type: { kind: 'regexp' },
    span: span(1),
    source: 'a',
    flags: '',
  };
}

test('a regexp read off a regexp receiver, typed by its field, verifies clean', () => {
  assert.deepEqual(
    verifyHir(
      makeModule([
        decl('a', regexpRead('source', regexpTarget(), H_STRING)),
        decl('b', regexpRead('flags', regexpTarget(), H_STRING)),
        decl('c', regexpRead('lastIndex', regexpTarget(), H_NUMBER)),
        decl('d', regexpRead('global', regexpTarget(), H_BOOLEAN)),
      ]),
    ),
    [],
  );
});

test('a regexp read whose receiver is not a regexp is STA4090', () => {
  const problems = verifyHir(makeModule([decl('a', regexpRead('source', str('x'), H_STRING))]));
  assert.equal(problems.length, 1);
  assert.equal(problems[0]?.code, 'STA4090');
});

test('a regexp read whose result type is not the field’s is STA4090', () => {
  // `global` is a bit test: there is no annotation here to be wrong about, so a number result is a
  // lowering bug rather than a program making a claim.
  const problems = verifyHir(
    makeModule([decl('a', regexpRead('global', regexpTarget(), H_NUMBER))]),
  );
  assert.equal(problems.length, 1);
  assert.equal(problems[0]?.code, 'STA4090');
});
