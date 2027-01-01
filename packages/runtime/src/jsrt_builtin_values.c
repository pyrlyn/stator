/* Builtin constructors and prototypes as VALUES, and the builtin-receiver methods an Unknown
 * receiver reads by name (docs/VALUE.md §4.24).
 *
 * `ctor === Date`, `[].filter(Boolean)`, `o === Object.prototype`: the compiler lowers each
 * global constructor read as a value to `jsrt_builtin_ctor(name)`, and `X.prototype` to
 * `jsrt_builtin_proto(name)`. Both are interned per name, so identity comparison is exact, and
 * `v.constructor` on a builtin value answers the same interned object. The three conversion
 * constructors (`Boolean`, `Number`, `String`) are callable and convert; every other one throws
 * the TypeError Node throws for a class constructor called without `new`, and none of them is
 * constructible -- the compiler only admits them where they are compared or passed. */
#include "jsrt.h"
#include "jsrt_value.h"
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static const char *const BUILTIN_NAMES[] = {
    "Object",  "Array",       "Boolean",  "Number",     "String",  "Date",
    "RegExp",  "Map",         "Set",      "WeakMap",    "WeakSet", "ArrayBuffer",
    "DataView", "Uint8Array", "Promise",  "Function",   "Error",
};
#define BUILTIN_COUNT (sizeof BUILTIN_NAMES / sizeof BUILTIN_NAMES[0])

/* Interned once per name and kept in static storage, which the collector scans as a root. */
static jsrt_value ctor_cache[BUILTIN_COUNT];
static jsrt_value proto_cache[BUILTIN_COUNT];

/* The builtin closures here keep their table row in env slot 1 (slot 0 is the bound receiver). */
static uint32_t closure_row(const JSRTEnv *env) { return (uint32_t)jsrt_to_number(env->slots[1]); }

static int builtin_index(const char *name) {
  for (size_t i = 0; i < BUILTIN_COUNT; i++) {
    if (strcmp(BUILTIN_NAMES[i], name) == 0) {
      return (int)i;
    }
  }
  return -1;
}

static jsrt_value ctor_call(uint32_t argc, const jsrt_value *argv, JSRTEnv *env) {
  const uint32_t row = closure_row(env);
  const char *name = BUILTIN_NAMES[row];
  const jsrt_value argument = jsrt_arg(argc, argv, 0);
  if (strcmp(name, "Boolean") == 0) {
    return jsrt_bool(argc > 0 && jsrt_truthy(argument));
  }
  if (strcmp(name, "Number") == 0) {
    return argc == 0 ? jsrt_number(0) : jsrt_number(jsrt_to_number(argument));
  }
  if (strcmp(name, "String") == 0) {
    return argc == 0 ? jsrt_string_from_utf8("", 0) : jsrt_to_string(argument);
  }
  char message[256];
  (void)snprintf(message, sizeof message,
                 "calling the builtin %s through a value is not supported by this runtime", name);
  jsrt_throw_error(&jsrt_class_type_error, message);
  return JSRT_UNDEFINED;
}

jsrt_value jsrt_builtin_ctor(const char *name) {
  const int i = builtin_index(name);
  if (i < 0) {
    jsrt_panic("jsrt_builtin_ctor: unknown builtin");
  }
  if (ctor_cache[i] == 0) {
    ctor_cache[i] = jsrt_bound_method(JSRT_UNDEFINED, (uint32_t)i, ctor_call, 1, BUILTIN_NAMES[i]);
  }
  return ctor_cache[i];
}

bool jsrt_builtin_ctor_static(jsrt_value fn, const char *key, jsrt_value *out) {
  static jsrt_value string_raw;
  if (strcmp(key, "raw") != 0 || fn != ctor_cache[builtin_index("String")]) {
    return false;
  }
  if (string_raw == 0) {
    string_raw = jsrt_closure_new(jsrt_string_raw, 1, "raw", NULL, false);
  }
  *out = string_raw;
  return true;
}

