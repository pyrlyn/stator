/* jsrt_shape.c — dynamic objects: the shape table (hidden classes) and inline caches.
 *
 * Design and invariants: docs/VALUE.md §4.10 and the header block over JSRTShape. What this file
 * has to get right, beyond the structures: an IC is filled ONLY on a hit against the object's
 * current shape, so a filled cache can be trusted by pointer compare alone; a get MISS is never
 * cached (the object can gain the key later under a different shape); and a transition reuses an
 * existing child before allocating, because shape sharing is the entire point — two objects that
 * gained the same keys in the same order must land on the same shape or every IC downstream of
 * them degrades to the slow path.
 */

#include "jsrt.h"
#include "jsrt_mem.h"
#include "jsrt_value.h"
#include "jsrt_utf.h"

#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include <assert.h>

const JSRTClass jsrt_class_dynamic = {"", 0, NULL, NULL, 0, NULL, NULL, NULL, NULL};

/* Identical to `jsrt_class_dynamic` in every field that means anything -- the SHAPE owns the layout
 * -- and distinct from it by address, which is the whole job: it marks the objects §22.2.7.2 builds
 * with a null prototype so the printer writes Node's `[Object: null prototype]` prefix. */
const JSRTClass jsrt_class_null_proto = {"", 0, NULL, NULL, 0, NULL, NULL, NULL, NULL};

/* The descriptor that marks an accessor CELL (docs/VALUE.md §4.15). Like the two above it means
 * nothing by its fields and everything by its address: a property read tests the value it just
 * loaded against this pointer to tell a get/set pair from an ordinary property value. Nothing in
 * the language can build one, so the test cannot be fooled -- jsrt_define_accessor is the only
 * producer. */
const JSRTClass jsrt_class_accessor = {"", 0, NULL, NULL, 0, NULL, NULL, NULL, NULL};

/* A property is an array index exactly when its canonical decimal spelling round-trips through
 * ToUint32 and is not 2^32-1. Shape keys are UTF-8, so non-ASCII bytes and any leading zero make
 * the key an ordinary string. Fixed-shape enumeration (jsrt_fixed_key_order below) shares this
 * test: a string-literal key like "1" in a fixed layout is an index exactly as it is in a shape. */
bool jsrt_key_is_array_index(const char *key, uint32_t *value) {
  if (key[0] == '\0' || (key[0] == '0' && key[1] != '\0')) {
    return false;
  }
  uint64_t parsed = 0;
  for (const unsigned char *p = (const unsigned char *)key; *p != '\0'; p++) {
    if (*p < '0' || *p > '9') {
      return false;
    }
    const uint64_t digit = (uint64_t)(*p - '0');
    if (parsed > ((uint64_t)UINT32_MAX - 1u - digit) / 10u) {
      return false;
    }
    parsed = parsed * 10u + digit;
  }
  *value = (uint32_t)parsed;
  return true;
}

/* The shape table itself -- the root, the chain walk, transitions, slot growth, key order and the
 * delete replay -- is jsrt_shape.zig (declared in jsrt_mem.h), and the dynamic-object allocators
 * are jsrt_alloc.zig. What stays here is property SEMANTICS over that table: inline caches,
 * accessors, the fixed-layout fallbacks and every TypeError the language names. */

static int32_t method_index(const JSRTClass *cls, const char *key) {
  if (cls->method_names == NULL || cls->methods == NULL) {
    return -1;
  }
  for (uint32_t i = 0; i < cls->method_count; i++) {
    if (cls->method_names[i] != NULL && strcmp(cls->method_names[i], key) == 0) {
      return (int32_t)i;
    }
  }
  return -1;
}

const char *jsrt_fixed_own_key(const JSRTClass *cls, uint32_t slot) {
  const char *key = cls->fields != NULL && slot < cls->field_count ? cls->fields[slot] : NULL;
  if (key == NULL || key[0] != '#') {
    return key;
  }
  /* An object literal's method IS an own enumerable property (ECMA-262 §13.2.5.5
   * PropertyDefinitionEvaluation defines it on the object): its bound closure rides a hidden
   * `#method:<name>` slot. A class method is not -- it lives on the prototype -- and a class's
   * capturing method rides the same kind of slot, so the descriptor's method table, which names
   * every method the class declares, tells the two apart. Any other `#` slot is a `#private`
   * field: storage, not a property. */
  if (strncmp(key, "#method:", 8) == 0 && method_index(cls, key + 8) < 0) {
    return key + 8;
  }
  return NULL;
}

/* Whether slot `a` enumerates before slot `b` of the same fixed layout. Canonical array-index
 * keys come first in ascending numeric order; ordinary keys never move relative to each other,
 * so the sort below is stable by construction and needs no tie-breaker (two distinct canonical
 * index spellings cannot share a value). */
static bool fixed_before(const JSRTClass *cls, uint32_t a, uint32_t b) {
  uint32_t ai = 0;
  uint32_t bi = 0;
  const bool a_is_index = jsrt_key_is_array_index(jsrt_fixed_own_key(cls, a), &ai);
  const bool b_is_index = jsrt_key_is_array_index(jsrt_fixed_own_key(cls, b), &bi);
  if (a_is_index != b_is_index) {
    return a_is_index;
  }
  if (a_is_index) {
    return ai < bi;
  }
  return !jsrt_key_is_symbol(jsrt_fixed_own_key(cls, a)) &&
         jsrt_key_is_symbol(jsrt_fixed_own_key(cls, b));
}

uint32_t *jsrt_fixed_key_order(const JSRTClass *cls, uint32_t *count_out) {
  const uint32_t n = cls->field_count;
  /* Visible slots in insertion (key_order) sequence first; the partition below only reorders. */
  uint32_t *order = (uint32_t *)malloc((size_t)(n == 0 ? 1 : n) * sizeof(uint32_t));
  if (order == NULL) {
    jsrt_panic("out of memory: fixed object keys");
  }
  uint32_t m = 0;
  if (cls->fields != NULL) {
    for (uint32_t i = 0; i < n; i++) {
      const uint32_t slot = jsrt_class_key_slot(cls, i);
      /* Hidden slots are storage, not properties -- every reflective walk filters them, and the
       * filter lives here once rather than in each caller. */
      if (jsrt_fixed_own_key(cls, slot) != NULL && !jsrt_error_slot_hidden(cls, slot)) {
        order[m++] = slot;
      }
    }
  }
  /* Stable insertion sort, field-count-sized like the shape walk above. */
  for (uint32_t i = 1; i < m; i++) {
    const uint32_t current = order[i];
    uint32_t j = i;
    while (j > 0 && fixed_before(cls, current, order[j - 1])) {
      order[j] = order[j - 1];
      j--;
    }
    order[j] = current;
  }
  *count_out = m;
  return order;
}

static JSRTDynObject *as_dynobj(jsrt_value v, const char *op) {
  (void)op;
  return (JSRTDynObject *)jsrt_ptr(v);
}

static bool has_prop_table(jsrt_value v) {
  return jsrt_is(v, JSRT_TAG_ARRAY) || jsrt_is_dynobj(v);
}

bool jsrt_is_fixed_object(jsrt_value v) {
  if (!jsrt_is(v, JSRT_TAG_OBJECT) || jsrt_is_dynobj(v)) {
    return false;
  }
  const JSRTClass *cls = jsrt_as_object(v)->cls;
  return cls != &jsrt_class_promise && cls != &jsrt_class_date && cls != &jsrt_class_map &&
         cls != &jsrt_class_set && cls != &jsrt_class_weakmap && cls != &jsrt_class_weakset &&
         cls != &jsrt_class_regexp && cls != &jsrt_class_iterator &&
         cls != &jsrt_class_generator && !jsrt_class_is_uint8array(cls) &&
         cls != &jsrt_class_arraybuffer && cls != &jsrt_class_accessor && cls != &jsrt_class_bigint;
}

