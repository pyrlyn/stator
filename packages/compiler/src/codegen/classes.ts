/* Class objects and descriptors of classes whose evaluation can repeat (docs/VALUE.md §4.26). */

import type { Emitter } from './emitter.ts';
import type { ClassDeclaration, FunctionExpr, StaticProp } from '../hir/nodes.ts';
import { closureMeta, cNameLiteral, descriptorName } from './helpers.ts';

/** The class object a by-name use of `className` reads when each evaluation makes its own. */
export function evaluatedClass(emitter: Emitter, className: string): string | undefined {
  const { valueBinding } = emitter.classAt(className);
  return valueBinding === undefined ? undefined : emitter.slotRef(valueBinding);
}

/** The closure of a member `owner` declares, called with `receiver` as its `this`. A class evaluated
 * here may not be the one that built the receiver, so a member that reads an environment takes it
 * from the receiver's own class. */
export function memberClosure(
  emitter: Emitter,
  owner: string,
  fn: FunctionExpr,
  receiver: string,
): string {
  return emitter.closureValue(
    fn,
    emitter.classAt(owner).valueBinding === undefined
      ? undefined
      : `jsrt_class_env(${receiver}, &_jsrt_class_${String(emitter.classIds.get(owner))})`,
  );
}

/** One evaluation of a class: its class object, stored in the class's own binding. */
export function bindClassExpr(emitter: Emitter, cls: ClassDeclaration, binding: string): string {
  const id = String(emitter.classIds.get(cls.name));
  const base = cls.base === undefined ? undefined : evaluatedClass(emitter, cls.base);
  const { ctor } = cls;
  const args = [
    `&_jsrt_class_${id}`,
    base ?? 'JSRT_UNDEFINED',
    boundMethods(emitter, cls) === undefined ? 'NULL' : `_jsrt_bound_${id}`,
    ctor === undefined ? 'NULL' : `_jsrt_fn_${String(emitter.functionId(ctor.fn))}`,
    ctor === undefined || ctor.implicit === true ? '0' : String(closureMeta(ctor.fn).arity),
    emitter.currentEnv(),
    boundStatics(emitter, cls),
  ];
  return `${emitter.slotRef(binding)} = jsrt_class_bind(${args.join(', ')})`;
}

/** The templates `jsrt_class_bind` closes over an environment, parallel to the method table, or
 * `undefined` when no method of `cls` reads one. */
export function boundMethods(emitter: Emitter, cls: ClassDeclaration): string | undefined {
  if (cls.valueBinding === undefined) {
    return undefined;
  }
  const own = cls.vtable.map((entry) => {
    const method =
      entry.className === cls.name ? cls.methods.find((m) => m.name === entry.name) : undefined;
    return method?.fn.needsEnv === true
      ? `&_jsrt_closure_${String(emitter.functionId(method.fn))}`
      : 'NULL';
  });
  return own.every((entry) => entry === 'NULL') ? undefined : own.join(', ');
}

/** The statics rows of one evaluation: each points at the environment slot or global that holds the
 * member, never at a frame slot, which the class can outlive. */
function boundStatics(emitter: Emitter, cls: ClassDeclaration): string {
  const rows = cls.staticProps.map((row) => {
    const slot = emitter.slotRef(row.binding);
    if (slot.startsWith('JSRT_LOCAL')) {
      throw new Error(`static ${row.binding} of an evaluated class lives in a frame`);
    }
    return staticRow(row, slot);
  });
  return rows.length === 0
    ? 'NULL'
    : `(const JSRTStaticEntry[]){${rows.join(', ')}, ${STATICS_END}}`;
}

/** The C constant each static-member kind emits into its `JSRTStaticEntry` row. */
const STATIC_KINDS: Readonly<Record<StaticProp['kind'], string>> = {
  field: 'JSRT_STATIC_FIELD',
  method: 'JSRT_STATIC_METHOD',
  get: 'JSRT_STATIC_GETTER',
  set: 'JSRT_STATIC_SETTER',
};

export const STATICS_END = '{NULL, NULL, 0}';

export function staticRow(row: StaticProp, slot: string): string {
  return `{${cNameLiteral(row.name)}, &${slot}, ${STATIC_KINDS[row.kind]}}`;
}

/** Class object of a generic class read as a value (`jsrt_class_object_new`, docs/VALUE.md §4.26). */
export function freshClassObjectExpr(emitter: Emitter, className: string): string {
  const cls = emitter.classAt(className);
  const id = String(emitter.classIds.get(className));
  const ctor = cls.ctor;
  const fn = ctor === undefined ? 'NULL' : `_jsrt_fn_${String(emitter.functionId(ctor.fn))}`;
  const arity =
    ctor === undefined || ctor.implicit === true ? '0' : String(closureMeta(ctor.fn).arity);
  const name = cNameLiteral(descriptorName(className));
  return `jsrt_class_object_new(&_jsrt_class_${id}, ${fn}, ${arity}, ${name})`;
}
