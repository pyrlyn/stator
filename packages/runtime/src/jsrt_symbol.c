/* Symbol values: interned strings prefixed with `__@`, matching the Phase-14 engine. */
#include "jsrt.h"
#include "jsrt_value.h"

#include <inttypes.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static uint64_t symbol_counter;

static bool string_has_ascii_prefix(jsrt_value v, const char *prefix) {
  const uint32_t len = jsrt_string_length(v);
  const size_t plen = strlen(prefix);
  if ((size_t)len < plen) {
    return false;
  }
  for (size_t i = 0; i < plen; i++) {
    if (jsrt_string_char(v, (uint32_t)i) != (uint16_t)(unsigned char)prefix[i]) {
      return false;
    }
  }
  return true;
}

bool jsrt_is_symbol(jsrt_value v) {
  if (!jsrt_is(v, JSRT_TAG_STRING)) {
    return false;
  }
  return string_has_ascii_prefix(v, "__@");
}

bool jsrt_key_is_symbol(const char *key) { return strncmp(key, "__@", 3) == 0; }

const char *jsrt_symbol_key_description(const char *payload) {
  const char *rest = payload + 3;
  /* The one well-known symbol the frontend names statically. */
  if (strcmp(rest, "iterator") == 0) {
    return "Symbol.iterator";
  }
  if (strncmp(rest, "sym:", 4) == 0) {
    const char *colon = strchr(rest + 4, ':');
    return colon == NULL ? "" : colon + 1;
  }
  if (strncmp(rest, "for:", 4) == 0) {
    return rest + 4;
  }
  return rest;
}

const char *jsrt_function_display_name(const JSRTClosure *closure) {
  return strcmp(closure->name, "__@iterator") == 0 ? "[Symbol.iterator]" : closure->name;
}

jsrt_value jsrt_symbol_to_string(jsrt_value sym) {
  char *payload = jsrt_shape_key_ephemeral(sym);
  if (payload == NULL) {
    return jsrt_string_from_utf8("Symbol()", 8);
  }
  char buf[512];
  const int n = snprintf(buf, sizeof buf, "Symbol(%s)", jsrt_symbol_key_description(payload));
  free(payload);
  return jsrt_string_from_utf8(buf, (size_t)(n < 0 ? 0 : n));
}

jsrt_value jsrt_symbol_description(jsrt_value sym) {
  char *payload = jsrt_shape_key_ephemeral(sym);
  const char *text = jsrt_symbol_key_description(payload);
  const bool none = *text == '\0' && payload[strlen(payload) - 1] != ':';
  const jsrt_value answer = none ? JSRT_UNDEFINED : jsrt_string_from_utf8(text, strlen(text));
  free(payload);
  return answer;
}

jsrt_value jsrt_to_property_key(jsrt_value v) {
  return jsrt_is_symbol(v) ? v : jsrt_to_string(v);
}

const char *jsrt_key_text(const char *key, char buf[JSRT_KEY_TEXT]) {
  if (!jsrt_key_is_symbol(key)) {
    return key;
  }
  snprintf(buf, JSRT_KEY_TEXT, "Symbol(%s)", jsrt_symbol_key_description(key));
  return buf;
}

jsrt_value jsrt_symbol_new(jsrt_value description) {
  symbol_counter++;
  if (description == JSRT_UNDEFINED) {
    /* No colon, so the description reads back `undefined` and not the empty string. */
    char bare[32];
    const int length = snprintf(bare, sizeof bare, "__@sym:%" PRIu64, symbol_counter);
    return jsrt_string_from_utf8(bare, (size_t)length);
  }
  const jsrt_value text = jsrt_to_string(description);
  if (jsrt_pending()) {
    return JSRT_UNDEFINED;
  }
  char *desc = jsrt_shape_key_ephemeral(text);
  char buf[512];
  const int n = snprintf(buf, sizeof buf, "__@sym:%" PRIu64 ":%s", symbol_counter, desc);
  free(desc);
  return jsrt_string_from_utf8(buf, (size_t)(n < 0 ? 0 : n));
}