JSRTDynObject *jsrt_fixed_extras(jsrt_value v) {
  return jsrt_is_fixed_object(v) ? jsrt_as_object(v)->extras : NULL;
}

/* The overflow table as a value, for the property entries to recurse into. */
static jsrt_value extras_value(const JSRTDynObject *extras) {
  return JSRT_BOX(JSRT_TAG_OBJECT, (uintptr_t)extras);
}

static int32_t fixed_slot(jsrt_value obj, const char *key) {
  JSRTObject *o = jsrt_as_object(obj);
  const JSRTClass *cls = o->cls;
  if (cls->fields == NULL) {
    return -1;
  }
  for (uint32_t i = 0; i < cls->field_count; i++) {
    const char *name = cls->fields[i];
    if (name != NULL && (name == key || strcmp(name, key) == 0)) {
      return (int32_t)i;
    }
  }
  return -1;
}

/* Dynamic method dispatch through Unknown (plan.md §8 step 45): a fixed-shape object's methods
 * live in no slot `fixed_get` walks -- an object-literal method rides a hidden trailing
 * `#method:<name>` slot bound per evaluation, a class method rides the descriptor's method
 * table -- so a shape-table read of a method NAME missed to `undefined` and the following call
 * aborted STA2006 where Node runs. Own data properties shadow: the caller asks only on a field
 * miss, and a hit never fills the IC (a bound closure belongs to one receiver for literals,
 * and the IC fast path trusts a shape match for the site's key alone).
 *
 * Sets `*found` true on a hit and answers the closure; otherwise sets it false and answers
 * `undefined`. A NULL table entry (a capturing method with no one constant form) is skipped,
 * leaving the hidden slot -- which carries the construction-site environment -- as the hit.
 * Accessors (`get x`) are not methods under `x` and never match here; `fixed_accessor_get` asks
 * for them by their own name. */
static bool spells(const char *name, const char *half, const char *key) {
  const size_t n = strlen(half);
  return strncmp(name, half, n) == 0 && strcmp(name + n, key) == 0;
}

static jsrt_value class_member_get(const JSRTClass *cls, const char *half, const char *key,
                                   bool *found) {
  if (cls->method_names != NULL && cls->methods != NULL) {
    for (uint32_t i = 0; i < cls->method_count; i++) {
      const char *name = cls->method_names[i];
      const JSRTClosure *entry = cls->methods[i];
      if (name != NULL && entry != NULL && ((half[0] == '\0' && name == key) || spells(name, half, key))) {
        *found = true;
        return jsrt_closure(entry);
      }
    }
  }
  *found = false;
  return JSRT_UNDEFINED;
}

/* The member `half` + `key` names: `half` is "" for a method, or "get " / "set " for an accessor
 * half, the name no source can spell under which a class declares it (docs/SUBSET.md, rung 6b). */
static jsrt_value fixed_member_get(jsrt_value obj, const char *half, const char *key,
                                   bool *found) {
  JSRTObject *o = jsrt_as_object(obj);
  const JSRTClass *cls = o->cls;
  if (cls->fields != NULL) {
    for (uint32_t i = 0; i < cls->field_count; i++) {
      const char *name = cls->fields[i];
      if (name != NULL && strncmp(name, "#method:", 8) == 0 && spells(name + 8, half, key)) {
        *found = true;
        return o->fields[i];
      }
    }
  }
  return class_member_get(cls, half, key, found);
}

static jsrt_value fixed_method_get(jsrt_value obj, const char *key, bool *found) {
  return fixed_member_get(obj, "", key, found);
}

/* An untyped `o.x` on a class instance runs the getter a typed read calls (the class's `get x`);
 * `*found` is false when the class declares none. */
static jsrt_value fixed_accessor_get(jsrt_value obj, const char *key, bool *found) {
  const jsrt_value getter = fixed_member_get(obj, "get ", key, found);
  return *found ? jsrt_call_with_this(getter, obj, 0, NULL) : JSRT_UNDEFINED;
}

/* An untyped `o.x = v` on a class instance: the class's `set x` runs, and a getter with no setter
 * throws as strict code does (every compiled module is strict). False when the class declares
 * neither half, so the write lands as an own property. */
static bool fixed_accessor_set(jsrt_value obj, const char *key, jsrt_value value) {
  bool found = false;
  const jsrt_value setter = fixed_member_get(obj, "set ", key, &found);
  if (found) {
    (void)jsrt_call_with_this(setter, obj, 1, &value);
    return true;
  }
  (void)fixed_member_get(obj, "get ", key, &found);
  if (!found) {
    return false;
  }
  char msg[256];
  snprintf(msg, sizeof msg, "Cannot set property %s of #<%s> which has only a getter", key,
           jsrt_as_object(obj)->cls->name);
  jsrt_throw_error(&jsrt_class_type_error, msg);
  return true;
}

static bool fixed_set(jsrt_value obj, const char *key, jsrt_value value) {
  const int32_t slot = fixed_slot(obj, key);
  if (slot < 0) {
    return false;
  }
  jsrt_gc_write(jsrt_as_object(obj));
  jsrt_as_object(obj)->fields[slot] = value;
  return true;
}

static bool fixed_has(jsrt_value obj, const char *key) {
  const JSRTObject *fixed = jsrt_as_object(obj);
  for (uint32_t i = 0; i < fixed->cls->field_count; i++) {
    const char *own = jsrt_fixed_own_key(fixed->cls, i);
    if (own != NULL && strcmp(own, key) == 0 && !jsrt_error_slot_absent(fixed, i)) return true;
  }
  return false;
}

/* A class method or accessor lives on the prototype. A presence query never invokes it. */
static bool fixed_has_property(jsrt_value obj, const char *key, bool own_only) {
  if (fixed_has(obj, key)) return true;
  const JSRTDynObject *extras = jsrt_fixed_extras(obj);
  if (extras != NULL && jsrt_shape_find(extras->shape, key) != NULL) return true;
  if (own_only) return false;
  bool found = false;
  (void)fixed_method_get(obj, key, &found);
  if (found) {
    return true;
  }
  (void)fixed_member_get(obj, "get ", key, &found);
  if (found) {
    return true;
  }
  (void)fixed_member_get(obj, "set ", key, &found);
  return found;
}

/* The property table, as the two receivers that own one both expose it: a dynamic object keeps it
 * inline, an array keeps it beside its elements. Everything below walks this view, so a match
 * array's `m.index` and a `{ }` receiver's `o.x` are literally the same code path -- which is what
 * makes an inline cache filled at one site valid however the value was built. */
typedef struct {
  JSRTShape **shape;
  jsrt_value **slots;
  uint32_t *capacity;
} PropTable;

static PropTable as_prop_table(jsrt_value v, const char *op) {
  if (jsrt_is(v, JSRT_TAG_ARRAY)) {
    JSRTArray *a = jsrt_as_array(v);
    if (a->shape == NULL) {
      a->shape = &jsrt_shape_root; /* first touch: an ordinary array pays nothing until here */
    }
    return (PropTable){&a->shape, &a->slots, &a->slot_capacity};
  }
  JSRTDynObject *o = as_dynobj(v, op);
  return (PropTable){&o->shape, &o->slots, &o->capacity};
}

/* UTF-8 for a JS string. The caller owns the buffer. Surrogate pairs combine into one code point;
 * a lone surrogate is encoded as itself. U+0000 has no representation in a C string and aborts
 * loudly rather than truncating the key silently. Plain malloc: the buffer is bytes, not a
 * jsrt_value, and a compare-only caller frees it before anything else can collect. */