jsrt_value jsrt_builtin_proto(const char *name) {
  const int i = builtin_index(name);
  if (i < 0) {
    jsrt_panic("jsrt_builtin_proto: unknown builtin");
  }
  if (proto_cache[i] == 0) {
    proto_cache[i] = jsrt_dynobj_new();
  }
  return proto_cache[i];
}

/* The builtin name `v.constructor` answers for a builtin value, or NULL. Plain dynamic objects
 * are answered by the caller after the prototype walk misses, so an own or inherited
 * `constructor` still shadows. */
static const char *builtin_kind_name(jsrt_value v) {
  if (jsrt_is(v, JSRT_TAG_ARRAY)) {
    return "Array";
  }
  if (jsrt_is_uint8array(v)) {
    return "Uint8Array";
  }
  /* A primitive's `constructor` is its wrapper's, read through the prototype (§20.1.3.1). */
  if (jsrt_is_number(v)) {
    return "Number";
  }
  if (jsrt_is(v, JSRT_TAG_STRING)) {
    return "String";
  }
  if (v == JSRT_TRUE || v == JSRT_FALSE) {
    return "Boolean";
  }
  if (jsrt_is_arraybuffer(v)) {
    return "ArrayBuffer";
  }
  if (!jsrt_is(v, JSRT_TAG_OBJECT)) {
    return NULL;
  }
  const JSRTClass *cls = jsrt_as_object(v)->cls;
  if (cls == &jsrt_class_map) {
    return "Map";
  }
  if (cls == &jsrt_class_set) {
    return "Set";
  }
  if (cls == &jsrt_class_weakmap) {
    return "WeakMap";
  }
  if (cls == &jsrt_class_weakset) {
    return "WeakSet";
  }
  if (cls == &jsrt_class_date) {
    return "Date";
  }
  if (cls == &jsrt_class_regexp) {
    return "RegExp";
  }
  if (cls == &jsrt_class_promise) {
    return "Promise";
  }
  return NULL;
}

bool jsrt_builtin_constructor_of(jsrt_value v, jsrt_value *out) {
  const char *name = builtin_kind_name(v);
  if (name == NULL) {
    return false;
  }
  *out = jsrt_builtin_ctor(name);
  return true;
}

/* The generated-code entry points: the name arrives as a string literal value. */
static jsrt_value lookup_by_value(jsrt_value name, jsrt_value (*lookup)(const char *)) {
  char *key = jsrt_shape_key_ephemeral(name);
  const jsrt_value out = lookup(key);
  free(key);
  return out;
}

jsrt_value jsrt_builtin_ctor_value(jsrt_value name) {
  return lookup_by_value(name, jsrt_builtin_ctor);
}

jsrt_value jsrt_builtin_proto_value(jsrt_value name) {
  return lookup_by_value(name, jsrt_builtin_proto);
}

/* `ArrayBuffer.isView(v)` (§25.1.5.1): true for a view on a buffer. Uint8Array is the one view
 * this runtime has. */
jsrt_value jsrt_arraybuffer_is_view(jsrt_value v) { return jsrt_bool(jsrt_is_uint8array(v)); }

/* -------------------------------------------- Map/Set/Date methods on an Unknown receiver */

enum {
  COLL_HAS,
  COLL_GET,
  COLL_SET,
  COLL_ADD,
  COLL_DELETE,
  COLL_CLEAR,
  COLL_KEYS,
  COLL_VALUES,
  COLL_ENTRIES,
  COLL_FOR_EACH,
  DATE_GET_TIME,
  DATE_VALUE_OF,
  DATE_TO_ISO_STRING,
  PROMISE_THEN,
  PROMISE_CATCH,
  PROMISE_FINALLY,
};

