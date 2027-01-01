/* print_errors.c — a standard error's printed form and its own keys (runtime/tests/print_errors.ts).
 *
 * `message` and `cause` are non-enumerable in Node and `name` is inherited, so every own-key walk
 * -- keys, JSON, spread -- answers nothing for them while `in` still sees them; a cause is a key
 * only when the options bag had one. Node prints a stackless error as `[Name: message]`. */

#include "corpus.h"

static jsrt_value make(const JSRTClass *cls, const char *message, jsrt_value cause, bool has_cause) {
  jsrt_value options = JSRT_UNDEFINED;
  if (has_cause) {
    options = jsrt_dynobj_new();
    jsrt_set_prop(options, "cause", cause, NULL);
  }
  return jsrt_error_new_ex(cls, str(message), options);
}

static void show(jsrt_value e) {
  jsrt_print(e);
  jsrt_print(jsrt_array_new(1, &e));
  jsrt_print(jsrt_object_keys(e));
  jsrt_print(jsrt_object_get_own_property_names(e));
  jsrt_print(jsrt_json_stringify(e));
  const jsrt_value in[2] = {jsrt_bool(jsrt_has_prop(e, "cause")), jsrt_bool(jsrt_has_prop(e, "message"))};
  jsrt_print_many(2, in);
  jsrt_print(jsrt_dynobj_spread(jsrt_dynobj_new(), e));
}

/* `class AppError extends Error { code = 1 }` as the compiler lays it out: the error's slots, then
 * the class's own. */
static const char *const sub_fields[] = {"name", "message", "cause", "code"};
static const JSRTClass app_error = {.name = "AppError", .field_count = 4, .fields = sub_fields, .parent = &jsrt_class_error};
static const JSRTClass problem = {.name = "Problem", .field_count = 4, .fields = sub_fields, .parent = &jsrt_class_type_error};

static jsrt_value sub(const JSRTClass *cls, const char *message, double code, jsrt_value options) {
  const jsrt_value e = jsrt_object_new(cls);
  jsrt_error_super_init(e, str(message), options);
  jsrt_as_object(e)->fields[3] = num(code);
  return e;
}

int main(void) {
  show(make(&jsrt_class_error, "plain", JSRT_UNDEFINED, false));
  show(make(&jsrt_class_type_error, "", JSRT_UNDEFINED, false));
  show(make(&jsrt_class_range_error, "with cause", num(42), true));
  show(make(&jsrt_class_error, "nested", make(&jsrt_class_syntax_error, "inner", JSRT_UNDEFINED, false), true));

  show(sub(&app_error, "sub", 1, JSRT_UNDEFINED));
  const jsrt_value options = jsrt_dynobj_new();
  jsrt_set_prop(options, "cause", num(42), NULL);
  show(sub(&app_error, "sub", 1, options));
  show(sub(&problem, "odd", 2, JSRT_UNDEFINED));
  const jsrt_value own = sub(&app_error, "own", 1, JSRT_UNDEFINED);
  jsrt_as_object(own)->fields[JSRT_ERROR_SLOT_NAME] = str("Custom");
  jsrt_print(own);
  return 0;
}