static char *shape_key_bytes(jsrt_value name) {
  const JSString *str = (const JSString *)jsrt_ptr(name);
  /* Worst case is three bytes per code unit: an astral PAIR takes four bytes for two units. */
  char *key = (char *)malloc((size_t)str->length * 3 + 1);
  if (key == NULL) {
    jsrt_panic("out of memory: shape key");
  }
  if (jsrt_utf16_to_cstr(str->data, str->length, false, key)) {
    jsrt_panic("STA2005: a property key containing U+0000 is not yet representable");
  }
  return key;
}

/* A shape key from a JS string. The shape table stores keys as NUL-terminated UTF-8 and keeps the
 * pointer forever, so a key a transition stores is deliberately immortal -- exactly the lifetime
 * shapes already have. A second conversion of the same bytes returns the first pointer. */
const char *jsrt_shape_key(jsrt_value name) { return jsrt_shape_intern(shape_key_bytes(name)); }

char *jsrt_shape_key_ephemeral(jsrt_value name) { return shape_key_bytes(name); }

/* A failed ToPropertyKey must not run a getter for the fallback empty string. */
static char *read_key(jsrt_value name) {
  const jsrt_value text = jsrt_to_string(name);
  return jsrt_pending() ? NULL : jsrt_shape_key_ephemeral(text);
}

jsrt_value jsrt_get_prop_value(jsrt_value obj, jsrt_value name, JSRTIC *ic) {
  char *key = read_key(name);
  if (key == NULL) return JSRT_UNDEFINED;
  const jsrt_value value = jsrt_get_prop(obj, key, ic);
  free(key);
  return value;
}

/* A loaded slot, resolved. An accessor cell becomes a call with the receiver as argument zero --
 * the ordinary method ABI (docs/VALUE.md §4.5), so an accessor body is an ordinary function unit.
 * A cell with no getter reads `undefined`, which is what §10.4.x AccessorDescriptor Get answers
 * when [[Get]] is undefined. */
static jsrt_value accessor_read(jsrt_value slot, jsrt_value recv) {
  if (!jsrt_is_accessor_cell(slot)) {
    return slot;
  }
  const JSRTAccessorCell *cell = (const JSRTAccessorCell *)jsrt_ptr(slot);
  return cell->get == JSRT_UNDEFINED ? JSRT_UNDEFINED : jsrt_call_with_this(cell->get, recv, 0, NULL);
}

/* Answers whether the write was an accessor's, so the caller knows not to store. A setter-less
 * accessor THROWS rather than silently dropping the write: compiled modules are always strict, and
 * strict mode is where §10.4.x OrdinarySetWithOwnDescriptor returns false and the assignment
 * raises. Node's wording, matched exactly. */
static bool accessor_write(jsrt_value slot, const char *key, jsrt_value recv, jsrt_value value) {
  if (!jsrt_is_accessor_cell(slot)) {
    return false;
  }
  const JSRTAccessorCell *cell = (const JSRTAccessorCell *)jsrt_ptr(slot);
  if (cell->set == JSRT_UNDEFINED) {
    char msg[192];
    snprintf(msg, sizeof msg, "Cannot set property %s of #<Object> which has only a getter", key);
    jsrt_throw_error(&jsrt_class_type_error, msg);
    return true;
  }
  jsrt_call_with_this(cell->set, recv, 1, &value);
  return true;
}

static void store_prop(jsrt_value obj, const char *key, jsrt_value value, JSRTIC *ic,
                       bool honor_accessor);

/* Overflow slots belong to the fixed receiver for accessor get/set: the table object is only
 * storage; `this` inside a getter installed by Object.defineProperty is the host (plan T8). */
static jsrt_value fixed_extras_get(jsrt_value fixed, const JSRTDynObject *extras, const char *key) {
  const JSRTShape *hit = jsrt_shape_find(extras->shape, key);
  if (hit == NULL) {
    return JSRT_UNDEFINED;
  }
  return accessor_read(extras->slots[hit->offset], fixed);
}

static void fixed_extras_set(jsrt_value fixed, JSRTDynObject *extras, const char *key,
                             jsrt_value value, bool honor_accessor) {
  const JSRTShape *hit = jsrt_shape_find(extras->shape, key);
  if (hit != NULL && honor_accessor &&
      accessor_write(extras->slots[hit->offset], key, fixed, value)) {
    return;
  }
  /* Data writes and new keys go through the overflow table's own `store_prop`, which honors its
   * `frozen` bit (Object.freeze copies it from the owner in jsrt_object_freeze). */
  store_prop(extras_value(extras), key, value, NULL, honor_accessor);
}

/* `fn.length` on a statically-typed function value: the declared arity, which never counts
 * a method's receiver (docs/VALUE.md §4.16, plan.md §8 step 21b). The dynamic path answers the
 * same field through `jsrt_get_prop` below. */
uint32_t jsrt_closure_arity(jsrt_value v) {
  assert(jsrt_is(v, JSRT_TAG_CLOSURE));
  return jsrt_as_closure(v)->arity;
}

/* The entry named `key` in ONE class's own statics table whose kind is in `kinds` (a mask of
 * `1u << kind`), or NULL. */
static const JSRTStaticEntry *statics_entry(const JSRTClass *k, const char *key, uint32_t kinds) {
  if (k->statics == NULL) {
    return NULL;
  }
  for (const JSRTStaticEntry *e = k->statics; e->name != NULL; e++) {
    if ((kinds & (1u << e->kind)) != 0 && strcmp(e->name, key) == 0) {
      return e;
    }
  }
  return NULL;
}

/* The statics entry for `key` on a class object (docs/VALUE.md §4.17), or NULL.
 *
 * The lookup walks the class's own descriptor and then its `parent`s -- statics are inherited in
 * JavaScript, and a subclass's own static (`static override v`) shadows its base's. Own
 * statics shadow the Function fallbacks exactly like own properties shadow a prototype (a
 * `static name = 5` hides the class's own name in JavaScript), which is why the table is asked
 * first. A name's getter wins a read and its setter wins a write; a same-named FIELD/METHOD is
 * the fallback when no accessor half matches. */
static const JSRTStaticEntry *class_static_find(const JSRTClass *cls, const char *key,
                                                bool for_write) {
  const uint32_t accessor = 1u << (for_write ? JSRT_STATIC_SETTER : JSRT_STATIC_GETTER);
  const uint32_t plain = (1u << JSRT_STATIC_FIELD) | (1u << JSRT_STATIC_METHOD);
  for (const JSRTClass *k = cls; k != NULL; k = k->parent) {
    const JSRTStaticEntry *e = statics_entry(k, key, accessor);
    if (e == NULL) {
      e = statics_entry(k, key, plain);
    }
    if (e != NULL) {
      return e;
    }
  }
  return NULL;
}

/* The lexical home determines where lookup starts, even on a further subclass.
 * Neither the receiver's own fields nor its overrides participate in a super read. */
jsrt_value jsrt_super_get_prop_value(jsrt_value receiver, const JSRTClass *home, jsrt_value name) {
  const JSRTClass *base = home->parent;
  if (base == NULL) return JSRT_UNDEFINED;
  char *key = read_key(name);
  if (key == NULL) return JSRT_UNDEFINED;
  jsrt_value value = JSRT_UNDEFINED;
  bool getter = false;
  if (jsrt_is(receiver, JSRT_TAG_CLOSURE)) {
    const JSRTStaticEntry *entry = class_static_find(base, key, false);
    if (entry != NULL) {
      value = *entry->slot;
      getter = entry->kind == JSRT_STATIC_GETTER;
    }
  } else {
    bool found = false;
    value = class_member_get(base, "", key, &found);
    if (!found) value = class_member_get(base, "get ", key, &getter);
  }
  free(key);
  return getter ? jsrt_call_with_this(value, receiver, 0, NULL) : value;
}

