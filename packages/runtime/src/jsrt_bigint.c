/* jsrt_bigint.c — BigInt primitive (issue #383). Heap object; no new NaN-box tag. */

#include "jsrt_value.h"

#include "jsrt.h"

#include <ctype.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef struct JSRTBigInt {
  const JSRTClass *cls;
  char *digits;
  bool negative;
} JSRTBigInt;

const JSRTClass jsrt_class_bigint = {"BigInt", 0, NULL, NULL, 0, NULL, NULL, NULL, NULL};

static void bigint_free(void *obj) {
  free(((JSRTBigInt *)obj)->digits);
}

static const JSRTGcKind bigint_kind =
    JSRT_GC_KIND("bigint", NULL, bigint_free, JSRT_GC_ACYCLIC, 0);

static JSRTBigInt *as_bi(jsrt_value v) {
  if (!jsrt_is(v, JSRT_TAG_OBJECT)) {
    return NULL;
  }
  JSRTObject *o = jsrt_as_object(v);
  return o->cls == &jsrt_class_bigint ? (JSRTBigInt *)o : NULL;
}

bool jsrt_is_bigint(jsrt_value v) {
  return as_bi(v) != NULL;
}

static void trim_mag(char *d) {
  size_t n = strlen(d);
  while (n > 1 && d[0] == '0') {
    memmove(d, d + 1, n--);
  }
}

static char *mag_calloc(size_t len) {
  char *out = calloc(len, 1);
  if (out == NULL) {
    jsrt_panic("out of memory for bigint");
  }
  return out;
}

/* Allocates digits inside the GC object by copying `digits`; callers keep temporaries separate. */
static JSRTBigInt *bi_new_copy(const char *digits, bool neg) {
  JSRTBigInt *b = JSRT_GC_NEW(JSRTBigInt, &bigint_kind);
  b->cls = &jsrt_class_bigint;
  if (digits == NULL || digits[0] == '\0') {
    b->digits = mag_calloc(2);
    b->digits[0] = '0';
    b->digits[1] = '\0';
  } else {
    size_t n = strlen(digits);
    b->digits = mag_calloc(n + 1);
    memcpy(b->digits, digits, n + 1);
  }
  trim_mag(b->digits);
  b->negative = strcmp(b->digits, "0") != 0 && neg;
  return b;
}

/* Copies then releases a magnitude buffer from add_mag/sub_mag/mul_mag10/parse scratch. */
static JSRTBigInt *bi_new_from_temp_mag(char *temp, bool neg) {
  JSRTBigInt *b = bi_new_copy(temp, neg);
  free(temp);
  return b;
}

static jsrt_value bi_box(JSRTBigInt *b) {
  return JSRT_BOX(JSRT_TAG_OBJECT, (uintptr_t)b);
}

static int cmp_mag(const char *a, const char *b) {
  size_t la = strlen(a);
  size_t lb = strlen(b);
  if (la != lb) {
    return la < lb ? -1 : 1;
  }
  return strcmp(a, b);
}

static char *add_mag(const char *a, const char *b) {
  size_t la = strlen(a);
  size_t lb = strlen(b);
  size_t n = la > lb ? la : lb;
  char *out = mag_calloc(n + 2);
  int carry = 0;
  for (size_t i = 0; i < n; i++) {
    int da = la > i ? a[la - 1 - i] - '0' : 0;
    int db = lb > i ? b[lb - 1 - i] - '0' : 0;
    int sum = da + db + carry;
    out[n - i] = (char)('0' + (sum % 10));
    carry = sum / 10;
  }
  if (carry) {
    out[0] = (char)('0' + carry);
    return out;
  }
  memmove(out, out + 1, n + 1);
  return out;
}

static char *mul_mag10(const char *digits) {
  if (strcmp(digits, "0") == 0) {
    char *zero = mag_calloc(2);
    zero[0] = '0';
    zero[1] = '\0';
    return zero;
  }
  char *doubled = add_mag(digits, digits);
  char *shifted = add_mag(doubled, doubled);
  free(doubled);
  char *eight = add_mag(shifted, shifted);
  free(shifted);
  char *sum = add_mag(eight, digits);
  free(eight);
  char *ten = add_mag(sum, digits);
  free(sum);
  return ten;
}

static char *sub_mag(const char *a, const char *b) {
  size_t la = strlen(a);
  char *out = mag_calloc(la + 1);
  int borrow = 0;
  for (size_t i = 0; i < la; i++) {
    int da = a[la - 1 - i] - '0' - borrow;
    int db = strlen(b) > i ? b[strlen(b) - 1 - i] - '0' : 0;
    if (da < db) {
      da += 10;
      borrow = 1;
    } else {
      borrow = 0;
    }
    out[la - 1 - i] = (char)('0' + (da - db));
  }
  trim_mag(out);
  return out;
}