static jsrt_value builtin_method_call(uint32_t argc, const jsrt_value *argv, JSRTEnv *env) {
  const jsrt_value self = env->slots[0];
  const uint32_t row = closure_row(env);
  const jsrt_value a = jsrt_arg(argc, argv, 0);
  const bool is_map = jsrt_is(self, JSRT_TAG_OBJECT) && jsrt_as_object(self)->cls == &jsrt_class_map;
  switch (row) {
    case COLL_HAS:
      return jsrt_bool(jsrt_map_has(self, a));
    case COLL_GET:
      return jsrt_map_get(self, a);
    case COLL_SET:
      return jsrt_map_set(self, a, jsrt_arg(argc, argv, 1));
    case COLL_ADD:
      return jsrt_set_add(self, a);
    case COLL_DELETE:
      return jsrt_bool(jsrt_map_delete(self, a));
    case COLL_CLEAR:
      return jsrt_map_clear(self);
    case COLL_KEYS:
    case COLL_VALUES:
    case COLL_ENTRIES: {
      /* keys, values, entries run in the same order in these rows and in the stable iterator
       * kinds jsrt_value.h fixes, so the row's offset picks the kind for either collection. */
      const uint32_t first = is_map ? JSRT_ITER_MAP_KEYS : JSRT_ITER_SET_KEYS;
      return jsrt_iterator_new(self, (uint8_t)(first + (row - COLL_KEYS)));
    }
    case COLL_FOR_EACH:
      return is_map ? jsrt_map_for_each(self, a) : jsrt_set_for_each(self, a);
    case DATE_GET_TIME:
    case DATE_VALUE_OF:
      return jsrt_date_get_time(self);
    case DATE_TO_ISO_STRING:
      return jsrt_date_to_iso_string(self);
    case PROMISE_THEN:
      return jsrt_promise_then(self, a, jsrt_arg(argc, argv, 1));
    case PROMISE_CATCH:
      return jsrt_promise_then(self, JSRT_UNDEFINED, a);
    case PROMISE_FINALLY:
      return jsrt_promise_finally(self, a);
    default:
      jsrt_panic("builtin_method_call: bad row");
  }
}

typedef struct {
  const char *name;
  uint32_t row;
  uint32_t length;
} MethodRow;

static const MethodRow MAP_ROWS[] = {
    {"has", COLL_HAS, 1},       {"get", COLL_GET, 1},         {"set", COLL_SET, 2},
    {"delete", COLL_DELETE, 1}, {"clear", COLL_CLEAR, 0},     {"keys", COLL_KEYS, 0},
    {"values", COLL_VALUES, 0}, {"entries", COLL_ENTRIES, 0}, {"forEach", COLL_FOR_EACH, 1},
};
static const MethodRow SET_ROWS[] = {
    {"has", COLL_HAS, 1},       {"add", COLL_ADD, 1},         {"delete", COLL_DELETE, 1},
    {"clear", COLL_CLEAR, 0},   {"keys", COLL_KEYS, 0},       {"values", COLL_VALUES, 0},
    {"entries", COLL_ENTRIES, 0}, {"forEach", COLL_FOR_EACH, 1},
};
static const MethodRow DATE_ROWS[] = {
    {"getTime", DATE_GET_TIME, 0},
    {"valueOf", DATE_VALUE_OF, 0},
    {"toISOString", DATE_TO_ISO_STRING, 0},
};
static const MethodRow PROMISE_ROWS[] = {
    {"then", PROMISE_THEN, 2},
    {"catch", PROMISE_CATCH, 1},
    {"finally", PROMISE_FINALLY, 1},
};

static bool find_row(const MethodRow *rows, size_t n, jsrt_value self, const char *key,
                     jsrt_value *out) {
  for (size_t i = 0; i < n; i++) {
    if (strcmp(rows[i].name, key) == 0) {
      *out = jsrt_bound_method(self, rows[i].row, builtin_method_call, rows[i].length, rows[i].name);
      return true;
    }
  }
  return false;
}