/* True when `entry` is in the class's OWN statics table rather than an ancestor's. */
static bool class_static_is_own(const JSRTClosure *c, const JSRTStaticEntry *entry) {
  for (const JSRTStaticEntry *e = c->klass->statics; e != NULL && e->name != NULL; e++) {
    if (e == entry) {
      return true;
    }
  }
  return false;
}

/* True when some accessor half declares `key` with no matching half for this direction -- a
 * getter-only name being written (or a setter-only name being read). */
static bool class_static_other_half(const JSRTClosure *c, const char *key, bool for_write) {
  if (c->klass == NULL) {
    return false;
  }
  const uint32_t other = 1u << (for_write ? JSRT_STATIC_GETTER : JSRT_STATIC_SETTER);
  for (const JSRTClass *k = c->klass; k != NULL; k = k->parent) {
    if (statics_entry(k, key, other) != NULL) {
      return true;
    }
  }
  return false;
}

/* The mutable view of an ordinary function's closure. Only a closure with `klass == NULL` is
 * written through it: those are heap closures or the emitter's non-const file statics, while a
 * class object is a `const` file static and never reaches here (plan-notes 310). */
static JSRTClosure *function_record(jsrt_value fn) { return (JSRTClosure *)jsrt_ptr(fn); }

jsrt_value jsrt_function_prototype(jsrt_value fn) {
  JSRTClosure *c = function_record(fn);
  if (!c->has_prototype) {
    if (!c->constructible) {
      return JSRT_UNDEFINED;
    }
    /* Created on first observation and kept, so every later read -- and every `new` -- sees the
     * same object. Its `constructor` is the hidden field, never a shape key: JavaScript makes it
     * non-enumerable, so `console.log(F.prototype)` prints `{}`. */
    const jsrt_value proto = jsrt_dynobj_new();
    ((JSRTDynObject *)jsrt_ptr(proto))->ctor = fn;
    jsrt_gc_write(c);
    c->prototype = proto;
    c->has_prototype = true;
  }
  return c->prototype;
}

/* `key` read on an ordinary function: its `prototype`, then its own properties. False on a miss,
 * which leaves `length`/`name` to the caller. */
static bool function_own_get(jsrt_value fn, const char *key, jsrt_value *out) {
  const JSRTClosure *c = jsrt_as_closure(fn);
  if (strcmp(key, "prototype") == 0 && (c->constructible || c->has_prototype)) {
    *out = jsrt_function_prototype(fn);
    return true;
  }
  const JSRTShape *hit = c->props == NULL ? NULL : jsrt_shape_find(c->props->shape, key);
  if (hit == NULL) {
    /* A builtin constructor's own statics are non-enumerable, so they are not in `props`. */
    return jsrt_builtin_ctor_static(fn, key, out);
  }
  *out = accessor_read(c->props->slots[hit->offset], fn);
  return true;
}

/* `key` on the hidden half and the prototype chain of a dynamic object, after its own shape
 * missed: the hidden `constructor` of a function's prototype object, then each prototype in turn
 * (§10.1.8.1 OrdinaryGet). A getter found on the chain runs with the ORIGINAL receiver. A prototype
 * that is not a dynamic object -- `F.prototype = [1]` -- answers through its own lookup and ends
 * the walk; one that has no representation (%Object.prototype%) is 0 and ends it with a miss. */
static bool inherited_get(jsrt_value obj, const char *key, jsrt_value recv, jsrt_value *out) {
  for (jsrt_value p = obj; p != 0;) {
    if (!jsrt_is_dynobj(p)) {
      if (!jsrt_has_prop(p, key)) {
        return false;
      }
      *out = jsrt_get_prop(p, key, NULL);
      return true;
    }
    const JSRTDynObject *o = (const JSRTDynObject *)jsrt_ptr(p);
    if (p != obj) {
      const JSRTShape *hit = jsrt_shape_find(o->shape, key);
      if (hit != NULL) {
        *out = accessor_read(o->slots[hit->offset], recv);
        return true;
      }
    }
    if (o->ctor != 0 && strcmp(key, "constructor") == 0) {
      *out = o->ctor;
      return true;
    }
    p = o->proto;
  }
  return false;
}

/* The accessor a write of `key` meets on `obj`'s prototype chain, or 0. A data property there is
 * shadowed by the write (it lands on `obj`), so only an accessor cell changes what a write does:
 * its setter runs, or its missing setter throws (§10.1.9.2 OrdinarySetWithOwnDescriptor). */
static jsrt_value inherited_accessor(jsrt_value obj, const char *key) {
  for (jsrt_value p = ((const JSRTDynObject *)jsrt_ptr(obj))->proto; p != 0 && jsrt_is_dynobj(p);) {
    const JSRTDynObject *o = (const JSRTDynObject *)jsrt_ptr(p);
    const JSRTShape *hit = jsrt_shape_find(o->shape, key);
    if (hit != NULL) {
      const jsrt_value slot = o->slots[hit->offset];
      return jsrt_is_accessor_cell(slot) ? slot : 0;
    }
    p = o->proto;
  }
  return 0;
}