jsrt_value jsrt_bigint_from_literal(const char *text, size_t len) {
  size_t n = len;
  if (n > 0 && text[n - 1] == 'n') {
    n--;
  }
  size_t i = 0;
  bool neg = false;
  if (i < n && text[i] == '-') {
    neg = true;
    i++;
  } else if (i < n && text[i] == '+') {
    i++;
  }
  if (i >= n) {
    jsrt_throw_error(&jsrt_class_syntax_error, "Invalid BigInt literal");
    return JSRT_UNDEFINED;
  }
  char *mag = mag_calloc(2);
  mag[0] = '0';
  mag[1] = '\0';
  for (; i < n; i++) {
    if (!isdigit((unsigned char)text[i])) {
      free(mag);
      jsrt_throw_error(&jsrt_class_syntax_error, "Invalid BigInt literal");
      return JSRT_UNDEFINED;
    }
    char *scaled = mul_mag10(mag);
    free(mag);
    char digit[2] = {text[i], '\0'};
    mag = add_mag(scaled, digit);
    free(scaled);
  }
  return bi_box(bi_new_from_temp_mag(mag, neg));
}

jsrt_value jsrt_bigint_from_number(jsrt_value v) {
  if (jsrt_is_bigint(v)) {
    JSRTBigInt *src = as_bi(v);
    return bi_box(bi_new_copy(src->digits, src->negative));
  }
  double d = jsrt_to_number(v);
  if (!isfinite(d) || d != trunc(d)) {
    jsrt_throw_error(&jsrt_class_range_error, "Cannot convert a number to a BigInt");
    return JSRT_UNDEFINED;
  }
  bool neg = d < 0.0 || (d == 0.0 && signbit(d));
  char buf[32];
  snprintf(buf, sizeof buf, "%llu", (unsigned long long)(uint64_t)fabs(d));
  return bi_box(bi_new_copy(buf, neg));
}

jsrt_value jsrt_bigint_from_value(uint32_t argc, const jsrt_value *argv, JSRTEnv *env) {
  (void)env;
  return jsrt_bigint_from_number(argc < 1 ? jsrt_number(0) : argv[0]);
}

static JSRTBigInt *do_add(JSRTBigInt *a, JSRTBigInt *b) {
  if (!a->negative && !b->negative) {
    return bi_new_from_temp_mag(add_mag(a->digits, b->digits), false);
  }
  if (a->negative && b->negative) {
    return bi_new_from_temp_mag(add_mag(a->digits, b->digits), true);
  }
  JSRTBigInt *pos = a->negative ? b : a;
  JSRTBigInt *neg = a->negative ? a : b;
  int c = cmp_mag(pos->digits, neg->digits);
  if (c < 0) {
    return bi_new_from_temp_mag(sub_mag(neg->digits, pos->digits), true);
  }
  if (c == 0) {
    return bi_new_copy("0", false);
  }
  return bi_new_from_temp_mag(sub_mag(pos->digits, neg->digits), false);
}

jsrt_value jsrt_bigint_add(jsrt_value a, jsrt_value b) {
  JSRTBigInt *ba = as_bi(a);
  JSRTBigInt *bb = as_bi(b);
  if (ba == NULL || bb == NULL) {
    jsrt_throw_error(&jsrt_class_type_error, "Cannot mix BigInt and other types");
    return JSRT_UNDEFINED;
  }
  return bi_box(do_add(ba, bb));
}

jsrt_value jsrt_bigint_sub(jsrt_value a, jsrt_value b) {
  JSRTBigInt *bb = as_bi(b);
  if (as_bi(a) == NULL || bb == NULL) {
    jsrt_throw_error(&jsrt_class_type_error, "Cannot mix BigInt and other types");
    return JSRT_UNDEFINED;
  }
  bool neg = strcmp(bb->digits, "0") != 0 ? !bb->negative : false;
  return jsrt_bigint_add(a, bi_box(bi_new_copy(bb->digits, neg)));
}

jsrt_value jsrt_bigint_neg(jsrt_value v) {
  JSRTBigInt *b = as_bi(v);
  if (b == NULL) {
    jsrt_throw_error(&jsrt_class_type_error, "Not a BigInt");
    return JSRT_UNDEFINED;
  }
  bool neg = strcmp(b->digits, "0") != 0 ? !b->negative : false;
  return bi_box(bi_new_copy(b->digits, neg));
}

bool jsrt_bigint_equals(jsrt_value a, jsrt_value b) {
  JSRTBigInt *ba = as_bi(a);
  JSRTBigInt *bb = as_bi(b);
  return ba != NULL && bb != NULL && ba->negative == bb->negative &&
         strcmp(ba->digits, bb->digits) == 0;
}

jsrt_value jsrt_bigint_to_string_radix(jsrt_value v, jsrt_value radix_arg) {
  JSRTBigInt *b = as_bi(v);
  if (b == NULL) {
    jsrt_throw_error(&jsrt_class_type_error, "Not a BigInt");
    return JSRT_UNDEFINED;
  }
  if (radix_arg != JSRT_UNDEFINED) {
    double rd = jsrt_to_number(radix_arg);
    if (!isfinite(rd) || rd != trunc(rd) || rd < 2 || rd > 36 || rd != 10) {
      jsrt_throw_error(&jsrt_class_range_error, "Invalid radix");
      return JSRT_UNDEFINED;
    }
  }
  size_t len = strlen(b->digits) + (b->negative ? 1u : 0u);
  char *out = malloc(len + 1);
  if (out == NULL) {
    jsrt_panic("out of memory");
  }
  if (b->negative) {
    out[0] = '-';
    strcpy(out + 1, b->digits);
  } else {
    strcpy(out, b->digits);
  }
  jsrt_value s = jsrt_string_from_utf8(out, len);
  free(out);
  return s;
}