bool jsrt_builtin_member(jsrt_value obj, const char *key, jsrt_value *out) {
  if (!jsrt_is(obj, JSRT_TAG_OBJECT)) {
    return false;
  }
  const JSRTClass *cls = jsrt_as_object(obj)->cls;
  if (cls == &jsrt_class_map || cls == &jsrt_class_set) {
    if (strcmp(key, "size") == 0) {
      *out = jsrt_map_size(obj);
      return true;
    }
    return cls == &jsrt_class_map
               ? find_row(MAP_ROWS, sizeof MAP_ROWS / sizeof MAP_ROWS[0], obj, key, out)
               : find_row(SET_ROWS, sizeof SET_ROWS / sizeof SET_ROWS[0], obj, key, out);
  }
  if (cls == &jsrt_class_date || cls == &jsrt_class_promise) {
    const bool date = cls == &jsrt_class_date;
    const size_t rows = date ? sizeof DATE_ROWS : sizeof PROMISE_ROWS;
    return find_row(date ? DATE_ROWS : PROMISE_ROWS, rows / sizeof(MethodRow), obj, key, out);
  }
  if (jsrt_generator_member(obj, key, out)) {
    return true;
  }
  return false;
}

/* ----------------------------------------------- Function.prototype.call / apply, bound */

static jsrt_value function_call_call(uint32_t argc, const jsrt_value *argv, JSRTEnv *env) {
  const jsrt_value fn = env->slots[0];
  const bool apply = jsrt_to_number(env->slots[1]) == 1.0;
  const jsrt_value receiver = jsrt_arg(argc, argv, 0);
  if (!apply) {
    return jsrt_call_with_this(fn, receiver, argc > 0 ? argc - 1U : 0U, argc > 0 ? argv + 1 : argv);
  }
  const jsrt_value list = jsrt_arg(argc, argv, 1);
  if (jsrt_is_nullish(list)) {
    return jsrt_call_with_this(fn, receiver, 0, NULL);
  }
  if (!jsrt_is(list, JSRT_TAG_ARRAY)) {
    jsrt_throw_error(&jsrt_class_type_error, "CreateListFromArrayLike called on non-object");
    return JSRT_UNDEFINED;
  }
  const JSRTArray *array = jsrt_as_array(list);
  return jsrt_call_with_this(fn, receiver, array->length, array->elements);
}

jsrt_value jsrt_function_call_method(jsrt_value fn, bool apply) {
  return jsrt_bound_method(fn, apply ? 1U : 0U, function_call_call, apply ? 2U : 1U,
                           apply ? "apply" : "call");
}

/* ------------------------------------------------ Function.prototype.bind (§20.2.3.2) */

/* A bound function is a plain closure over this env (docs/VALUE.md §4.16): the one representation
 * `bind` may add, so `typeof`, `call`, `apply` and a second `bind` need no case of their own.
 * The interpreter builds its bound functions here too (packages/engine/src/builtins.zig
 * `fnBind`), so compiled and interpreted code see through each other's. */
enum { BOUND_TARGET = 0, BOUND_THIS = 1, BOUND_ARGS = 2, BOUND_SLOTS = 3 };

static jsrt_value bound_call(uint32_t argc, const jsrt_value *argv, JSRTEnv *env);

static const JSRTEnv *bound_env(jsrt_value fn) {
  if (!jsrt_is(fn, JSRT_TAG_CLOSURE) || jsrt_as_closure(fn)->fn != bound_call) {
    return NULL;
  }
  return jsrt_as_closure(fn)->env;
}

bool jsrt_is_bound_function(jsrt_value fn) { return bound_env(fn) != NULL; }

jsrt_value jsrt_bound_target(jsrt_value fn) { return bound_env(fn)->slots[BOUND_TARGET]; }

/* The bound arguments, then the call's own, as a GC array for a caller that roots it. */
static jsrt_value bound_arguments(const JSRTEnv *env, uint32_t argc, const jsrt_value *argv) {
  const JSRTArray *bound = jsrt_as_array(env->slots[BOUND_ARGS]);
  const jsrt_value all = jsrt_array_new(bound->length, bound->elements);
  for (uint32_t i = 0; i < argc; i++) {
    (void)jsrt_array_push(all, argv[i]);
  }
  return all;
}