/* The lookup every layout answers itself; `jsrt_get_prop` adds the methods of Object.prototype. */
static jsrt_value layout_get(jsrt_value obj, const char *key, JSRTIC *ic) {
  if (jsrt_is_nullish(obj)) {
    char message[256];
    snprintf(message, sizeof message, "Cannot read properties of %s (reading '%s')",
             obj == JSRT_NULL ? "null" : "undefined", key);
    jsrt_throw_error(&jsrt_class_type_error, message);
    return JSRT_UNDEFINED;
  }
  if (jsrt_is(obj, JSRT_TAG_ARRAY) && strcmp(key, "length") == 0) {
    return jsrt_number((double)jsrt_as_array(obj)->length);
  }
  /* `v.constructor` on a builtin value, and the Map/Set/Date members an Unknown receiver reads
   * by name (jsrt_builtin_values.c). Neither kind can carry an own `constructor`. */
  {
    jsrt_value builtin = JSRT_UNDEFINED;
    if (strcmp(key, "constructor") == 0 && jsrt_builtin_constructor_of(obj, &builtin)) {
      return builtin;
    }
    if (jsrt_builtin_member(obj, key, &builtin)) {
      return builtin;
    }
  }
  /* A fixed object's inherited `constructor`. An object literal's is Object (§20.1.3.1); a class
   * instance's is its class object, which the descriptor cannot reach yet, so it panics loudly
   * (STA4105) rather than answer a wrong `undefined`. A declared `constructor` field wins. */
  if (strcmp(key, "constructor") == 0 && jsrt_is_fixed_object(obj)) {
    const JSRTClass *cls = ((const JSRTObject *)jsrt_ptr(obj))->cls;
    bool declared = false;
    for (uint32_t i = 0; i < cls->field_count; i++) {
      if (strcmp(cls->fields[i], "constructor") == 0) {
        declared = true;
      }
    }
    if (!declared && cls->method_count == 0 && cls->name[0] == '\0') {
      return jsrt_builtin_ctor("Object");
    }
    if (!declared && cls->name[0] != '\0') {
      jsrt_panic("STA4105: `.constructor` of a class instance read through an untyped value is not supported yet");
    }
  }
  /* A closure's own answers (`fn.length`, and `fn.name` for every function): the closure's own
   * fields, which never count a method's receiver (docs/VALUE.md §4.16, plan.md §8 step 21b). A
   * closure has no shape, so without these the read falls through to the table walk and answers
   * `undefined` where Node answers the arity or the name. A class object's statics shadow both
   * (`static name = 5` hides the class name in JavaScript), so its table is asked first. */
  if (jsrt_is(obj, JSRT_TAG_CLOSURE)) {
    const JSRTClosure *c = jsrt_as_closure(obj);
    const JSRTStaticEntry *entry = class_static_find(c->klass, key, false);
    if (entry != NULL) {
      if (entry->kind == JSRT_STATIC_GETTER) {
        return jsrt_call_with_this(*entry->slot, obj, 0, NULL);
      }
      return *entry->slot;
    }
    if (strcmp(key, "length") == 0) {
      return jsrt_number((double)c->arity);
    }
    /* Function.prototype.call / apply (§20.2.3.1, §20.2.3.3), bound to this closure. */
    if (c->klass == NULL && (strcmp(key, "call") == 0 || strcmp(key, "apply") == 0)) {
      jsrt_value own = JSRT_UNDEFINED;
      if (function_own_get(obj, key, &own)) {
        return own;
      }
      return jsrt_function_call_method(obj, key[0] == 'a');
    }
    /* Function.prototype.bind (§20.2.3.2), for a class too: its bound form constructs. */
    if (strcmp(key, "bind") == 0) {
      jsrt_value own = JSRT_UNDEFINED;
      if (c->klass == NULL && function_own_get(obj, key, &own)) {
        return own;
      }
      return jsrt_function_bind_method(obj);
    }
    if (strcmp(key, "name") == 0) {
      const char *name = jsrt_function_display_name(c);
      return jsrt_string_from_utf8(name, strlen(name));
    }
    jsrt_value own = JSRT_UNDEFINED;
    if (c->klass == NULL && function_own_get(obj, key, &own)) {
      return own;
    }
    return JSRT_UNDEFINED;
  }
  /* ArrayBuffer and Uint8Array have no shape: their data properties, index keys and methods are
   * answered by the layout itself (jsrt_typed.zig), and a key neither class has reads undefined.
   * A subclass's methods (plan/T11.6a) come first, as its prototype sits before the builtin's;
   * the builtin descriptors list no methods, so for them the lookup always misses. */
  if (jsrt_is_uint8array(obj) || jsrt_is_arraybuffer(obj)) {
    bool found = false;
    jsrt_value out = fixed_method_get(obj, key, &found);
    if (!found) {
      (void)jsrt_typed_get_prop(obj, key, &out);
    }
    return out;
  }
  if (!has_prop_table(obj)) {
    if (jsrt_is(obj, JSRT_TAG_OBJECT)) {
      const int32_t slot = fixed_slot(obj, key);
      if (slot >= 0) {
        return jsrt_as_object(obj)->fields[slot];
      }
      /* An undeclared OWN property shadows a method the prototype would answer. */
      const JSRTDynObject *extras = jsrt_fixed_extras(obj);
      if (extras != NULL && jsrt_shape_find(extras->shape, key) != NULL) {
        return fixed_extras_get(obj, extras, key);
      }
      bool found = false;
      jsrt_value method = fixed_method_get(obj, key, &found);
      if (found || jsrt_regexp_property(obj, key, &method)) {
        return method;
      }
      const jsrt_value got = fixed_accessor_get(obj, key, &found);
      return found ? got : JSRT_UNDEFINED;
    }
    if (jsrt_is(obj, JSRT_TAG_STRING)) {
      if (strcmp(key, "length") == 0) {
        return jsrt_number((double)jsrt_string_length(obj));
      }
      /* String exotic index (ECMA-262 §10.4.3): a canonical array index below length answers
       * the UTF-16 unit at that position, not `undefined` (plan-notes 372 residue). `a[0]` on a
       * string through an Unknown receiver went through this arm and missed the character. */
      uint32_t index = 0;
      if (jsrt_key_is_array_index(key, &index) && index < jsrt_string_length(obj)) {
        const uint16_t unit = jsrt_string_char(obj, index);
        return jsrt_string_from_units(&unit, 1);
      }
    }
    /* A primitive's prototype methods, bound to it (plan-notes 310; booleans plan-notes 372):
     * `text.slice(1)` on an Unknown receiver read `undefined` here and the call aborted STA2006. */
    jsrt_value primitive_method = JSRT_UNDEFINED;
    if (jsrt_string_method(obj, key, &primitive_method) ||
        jsrt_number_method(obj, key, &primitive_method) ||
        jsrt_boolean_method(obj, key, &primitive_method)) {
      return primitive_method;
    }
    return JSRT_UNDEFINED;
  }
  const PropTable o = as_prop_table(obj, "get");
  if (ic != NULL && ic->shape == *o.shape) {
    return accessor_read((*o.slots)[ic->offset], obj);
  }
  const JSRTShape *hit = jsrt_shape_find(*o.shape, key);
  if (hit == NULL) {
    /* Array.prototype as values (plan.md §8 step 20): the walk above covers own properties
     * only, so `a.push` on an array fell through to `undefined` and the call aborted STA2006
     * where Node runs. Own properties shadow -- this asks only on a miss -- and a method hit
     * never fills the IC, whose fast path trusts a shape match for the site's key alone while a
     * bound method belongs to one receiver. */
    jsrt_value method = JSRT_UNDEFINED;
    if (jsrt_is(obj, JSRT_TAG_ARRAY) && jsrt_array_method(obj, key, &method)) {
      return method;
    }
    /* A prototype hit never fills the IC either: the site's cache says "this shape, this own
     * slot", and an inherited member is neither. */
    if (jsrt_is_dynobj(obj) && inherited_get(obj, key, obj, &method)) {
      return method;
    }
    /* An ordinary object's inherited `constructor` is Object (§20.1.3.1), unless the walk above
     * found one of its own. */
    if (jsrt_is_dynobj(obj) && strcmp(key, "constructor") == 0) {
      return jsrt_builtin_ctor("Object");
    }
    return JSRT_UNDEFINED;
  }
  if (ic != NULL) {
    ic->shape = *o.shape;
    ic->offset = hit->offset;
  }
  return accessor_read((*o.slots)[hit->offset], obj);
}

/* `key` as an own property, a class member or a member of a dynamic object's prototype chain. */
static bool has_chain_prop(jsrt_value obj, const char *key) {
  jsrt_value inherited = JSRT_UNDEFINED;
  return jsrt_has_prop(obj, key) || (jsrt_is_dynobj(obj) && inherited_get(obj, key, obj, &inherited));
}

jsrt_value jsrt_get_prop(jsrt_value obj, const char *key, JSRTIC *ic) {
  const jsrt_value value = layout_get(obj, key, ic);
  jsrt_value method = JSRT_UNDEFINED;
  /* Object.prototype ends the chain, so its methods answer last. A property that is there and
   * holds `undefined` shadows them. */
  if (value == JSRT_UNDEFINED && !jsrt_pending() && jsrt_object_proto_member(obj, key, &method) &&
      !has_chain_prop(obj, key)) {
    return method;
  }
  return value;
}

/* `key`'s index in a class's method table, or -1. */
/* The OWN `constructor` of a dynamic prototype object, by name: a `constructor` key written on
 * it, else the hidden one `F.prototype` carries; "" for neither, or for a value that is not a
 * function -- util.format reads the own descriptor's value and asks for a function's name. */
static const char *own_constructor_name(const JSRTDynObject *o) {
  const JSRTShape *hit = jsrt_shape_find(o->shape, "constructor");
  const jsrt_value ctor = hit != NULL ? o->slots[hit->offset] : o->ctor;
  return ctor != 0 && jsrt_is(ctor, JSRT_TAG_CLOSURE) ? jsrt_as_closure(ctor)->name : "";
}

/* A class method on a fixed instance: the descriptor's table entry, or the hidden `#method:` slot
 * when the method captures and has no one constant form. The holder is the class whose prototype
 * owns it -- the topmost class in the chain still sharing the receiver's entry -- which a NULL
 * entry cannot single out; then every candidate is a class that lists the name. */
