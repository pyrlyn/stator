/* Symbol values: interned strings prefixed with `__@`, matching the Phase-14 engine. */
#include "jsrt.h"
#include "jsrt_value.h"

#include <inttypes.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static uint64_t symbol_counter;

bool jsrt_is_symbol(jsrt_value v) {
  if (!jsrt_is(v, JSRT_TAG_STRING)) {
    return false;
  }
  /* Read the first three code units in place: a symbol is a string that starts with "__@". Going
   * through a UTF-8 shape key would abort on a string holding U+0000 (STA2005), and every typeof
   * or print of a plain string asks this question. */
  const JSString *str = (const JSString *)jsrt_ptr(v);
  return str->length >= 3 && str->data[0] == '_' && str->data[1] == '_' && str->data[2] == '@';
}

static const char *symbol_description(const char *payload) {
  const char *rest = payload + 3;
  if (strncmp(rest, "sym:", 4) == 0) {
    const char *colon = strchr(rest + 4, ':');
    return colon == NULL ? "" : colon + 1;
  }
  if (strncmp(rest, "for:", 4) == 0) {
    return rest + 4;
  }
  return rest;
}

jsrt_value jsrt_symbol_to_string(jsrt_value sym) {
  char *payload = jsrt_shape_key_ephemeral(sym);
  if (payload == NULL) {
    return jsrt_string_from_utf8("Symbol()", 8);
  }
  char buf[512];
  const int n = snprintf(buf, sizeof buf, "Symbol(%s)", symbol_description(payload));
  free(payload);
  return jsrt_string_from_utf8(buf, (size_t)(n < 0 ? 0 : n));
}

jsrt_value jsrt_symbol_new(jsrt_value description) {
  symbol_counter++;
  const char *desc = "";
  char *owned = NULL;
  if (description != JSRT_UNDEFINED) {
    const jsrt_value text = jsrt_to_string(description);
    if (jsrt_pending()) {
      return JSRT_UNDEFINED;
    }
    owned = jsrt_shape_key_ephemeral(text);
    if (owned != NULL) {
      desc = owned;
    }
  }
  char buf[512];
  const int n = snprintf(buf, sizeof buf, "__@sym:%" PRIu64 ":%s", symbol_counter, desc);
  if (owned != NULL) {
    free(owned);
  }
  return jsrt_string_from_utf8(buf, (size_t)(n < 0 ? 0 : n));
}