/* The same list as a malloc'd vector the caller frees. It needs no rooting: the bound env and the
 * caller's argv already hold every value in it, and neither changes during the call. */
static jsrt_value *bound_vector(const JSRTEnv *env, uint32_t argc, const jsrt_value *argv,
                                uint32_t *count) {
  const JSRTArray *bound = jsrt_as_array(env->slots[BOUND_ARGS]);
  *count = bound->length + argc;
  jsrt_value *all = malloc(((size_t)*count + 1U) * sizeof *all);
  if (all == NULL) {
    jsrt_panic("out of memory calling a bound function");
  }
  for (uint32_t i = 0; i < bound->length; i++) {
    all[i] = bound->elements[i];
  }
  for (uint32_t i = 0; i < argc; i++) {
    all[bound->length + i] = argv[i];
  }
  return all;
}

static jsrt_value bound_call(uint32_t argc, const jsrt_value *argv, JSRTEnv *env) {
  uint32_t count = 0;
  jsrt_value *all = bound_vector(env, argc, argv, &count);
  const jsrt_value out =
      jsrt_call_with_this(env->slots[BOUND_TARGET], env->slots[BOUND_THIS], count, all);
  free(all);
  return out;
}

jsrt_value jsrt_bound_arguments(jsrt_value fn, uint32_t argc, const jsrt_value *argv) {
  return bound_arguments(bound_env(fn), argc, argv);
}

/* §10.4.1.2 [[Construct]]: the bound receiver is ignored and the target constructs. */
jsrt_value jsrt_bound_construct(jsrt_value fn, uint32_t argc, const jsrt_value *argv) {
  const JSRTEnv *env = bound_env(fn);
  uint32_t count = 0;
  jsrt_value *all = bound_vector(env, argc, argv, &count);
  const jsrt_value out = jsrt_construct(env->slots[BOUND_TARGET], count, all);
  free(all);
  return out;
}

/* `"bound " + target.name`, interned because a closure's name must outlive the program. */
static const char *bound_name(jsrt_value target) {
  const jsrt_value name = jsrt_get_prop(target, "name", NULL);
  char *text = jsrt_is(name, JSRT_TAG_STRING) ? jsrt_shape_key_ephemeral(name) : NULL;
  const char *inner = text != NULL ? text : "";
  const size_t len = strlen("bound ") + strlen(inner);
  char *joined = malloc(len + 1);
  if (joined == NULL) {
    jsrt_panic("out of memory naming a bound function");
  }
  (void)snprintf(joined, len + 1, "bound %s", inner);
  free(text);
  const char *interned = jsrt_shape_key(jsrt_string_from_utf8(joined, len));
  free(joined);
  return interned;
}

/* §20.2.3.2 steps 4-6: the target's `length` less the bound arguments, never below zero. */
static uint32_t bound_length(jsrt_value target, uint32_t bound) {
  const jsrt_value length = jsrt_get_prop(target, "length", NULL);
  if (!jsrt_is_number(length)) {
    return 0;
  }
  const double rest = jsrt_number_value(length) - (double)bound;
  return isnan(rest) || rest <= 0 ? 0U : rest >= 4294967295.0 ? UINT32_MAX : (uint32_t)rest;
}

static jsrt_value function_bind_call(uint32_t argc, const jsrt_value *argv, JSRTEnv *env) {
  const jsrt_value target = env->slots[0];
  const uint32_t extra = argc > 0 ? argc - 1U : 0U;
  const char *name = bound_name(target);
  const uint32_t length = bound_length(target, extra);
  const jsrt_value args = jsrt_array_new(extra, argc > 0 ? argv + 1 : argv);
  /* Until jsrt_closure_new returns, only this C frame names the env, as in jsrt_bound_method. */
  JSRTEnv *bound = jsrt_env_new(NULL, BOUND_SLOTS);
  bound->slots[BOUND_THIS] = jsrt_arg(argc, argv, 0);
  bound->slots[BOUND_TARGET] = target;
  bound->slots[BOUND_ARGS] = args;
  return jsrt_closure_new(bound_call, length, name, bound, false);
}