static void class_method_holder(const JSRTClass *cls, const char *key, int32_t index,
                                const char **holder, bool *exact) {
  const JSRTClosure *entry = cls->methods[index];
  const JSRTClass *k = cls;
  if (entry != NULL) {
    while (k->parent != NULL) {
      const int32_t at = method_index(k->parent, key);
      if (at < 0 || k->parent->methods[at] != entry) {
        break;
      }
      k = k->parent;
    }
    *holder = k->name;
    return;
  }
  *holder = cls->name;
  for (; k != NULL && method_index(k, key) >= 0; k = k->parent) {
    if (k != cls) {
      *exact = false;
    }
    if (jsrt_is_builtin_constructor_name(k->name)) {
      *holder = k->name;
    }
  }
}

/* A fixed-layout object's half of jsrt_user_get: an own field, the overflow table, a literal's own
 * method slot, a class's method. */
static bool fixed_user_get(jsrt_value obj, const char *key, jsrt_value *out, const char **holder,
                           bool *exact) {
  const JSRTObject *o = jsrt_as_object(obj);
  const int32_t slot = fixed_slot(obj, key);
  if (slot >= 0) {
    *out = o->fields[slot];
    return true;
  }
  const JSRTDynObject *extras = jsrt_fixed_extras(obj);
  if (extras != NULL && jsrt_shape_find(extras->shape, key) != NULL) {
    *out = fixed_extras_get(obj, extras, key);
    return true;
  }
  const int32_t index = method_index(o->cls, key);
  bool found = false;
  const jsrt_value method = fixed_method_get(obj, key, &found);
  if (!found) {
    return false;
  }
  *out = method;
  /* A `#method:` slot the class table does not list is an object literal's OWN method. */
  if (index >= 0) {
    class_method_holder(o->cls, key, index, holder, exact);
  }
  return true;
}

bool jsrt_user_get(jsrt_value obj, const char *key, jsrt_value *out, const char **holder,
                   bool *exact) {
  const char *where = NULL;
  bool sure = true;
  bool found = false;
  jsrt_value value = JSRT_UNDEFINED;
  if (jsrt_is(obj, JSRT_TAG_CLOSURE)) {
    const JSRTClosure *c = jsrt_as_closure(obj);
    const JSRTStaticEntry *entry = class_static_find(c->klass, key, false);
    if (entry != NULL) {
      found = true;
      value = entry->kind == JSRT_STATIC_GETTER ? jsrt_call_with_this(*entry->slot, obj, 0, NULL)
                                                  : *entry->slot;
    } else if (c->klass == NULL) {
      found = function_own_get(obj, key, &value);
    }
  } else if (jsrt_is_arraybuffer(obj)) {
    found = false; /* no shape: every key is the layout's own, and none is a user method */
  } else if (jsrt_is_uint8array(obj)) {
    /* Only a subclass's methods (plan/T11.6a) are user members. A view declares no fields and is
     * not a fixed object, so fixed_user_get reads nothing but the method table. */
    found = fixed_user_get(obj, key, &value, &where, &sure);
  } else if (!has_prop_table(obj)) {
    found = jsrt_is(obj, JSRT_TAG_OBJECT) && fixed_user_get(obj, key, &value, &where, &sure);
  } else {
    const PropTable o = as_prop_table(obj, "get");
    const JSRTShape *hit = jsrt_shape_find(*o.shape, key);
    if (hit != NULL) {
      found = true;
      value = accessor_read((*o.slots)[hit->offset], obj);
    }
    /* §10.1.8.1 OrdinaryGet up a dynamic object's chain: a getter found runs with the ORIGINAL
     * receiver. A prototype that is not a dynamic object answers for itself and has no own
     * `constructor`; one with no representation (%Object.prototype%) ends the walk with a miss. */
    for (jsrt_value p = jsrt_is_dynobj(obj) ? ((const JSRTDynObject *)jsrt_ptr(obj))->proto : 0;
         !found && p != 0;) {
      if (!jsrt_is_dynobj(p)) {
        found = jsrt_user_get(p, key, &value, NULL, NULL);
        where = "";
        break;
      }
      const JSRTDynObject *proto = (const JSRTDynObject *)jsrt_ptr(p);
      const JSRTShape *inherited = jsrt_shape_find(proto->shape, key);
      if (inherited != NULL) {
        found = true;
        value = accessor_read(proto->slots[inherited->offset], obj);
        where = own_constructor_name(proto);
      }
      p = proto->proto;
    }
  }
  if (found) {
    *out = value;
    if (holder != NULL) {
      *holder = where;
    }
    if (exact != NULL) {
      *exact = sure;
    }
  }
  return found;
}

static bool has_property(jsrt_value obj, const char *key, bool own_only) {
  if (jsrt_is_nullish(obj)) return false;
  if (jsrt_is(obj, JSRT_TAG_CLOSURE)) {
    const JSRTClosure *c = jsrt_as_closure(obj);
    if (strcmp(key, "length") == 0 || strcmp(key, "name") == 0) return true;
    if (strcmp(key, "prototype") == 0 && (c->klass != NULL || c->constructible || c->has_prototype)) {
      return true;
    }
    for (const JSRTClass *k = c->klass; k != NULL; k = k->parent) {
      if (statics_entry(k, key, UINT32_MAX) != NULL) return true;
      if (own_only) break;
    }
    jsrt_value builtin = JSRT_UNDEFINED;
    return (c->props != NULL && jsrt_shape_find(c->props->shape, key) != NULL) ||
           jsrt_builtin_ctor_static(obj, key, &builtin);
  }
  /* Canonical indices exclude names like "01". A present undefined value
   * counts, while a hole does not. Named array slots still use the shape. */
  if (jsrt_is(obj, JSRT_TAG_ARRAY)) {
    const JSRTArray *a = jsrt_as_array(obj);
    uint32_t i = 0;
    if (strcmp(key, "length") == 0 ||
        (jsrt_key_is_array_index(key, &i) && i < a->length && a->elements[i] != JSRT_HOLE)) {
      return true;
    }
  }
  if (jsrt_is_uint8array(obj)) {
    uint32_t i = 0;
    if (jsrt_key_is_array_index(key, &i)) return i < jsrt_number_value(jsrt_uint8array_length(obj));
  }
  if (jsrt_is_regexp(obj) && strcmp(key, "lastIndex") == 0) return true;
  if (own_only && jsrt_is_dynobj(obj) && strcmp(key, "constructor") == 0 &&
      ((const JSRTDynObject *)jsrt_ptr(obj))->ctor != 0) return true;
  if (!has_prop_table(obj)) {
    if (jsrt_is(obj, JSRT_TAG_OBJECT)) {
      return fixed_has_property(obj, key, own_only);
    }
    if (jsrt_is(obj, JSRT_TAG_STRING)) {
      if (strcmp(key, "length") == 0) {
        return true;
      }
      /* The same string exotic index `jsrt_get_prop` answers: present exactly when in range. */
      uint32_t index = 0;
      return jsrt_key_is_array_index(key, &index) && index < jsrt_string_length(obj);
    }
    return false;
  }
  const PropTable o = as_prop_table(obj, "has");
  return jsrt_shape_find(*o.shape, key) != NULL;
}

bool jsrt_has_prop(jsrt_value obj, const char *key) {
  return has_property(obj, key, false);
}

bool jsrt_has_prop_value(jsrt_value obj, jsrt_value name) {
  char *key = shape_key_bytes(name);
  const bool answer = has_property(obj, key, true);
  free(key);
  return answer;
}