jsrt_value jsrt_function_bind_method(jsrt_value fn) {
  return jsrt_bound_method(fn, 0U, function_bind_call, 1U, "bind");
}

/* ------------------------------------------- Object.prototype methods as values (`has.call`) */

/* `Object.prototype`'s methods, then `toString` of the builtin prototypes that have their own. Every
 * closure takes its receiver as argument zero, so one interned value per row serves all receivers
 * and `o.hasOwnProperty === Object.prototype.hasOwnProperty` holds. */
enum {
  PROTO_HAS_OWN,
  PROTO_TO_STRING,
  PROTO_VALUE_OF,
  PROTO_IS_PROTOTYPE_OF,
  PROTO_IS_ENUMERABLE,
  PROTO_TO_LOCALE_STRING,
  PROTO_KIND_TO_STRING,
  PROTO_ROWS,
};
static const struct {
  const char *name;
  uint32_t length;
} PROTO_METHODS[PROTO_ROWS] = {
    {"hasOwnProperty", 1},       {"toString", 0},       {"valueOf", 0},  {"isPrototypeOf", 1},
    {"propertyIsEnumerable", 1}, {"toLocaleString", 0}, {"toString", 0},
};

static jsrt_value object_tag(jsrt_value self) {
  /* Object.prototype.toString (§20.1.3.6): the builtin tag, with no Symbol.toStringTag. */
  const char *tag = "Object";
  if (self == JSRT_UNDEFINED) {
    tag = "Undefined";
  } else if (self == JSRT_NULL) {
    tag = "Null";
  } else if (jsrt_is(self, JSRT_TAG_ARRAY)) {
    tag = "Array";
  } else if (jsrt_is(self, JSRT_TAG_CLOSURE)) {
    tag = "Function";
  } else if (jsrt_is(self, JSRT_TAG_STRING)) {
    tag = "String";
  } else if (jsrt_is_number(self)) {
    tag = "Number";
  } else if (self == JSRT_TRUE || self == JSRT_FALSE) {
    tag = "Boolean";
  } else if (jsrt_is_date(self)) {
    tag = "Date";
  } else if (jsrt_is_regexp(self)) {
    tag = "RegExp";
  } else if (jsrt_is(self, JSRT_TAG_OBJECT) && jsrt_instanceof(self, &jsrt_class_error)) {
    tag = "Error";
  } else {
    const char *kind = builtin_kind_name(self);
    if (kind != NULL && (strcmp(kind, "Map") == 0 || strcmp(kind, "Set") == 0 ||
                         strcmp(kind, "Promise") == 0 || strcmp(kind, "Uint8Array") == 0 ||
                         strcmp(kind, "ArrayBuffer") == 0 || strcmp(kind, "WeakMap") == 0 ||
                         strcmp(kind, "WeakSet") == 0)) {
      tag = kind;
    }
  }
  char buf[64];
  const int n = snprintf(buf, sizeof buf, "[object %s]", tag);
  return jsrt_string_from_utf8(buf, (size_t)n);
}

/* §20.1.3.3: whether `self` is on the prototype chain of `v`. */
static bool is_prototype_of(jsrt_value self, jsrt_value v) {
  if (!jsrt_is_object(v) || !jsrt_is_object(self)) {
    return false;
  }
  do {
    v = jsrt_object_get_prototype_of(v);
    if (v == self) {
      return true;
    }
  } while (v != JSRT_NULL);
  return false;
}

static jsrt_value object_proto_call(uint32_t argc, const jsrt_value *argv, JSRTEnv *env) {
  const uint32_t row = closure_row(env);
  const jsrt_value self = jsrt_arg(argc, argv, 0);
  const jsrt_value argument = jsrt_arg(argc, argv, 1);
  if (row == PROTO_TO_STRING) {
    return object_tag(self);
  }
  if (jsrt_is_nullish(self)) {
    jsrt_throw_error(&jsrt_class_type_error, "Cannot convert undefined or null to object");
    return JSRT_UNDEFINED;
  }
  switch (row) {
    case PROTO_HAS_OWN:
      return jsrt_object_has_own(self, argument);
    case PROTO_IS_PROTOTYPE_OF:
      return jsrt_bool(is_prototype_of(self, argument));
    case PROTO_IS_ENUMERABLE:
      return jsrt_object_property_is_enumerable(self, argument);
    case PROTO_TO_LOCALE_STRING:
      /* §20.1.3.5 is Invoke(this, "toString"). */
      return jsrt_call_with_this(jsrt_get_prop(self, "toString", NULL), self, 0, NULL);
    case PROTO_KIND_TO_STRING:
      return jsrt_builtin_to_string(self);
    default: /* PROTO_VALUE_OF */
      return self;
  }
}

static jsrt_value object_proto_cache[PROTO_ROWS];

static jsrt_value object_proto_row(uint32_t row) {
  if (object_proto_cache[row] == 0) {
    JSRTEnv *env = jsrt_env_new(NULL, 2);
    env->slots[0] = JSRT_UNDEFINED;
    env->slots[1] = jsrt_number((double)row);
    object_proto_cache[row] = jsrt_closure_new(object_proto_call, PROTO_METHODS[row].length,
                                               PROTO_METHODS[row].name, env, true);
  }
  return object_proto_cache[row];
}

/* The row of `name` among Object.prototype's own methods, or PROTO_ROWS. */
static uint32_t object_proto_index(const char *name) {
  uint32_t row = 0;
  while (row < PROTO_KIND_TO_STRING && strcmp(PROTO_METHODS[row].name, name) != 0) {
    row++;
  }
  return row < PROTO_KIND_TO_STRING ? row : PROTO_ROWS;
}

jsrt_value jsrt_object_proto_method(const char *name) {
  const uint32_t row = object_proto_index(name);
  if (row == PROTO_ROWS) {
    jsrt_panic("jsrt_object_proto_method: unknown method");
  }
  return object_proto_row(row);
}

/* False only for an object whose chain ends in `null`: `Object.create(null)` and what derives from
 * it. Every other chain ends at Object.prototype. */
static bool reaches_object_proto(jsrt_value v) {
  while (jsrt_is_dynobj(v)) {
    const JSRTDynObject *o = (const JSRTDynObject *)jsrt_ptr(v);
    if (o->proto == 0) {
      return o->cls != &jsrt_class_null_proto;
    }
    v = o->proto;
  }
  return true;
}

bool jsrt_object_proto_member(jsrt_value v, const char *key, jsrt_value *out) {
  uint32_t row = object_proto_index(key);
  if (row == PROTO_ROWS || !reaches_object_proto(v)) {
    return false;
  }
  const bool plain = jsrt_is_dynobj(v) || jsrt_is_fixed_object(v);
  if (row == PROTO_TO_LOCALE_STRING && !plain) {
    return false; /* Array, Date, Number and the typed arrays format by locale themselves */
  }
  if (row == PROTO_TO_STRING) {
    if (!jsrt_is(v, JSRT_TAG_OBJECT)) {
      return false; /* a function's source text is not kept (docs/VALUE.md §4.16) */
    }
    if (!plain || jsrt_instanceof(v, &jsrt_class_error)) {
      row = PROTO_KIND_TO_STRING;
    }
  }
  *out = object_proto_row(row);
  return true;
}

jsrt_value jsrt_object_proto_method_value(jsrt_value name) {
  return lookup_by_value(name, jsrt_object_proto_method);
}