bool jsrt_in(jsrt_value key, jsrt_value obj) {
  if (jsrt_is_nullish(obj)) {
    jsrt_throw_error(&jsrt_class_type_error,
                     "Cannot use 'in' operator to search for a value in null or undefined");
    return false;
  }
  /* Compared, never stored: a miss must not enter the intern table (T16). */
  char *k = jsrt_shape_key_ephemeral(jsrt_to_string(key));
  if (!jsrt_is_object(obj)) {
    /* §13.10.1 step 6: the RIGHT operand must be an Object, and a primitive is not one -- so the
     * answer is a TypeError, never a boolean. Two wrong answers lived here: `"length" in "abc"`
     * reported `true` through the string branch of `jsrt_has_prop`, and any other primitive
     * reported `false`, so a thrown error was hidden behind an ordinary value (plan-notes 220).
     * Node's wording names both operands, so the receiver goes through ToString like the key. */
    char *receiver = jsrt_shape_key_ephemeral(jsrt_to_string(obj));
    char message[256];
    snprintf(message, sizeof message, "Cannot use 'in' operator to search for '%s' in %s", k,
             receiver);
    free(receiver);
    free(k);
    jsrt_throw_error(&jsrt_class_type_error, message);
    return false;
  }
  /* Only `in` follows a dynamic prototype chain on a miss: `'get' in new F()` is true when
   * `F.prototype.get` is (§10.1.7.1 OrdinaryHasProperty). */
  jsrt_value inherited = JSRT_UNDEFINED;
  const bool answer = has_chain_prop(obj, k) || jsrt_object_proto_member(obj, k, &inherited);
  free(k);
  return answer;
}

/* `a.length = v` (ECMA-262 §10.4.2.4 ArraySetLength): the length is ToUint32 of the value, and a
 * value that ToUint32 changes is a RangeError. Shrinking drops the tail; growing would leave the new
 * indices ABSENT, which a dense array cannot spell, so it refuses loudly exactly as a write past the
 * end does (STA2002) rather than print `undefined` where Node prints `<n empty items>`. The value is
 * coerced once, where the spec coerces it twice -- observable only through a `valueOf` with side
 * effects (plan-notes 310). */
static void array_set_length(jsrt_value array, jsrt_value value) {
  const double number = jsrt_to_number(value);
  if (jsrt_pending()) {
    return;
  }
  const uint32_t length = jsrt_to_uint32(number);
  if ((double)length != number) {
    jsrt_throw_error(&jsrt_class_range_error, "Invalid array length");
    return;
  }
  JSRTArray *a = jsrt_as_array(array);
  if (length > a->length) {
    jsrt_panic("STA2002: sparse arrays are not yet supported: an array length grown by assignment");
  }
  /* The dropped tail is cleared so the collector does not keep its elements alive. */
  jsrt_gc_write(a);
  for (uint32_t i = length; i < a->length; i++) {
    a->elements[i] = JSRT_UNDEFINED;
  }
  a->length = length;
}

/* An existing own slot takes `value` -- through its setter when it holds an accessor cell and the
 * write honors accessors, which every write but a definition does. */
static void write_own_slot(jsrt_value *slot, const char *key, jsrt_value obj, jsrt_value value,
                           bool honor_accessor) {
  if (honor_accessor && accessor_write(*slot, key, obj, value)) {
    return;
  }
  jsrt_gc_write(slot); /* the setter path above may have collected; `slot` is inside the owner */
  *slot = value;
}

/* `honor_accessor` is false for exactly one caller: jsrt_define_accessor, which is INSTALLING the
 * cell and must overwrite whatever the key held rather than invoke it. Every other write honors it,
 * which is what makes `o.x = v` on an accessor a call. */
static void store_prop(jsrt_value obj, const char *key, jsrt_value value, JSRTIC *ic,
                       bool honor_accessor) {
  if (jsrt_is(obj, JSRT_TAG_ARRAY) && !jsrt_array_writable(jsrt_as_array(obj))) return;
  if (jsrt_is_nullish(obj)) {
    char message[256];
    snprintf(message, sizeof message, "Cannot set properties of %s (setting '%s')",
             obj == JSRT_NULL ? "null" : "undefined", key);
    jsrt_throw_error(&jsrt_class_type_error, message);
    return;
  }
  if (jsrt_is_dynobj(obj) && ((JSRTDynObject *)jsrt_ptr(obj))->frozen) {
    /* Node's exact wording, property name included -- a frozen-write TypeError that did not say
     * WHICH property is the least useful half of the message (plan.md §8 step 2a(c)). */
    char msg[256];
    snprintf(msg, sizeof msg, "Cannot assign to read only property '%s' of object '#<Object>'", key);
    jsrt_throw_error(&jsrt_class_type_error, msg);
    return;
  }
  if (jsrt_is(obj, JSRT_TAG_CLOSURE) && jsrt_as_closure(obj)->klass != NULL) {
    /* A class object's statics write through the same slots the named spelling writes
     * (docs/VALUE.md §4.17); a setter runs with the class object as receiver. Node's strict-mode
     * answer to writing a getter-only name is a TypeError, and adding a NEW static is the same
     * growth a fixed shape refuses below (STA2004, Phase 8's surface). */
    const JSRTClosure *c = jsrt_as_closure(obj);
    const JSRTStaticEntry *entry = class_static_find(c->klass, key, true);
    if (entry != NULL) {
      if (entry->kind == JSRT_STATIC_SETTER) {
        /* A static accessor takes no receiver today, so `jsrt_call_with_this` drops `obj`
         * rather than letting it land in the setter's value parameter. */
        (void)jsrt_call_with_this(*entry->slot, obj, 1, &value);
        return;
      }
      /* A field an ANCESTOR declares, written through a subclass, becomes the subclass's own
       * property in JavaScript and leaves the ancestor's alone: that is growth too. */
      if (!class_static_is_own(c, entry)) {
        jsrt_panic("STA2004: a class object cannot grow a new static; planned for Phase 8");
      }
      *entry->slot = value;
      return;
    }
    if (class_static_other_half(c, key, true)) {
      char msg[256];
      snprintf(msg, sizeof msg, "Cannot set property %s of #<class %s> which has only a getter",
               key, c->name);
      jsrt_throw_error(&jsrt_class_type_error, msg);
      return;
    }
    jsrt_panic("STA2004: a class object cannot grow a new static; planned for Phase 8");
  }
  if (jsrt_is(obj, JSRT_TAG_CLOSURE)) {
    /* An ordinary function's own properties (plan-notes 310): `prototype` is its own slot, `name`
     * and `length` are read-only (compiled modules are strict, so the write throws), and anything
     * else lands in the function's property object, created on the first write. */
    JSRTClosure *c = function_record(obj);
    if (strcmp(key, "prototype") == 0 && (c->constructible || c->has_prototype)) {
      jsrt_gc_write(c);
      c->prototype = value;
      c->has_prototype = true;
      return;
    }
    if (strcmp(key, "name") == 0 || strcmp(key, "length") == 0) {
      char msg[256];
      snprintf(msg, sizeof msg, "Cannot assign to read only property '%s' of function '%s'", key,
               c->name);
      jsrt_throw_error(&jsrt_class_type_error, msg);
      return;
    }
    if (c->props == NULL) {
      JSRTDynObject *props = (JSRTDynObject *)jsrt_ptr(jsrt_dynobj_new());
      jsrt_gc_write(c);
      c->props = props;
    }
    store_prop(JSRT_BOX(JSRT_TAG_OBJECT, (uintptr_t)c->props), key, value, NULL, honor_accessor);
    return;
  }
  if (jsrt_is(obj, JSRT_TAG_ARRAY) && strcmp(key, "length") == 0) {
    array_set_length(obj, value);
    return;
  }
  if (!has_prop_table(obj)) {
    if (jsrt_is(obj, JSRT_TAG_OBJECT)) {
      if (fixed_set(obj, key, value)) {
        return;
      }
      if (jsrt_is_fixed_object(obj) && fixed_accessor_set(obj, key, value)) {
        return;
      }
      /* Growth (docs/VALUE.md §4.24): a name the class never declared lands in the overflow
       * table, created on the first such write. A frozen object is not extensible, and strict
       * code -- every compiled module -- throws Node's TypeError for adding to it. */
      if (jsrt_is_fixed_object(obj)) {
        JSRTObject *o = jsrt_as_object(obj);
        if (o->frozen && (o->extras == NULL || jsrt_shape_find(o->extras->shape, key) == NULL)) {
          char msg[256];
          snprintf(msg, sizeof msg, "Cannot add property %s, object is not extensible", key);
          jsrt_throw_error(&jsrt_class_type_error, msg);
          return;
        }
        if (o->extras == NULL) {
          JSRTDynObject *extras = (JSRTDynObject *)jsrt_ptr(jsrt_dynobj_new());
          jsrt_gc_write(o);
          o->extras = extras;
        }
        fixed_extras_set(obj, o->extras, key, value, honor_accessor);
        return;
      }
      jsrt_panic(
          "STA2004: a statically-shaped object cannot grow a new property; planned for Phase 8");
    }
    jsrt_throw_error(&jsrt_class_type_error, "Cannot set properties of a primitive");
    return;
  }
  const PropTable o = as_prop_table(obj, "set");
  if (ic != NULL && ic->shape == (*o.shape)) {
    write_own_slot(&(*o.slots)[ic->offset], key, obj, value, honor_accessor);
    return;
  }
  const JSRTShape *hit = jsrt_shape_find((*o.shape), key);
  if (hit != NULL) {
    if (ic != NULL) {
      ic->shape = (*o.shape);
      ic->offset = hit->offset;
    }
    write_own_slot(&(*o.slots)[hit->offset], key, obj, value, honor_accessor);
    return;
  }

  if (jsrt_is_dynobj(obj) && honor_accessor) {
    const jsrt_value inherited = inherited_accessor(obj, key);
    if (inherited != 0 && accessor_write(inherited, key, obj, value)) {
      return;
    }
  }

  /* New property: take (or build) the transition, and make its slot writable. */
  JSRTShape *next = jsrt_shape_transition((*o.shape), key);
  jsrt_shape_reserve(o.slots, o.capacity, next->offset);
  jsrt_gc_write(*o.slots);
  (*o.slots)[next->offset] = value;
  /* Transitions are not IC-cached: each object performs a given addition exactly once, so a
   * transition cache would only ever hit across objects — worth building when Phase 5 measures
   * construction-heavy dynamic code, not before. */
  (*o.shape) = next;
}

void jsrt_set_prop(jsrt_value obj, const char *key, jsrt_value value, JSRTIC *ic) {
  store_prop(obj, key, value, ic, true);
}

static const JSRTGcKind accessor_kind = JSRT_GC_VALUE_KIND("accessor", JSRT_GC_CYCLIC, offsetof(JSRTAccessorCell, get), offsetof(JSRTAccessorCell, set));

void jsrt_define_accessor(jsrt_value obj, const char *key, jsrt_value get, jsrt_value set) {
  JSRTAccessorCell *cell = JSRT_GC_NEW(JSRTAccessorCell, &accessor_kind);
  cell->cls = &jsrt_class_accessor;
  cell->get = get;
  cell->set = set;
  /* No IC: installation happens once per object at construction, so a cache would never hit. */
  store_prop(obj, key, JSRT_BOX(JSRT_TAG_OBJECT, (uintptr_t)cell), NULL, false);
}

bool jsrt_delete(jsrt_value obj, jsrt_value key) {
  if (jsrt_is_nullish(obj)) {
    jsrt_throw_error(&jsrt_class_type_error, "Cannot convert undefined or null to object");
    return false;
  }
  /* Compared, never stored on this call: the chain a removal replays already holds the
   * interned pointers. A miss must not enter the intern table (T16). */
  char *k = jsrt_shape_key_ephemeral(jsrt_to_string(key));
  bool answer = true;
  if (jsrt_is(obj, JSRT_TAG_ARRAY)) {
    uint32_t index = 0;
    /* `delete a[1]` leaves a HOLE that `1 in a` denies and iteration skips (docs/VALUE.md §4.4).
     * `length` is non-configurable: strict code throws Node's TypeError for it. */
    if (strcmp(k, "length") == 0) {
      jsrt_throw_error(&jsrt_class_type_error,
                       "Cannot delete property 'length' of [object Array]");
      answer = false;
    } else if (jsrt_key_is_array_index(k, &index)) {
      answer = jsrt_array_delete(obj, index);
    }
    if (!answer) {
      free(k);
      return false;
    }
  } else if (!has_prop_table(obj)) {
    /* A fixed layout is slots at compile-time offsets; a missing one has no encoding. Deleting a
     * key it never had is still `true` -- there was nothing to remove. Symmetric with STA2004,
     * and it lifts with the same Phase 8 dictionary-mode escape.
     *
     * FROZEN is the one fixed-shape delete with a right answer, and it is the answer: a frozen
     * property is non-configurable, so the spec's `delete` raises in strict mode and never has to
     * reach a representation the layout does not have (plan.md §8 step 2a(c), bucket 2704). */
    const JSRTDynObject *extras = jsrt_fixed_extras(obj);
    if (extras != NULL && jsrt_shape_find(extras->shape, k) != NULL) {
      free(k);
      return jsrt_delete(extras_value(extras), key);
    }
    if (jsrt_is(obj, JSRT_TAG_OBJECT) && fixed_has(obj, k)) {
      if (jsrt_as_object(obj)->frozen) {
        char msg[256];
        snprintf(msg, sizeof msg, "Cannot delete property '%s' of #<Object>", k);
        free(k);
        jsrt_throw_error(&jsrt_class_type_error, msg);
        return false;
      }
      free(k);
      jsrt_panic(
          "STA2007: a statically-shaped object cannot lose a property; planned for Phase 8");
    }
    free(k);
    return true;
  }
  const PropTable o = as_prop_table(obj, "delete");
  const JSRTShape *hit = jsrt_shape_find(*o.shape, k);
  if (hit == NULL) {
    /* Absent is `true` even on a frozen object: §13.5.1.2 asks [[Delete]], and deleting what is
     * not there succeeds. Only an existing non-configurable property raises. */
    free(k);
    return true;
  }
  /* A pending exception does not unwind C. Reject an existing frozen slot before removal. */
  if (jsrt_is(obj, JSRT_TAG_ARRAY) && !jsrt_array_writable(jsrt_as_array(obj))) {
    free(k);
    return false;
  }
  if (jsrt_is_dynobj(obj) && ((JSRTDynObject *)jsrt_ptr(obj))->frozen) {
    char msg[256];
    snprintf(msg, sizeof msg, "Cannot delete property '%s' of #<Object>", k);
    jsrt_throw_error(&jsrt_class_type_error, msg);
    answer = false;
  } else {
    jsrt_shape_remove(o.shape, *o.slots, hit);
  }
  free(k);
  return answer;
}

jsrt_value jsrt_dyn_index_get(jsrt_value obj, jsrt_value index, JSRTIC *ic) {
  if (jsrt_is(obj, JSRT_TAG_ARRAY)) {
    return jsrt_array_get(obj, index);
  }
  if (jsrt_is_uint8array(obj)) {
    return jsrt_uint8array_get(obj, index);
  }
  return jsrt_get_prop_value(obj, index, ic);
}

void jsrt_dyn_index_set(jsrt_value obj, jsrt_value index, jsrt_value value, JSRTIC *ic) {
  if (jsrt_is(obj, JSRT_TAG_ARRAY)) {
    /* An Unknown receiver is an Unknown-element view, so a write past the end may leave holes
     * (docs/VALUE.md §4.4). */
    jsrt_array_set_sparse(obj, index, value);
    return;
  }
  if (jsrt_is_uint8array(obj)) {
    jsrt_uint8array_put(obj, index, value);
    return;
  }
  jsrt_set_prop(obj, jsrt_shape_key(jsrt_to_string(index)), value, ic);
}
