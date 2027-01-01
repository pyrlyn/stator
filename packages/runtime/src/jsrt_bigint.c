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
  size_t lead = 0;
  while (d[lead] == '0' && d[lead + 1] != '\0') {
    lead++;
  }
  if (lead != 0) {
    const size_t rest = strlen(d + lead);
    memmove(d, d + lead, rest);
    d[rest] = '\0';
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
    const size_t n = strlen(digits);
    b->digits = mag_calloc(n + 1); /* zeroed, so the terminator is already in place */
    memcpy(b->digits, digits, n);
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

static bool is_zero_mag(const char *d) { return d[0] == '0' && d[1] == '\0'; }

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

static bool is_bigint_space(uint16_t ch) {
  return ch == 0x09 || ch == 0x0A || ch == 0x0B || ch == 0x0C || ch == 0x0D || ch == 0x20 ||
         ch == 0xA0 || ch == 0xFEFF || ch == 0x2028 || ch == 0x2029;
}

static char *mul_add_small(const char *digits, unsigned base, unsigned add) {
  const size_t len = strlen(digits);
  char *out = mag_calloc(len + 3);
  unsigned carry = add;
  for (size_t i = 0; i < len; i++) {
    const unsigned prod = (unsigned)(digits[len - 1 - i] - '0') * base + carry;
    out[len + 1 - i] = (char)('0' + (prod % 10u));
    carry = prod / 10u;
  }
  out[1] = (char)('0' + (carry % 10u));
  out[0] = (char)('0' + (carry / 10u));
  trim_mag(out);
  return out;
}

static int radix_digit(uint16_t ch, unsigned base) {
  if (ch > 127) {
    return -1;
  }
  static const char digits[] = "0123456789abcdef";
  const char *hit = strchr(digits, tolower((unsigned char)ch));
  if (hit == NULL) {
    return -1;
  }
  const unsigned val = (unsigned)(hit - digits);
  return val < base ? (int)val : -1;
}

/* Throws `before`, the value's text and `after` as one message. The value is a primitive. */
static jsrt_value throw_not_bigint(const JSRTClass *cls, const char *before, jsrt_value v,
                                   const char *after) {
  JSRT_FRAME(2);
  JSRT_LOCAL(0) = jsrt_builtin_to_string(v);
  JSRT_LOCAL(1) = jsrt_string_from_utf8(before, strlen(before));
  JSRT_LOCAL(0) = jsrt_string_concat(JSRT_LOCAL(1), JSRT_LOCAL(0));
  JSRT_LOCAL(1) = jsrt_string_from_utf8(after, strlen(after));
  JSRT_LOCAL(0) = jsrt_string_concat(JSRT_LOCAL(0), JSRT_LOCAL(1));
  jsrt_throw(jsrt_error_new(cls, JSRT_LOCAL(0)));
  JSRT_FRAME_POP();
  return JSRT_UNDEFINED;
}

/* StringToBigInt (§7.1.14), or NULL when the text is not a StringIntegerLiteral. */
static JSRTBigInt *parse_string(jsrt_value s) {
  uint32_t end = jsrt_string_length(s);
  uint32_t pos = 0;
  for (; pos < end && is_bigint_space(jsrt_string_char(s, pos)); pos++) {}
  for (; end > pos && is_bigint_space(jsrt_string_char(s, end - 1)); end--) {}
  if (pos >= end) {
    return bi_new_copy("0", false);
  }
  if (end - pos >= 2 && jsrt_string_char(s, pos) == '0') {
    uint16_t prefix = jsrt_string_char(s, pos + 1);
    unsigned base = 0;
    if (prefix == 'x' || prefix == 'X') {
      base = 16;
    } else if (prefix == 'o' || prefix == 'O') {
      base = 8;
    } else if (prefix == 'b' || prefix == 'B') {
      base = 2;
    }
    if (base != 0) {
      pos += 2;
      if (pos >= end) {
        return NULL;
      }
      char *mag = mag_calloc(2);
      mag[0] = '0';
      for (; pos < end; pos++) {
        int d = radix_digit(jsrt_string_char(s, pos), base);
        if (d < 0) {
          free(mag);
          return NULL;
        }
        char *next = mul_add_small(mag, base, (unsigned)d);
        free(mag);
        mag = next;
      }
      return bi_new_from_temp_mag(mag, false);
    }
  }
  bool neg = false;
  uint16_t first = jsrt_string_char(s, pos);
  if (first == '-') {
    neg = true;
    pos++;
  } else if (first == '+') {
    pos++;
  }
  if (pos >= end) {
    return NULL;
  }
  size_t count = (size_t)(end - pos);
  char *buf = mag_calloc(count + 1);
  for (size_t i = 0; i < count; i++) {
    uint16_t ch = jsrt_string_char(s, pos + (uint32_t)i);
    if (ch < '0' || ch > '9') {
      free(buf);
      return NULL;
    }
    buf[i] = (char)ch;
  }
  return bi_new_from_temp_mag(buf, neg);
}

jsrt_value jsrt_bigint_from_number(jsrt_value v) {
  if (jsrt_is_bigint(v)) {
    JSRTBigInt *src = as_bi(v);
    return bi_box(bi_new_copy(src->digits, src->negative));
  }
  if (v == JSRT_UNDEFINED || v == JSRT_NULL || jsrt_is_symbol(v)) {
    return throw_not_bigint(&jsrt_class_type_error, "Cannot convert ", v, " to a BigInt");
  }
  if (jsrt_is(v, JSRT_TAG_BOOL)) {
    return bi_box(bi_new_copy(jsrt_as_bool(v) ? "1" : "0", false));
  }
  if (jsrt_is(v, JSRT_TAG_STRING)) {
    JSRTBigInt *parsed = parse_string(v);
    return parsed == NULL
               ? throw_not_bigint(&jsrt_class_syntax_error, "Cannot convert ", v, " to a BigInt")
               : bi_box(parsed);
  }
  if (jsrt_is_object(v)) {
    JSRT_FRAME(1);
    JSRT_LOCAL(0) = jsrt_to_primitive(v, JSRT_HINT_NUMBER);
    const jsrt_value converted =
        jsrt_pending() ? JSRT_UNDEFINED : jsrt_bigint_from_number(JSRT_LOCAL(0));
    JSRT_FRAME_POP();
    return converted;
  }
  double d = jsrt_to_number(v);
  if (!isfinite(d) || d != trunc(d)) {
    return throw_not_bigint(&jsrt_class_range_error, "The number ", v,
                            " cannot be converted to a BigInt because it is not an integer");
  }
  bool neg = d < 0.0 || (d == 0.0 && signbit(d));
  char buf[320];
  snprintf(buf, sizeof buf, "%.0f", fabs(d));
  return bi_box(bi_new_copy(buf, neg));
}

jsrt_value jsrt_bigint_from_value(uint32_t argc, const jsrt_value *argv, JSRTEnv *env) {
  (void)env;
  return jsrt_bigint_from_number(argc < 1 ? JSRT_UNDEFINED : argv[0]);
}

static const char mix_message[] = "Cannot mix BigInt and other types, use explicit conversions";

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

/* Every BigInt binary operator: an operation over two BigInt operands answering the result, or
 * NULL once it has thrown. The operands are only read until the result's single allocation. */
typedef JSRTBigInt *(*BigIntOp)(JSRTBigInt *a, JSRTBigInt *b);

static JSRTBigInt *op_sub(JSRTBigInt *a, JSRTBigInt *b) {
  /* A negated view of `b` on the stack: allocating a negated copy first would leave the caller's
   * operands, unrooted NaN-boxed locals, exposed across that allocation. */
  JSRTBigInt negated = *b;
  negated.negative = !is_zero_mag(b->digits) && !b->negative;
  return do_add(a, &negated);
}

/* Schoolbook product of two decimal magnitudes. */
static char *mul_mag(const char *a, const char *b) {
  const size_t la = strlen(a);
  const size_t lb = strlen(b);
  unsigned *acc = calloc(la + lb, sizeof(unsigned));
  if (acc == NULL) {
    jsrt_panic("out of memory for bigint");
  }
  for (size_t i = 0; i < la; i++) {
    const unsigned da = (unsigned)(a[la - 1 - i] - '0');
    unsigned carry = 0;
    for (size_t j = 0; j < lb; j++) {
      const unsigned cell = acc[i + j] + da * (unsigned)(b[lb - 1 - j] - '0') + carry;
      acc[i + j] = cell % 10u;
      carry = cell / 10u;
    }
    /* A product of an la-digit and an lb-digit magnitude has at most la + lb digits, so the carry
     * is spent before k leaves the buffer; the bound states it. */
    for (size_t k = i + lb; carry != 0 && k < la + lb; k++) {
      const unsigned cell = acc[k] + carry;
      acc[k] = cell % 10u;
      carry = cell / 10u;
    }
  }
  char *out = mag_calloc(la + lb + 1);
  for (size_t i = 0; i < la + lb; i++) {
    out[i] = (char)('0' + acc[la + lb - 1 - i]);
  }
  free(acc);
  trim_mag(out);
  return out;
}

/* Truncating long division of decimal magnitudes; `b` is not zero. Both results are malloc'd. */
static void divmod_mag(const char *a, const char *b, char **quotient, char **remainder) {
  const size_t la = strlen(a);
  char *q = mag_calloc(la + 1);
  /* The running remainder never exceeds b * 10, so strlen(b) + 2 digits always hold it. */
  char *r = mag_calloc(strlen(b) + 3);
  r[0] = '0';
  for (size_t i = 0; i < la; i++) {
    const size_t lr = strlen(r);
    if (is_zero_mag(r)) {
      r[0] = a[i];
    } else {
      r[lr] = a[i];
      r[lr + 1] = '\0';
    }
    char count = '0';
    while (cmp_mag(r, b) >= 0) {
      char *less = sub_mag(r, b);
      strcpy(r, less);
      free(less);
      count++;
    }
    q[i] = count;
  }
  trim_mag(q);
  *quotient = q;
  *remainder = r;
}

static JSRTBigInt *op_mul(JSRTBigInt *a, JSRTBigInt *b) {
  return bi_new_from_temp_mag(mul_mag(a->digits, b->digits), a->negative != b->negative);
}

/* §6.1.6.2.5 BigInt::divide truncates toward zero; §6.1.6.2.6 BigInt::remainder takes the
 * dividend's sign. One long division answers both. */
static JSRTBigInt *divide(JSRTBigInt *a, JSRTBigInt *b, bool want_remainder) {
  if (is_zero_mag(b->digits)) {
    jsrt_throw_error(&jsrt_class_range_error, "Division by zero");
    return NULL;
  }
  char *q = NULL;
  char *r = NULL;
  divmod_mag(a->digits, b->digits, &q, &r);
  const bool negative = want_remainder ? a->negative : a->negative != b->negative;
  free(want_remainder ? q : r);
  return bi_new_from_temp_mag(want_remainder ? r : q, negative);
}

static JSRTBigInt *op_div(JSRTBigInt *a, JSRTBigInt *b) { return divide(a, b, false); }

static JSRTBigInt *op_rem(JSRTBigInt *a, JSRTBigInt *b) { return divide(a, b, true); }

/* V8's BigInt::kMaxLengthBits: a result past it throws rather than allocating. */
#define BIGINT_MAX_BITS ((double)(1u << 30))

/* §6.1.6.2.3 BigInt::exponentiate by squaring. Bases 0 and 1 answer for any exponent (-1 by
 * parity); any other base checks the result's bit length against V8's limit first. */
static JSRTBigInt *op_pow(JSRTBigInt *a, JSRTBigInt *b) {
  if (b->negative) {
    jsrt_throw_error(&jsrt_class_range_error, "Exponent must be positive");
    return NULL;
  }
  const char *e = b->digits;
  const size_t le = strlen(e);
  const bool odd = ((e[le - 1] - '0') & 1) != 0;
  if (is_zero_mag(e)) {
    return bi_new_copy("1", false);
  }
  if (is_zero_mag(a->digits) || strcmp(a->digits, "1") == 0) {
    return bi_new_copy(a->digits, a->negative && odd);
  }
  const double base_bits = ((double)strlen(a->digits) - 1.0) * 3.321928094887362 + 1.0;
  if (le > 10 || strtod(e, NULL) * base_bits > BIGINT_MAX_BITS) {
    jsrt_throw_error(&jsrt_class_range_error, "Maximum BigInt size exceeded");
    return NULL;
  }
  unsigned long long exponent = strtoull(e, NULL, 10);
  char *result = mag_calloc(2);
  result[0] = '1';
  char *square = mag_calloc(strlen(a->digits) + 1);
  strcpy(square, a->digits);
  while (exponent != 0) {
    if ((exponent & 1u) != 0) {
      char *next = mul_mag(result, square);
      free(result);
      result = next;
    }
    exponent >>= 1;
    if (exponent != 0) {
      char *next = mul_mag(square, square);
      free(square);
      square = next;
    }
  }
  free(square);
  return bi_new_from_temp_mag(result, a->negative && odd);
}

static jsrt_value binary(jsrt_value a, jsrt_value b, BigIntOp op) {
  JSRTBigInt *ba = as_bi(a);
  JSRTBigInt *bb = as_bi(b);
  if (ba == NULL || bb == NULL) {
    jsrt_throw_error(&jsrt_class_type_error, mix_message);
    return JSRT_UNDEFINED;
  }
  JSRTBigInt *result = op(ba, bb);
  return result == NULL ? JSRT_UNDEFINED : bi_box(result);
}

/* The exported entry points differ only in the operation; a macro keeps them one line each. */
#define BIGINT_BINARY_ENTRY(name, op) \
  jsrt_value jsrt_bigint_##name(jsrt_value a, jsrt_value b) { return binary(a, b, op); }

BIGINT_BINARY_ENTRY(add, do_add)
BIGINT_BINARY_ENTRY(sub, op_sub)
BIGINT_BINARY_ENTRY(mul, op_mul)
BIGINT_BINARY_ENTRY(div, op_div)
BIGINT_BINARY_ENTRY(mod, op_rem)
BIGINT_BINARY_ENTRY(pow, op_pow)

jsrt_value jsrt_bigint_neg(jsrt_value v) {
  JSRTBigInt *b = as_bi(v);
  if (b == NULL) {
    jsrt_throw_error(&jsrt_class_type_error, "Not a BigInt");
    return JSRT_UNDEFINED;
  }
  bool neg = strcmp(b->digits, "0") != 0 ? !b->negative : false;
  return bi_box(bi_new_copy(b->digits, neg));
}

static int cmp_signed(const JSRTBigInt *a, const JSRTBigInt *b) {
  if (a->negative != b->negative) {
    return a->negative ? -1 : 1;
  }
  const int c = cmp_mag(a->digits, b->digits);
  return a->negative ? -c : c;
}

/* `a` against a primitive, exactly: a fraction or an infinity is never rounded into a BigInt, and
 * the BigInt is never rounded into a double. */
static bool order_against(const JSRTBigInt *a, jsrt_value v, int *order) {
  if (jsrt_is_bigint(v) || jsrt_is(v, JSRT_TAG_STRING)) {
    const JSRTBigInt *b = jsrt_is_bigint(v) ? as_bi(v) : parse_string(v);
    if (b != NULL) {
      *order = cmp_signed(a, b);
    }
    return b != NULL;
  }
  const double d = jsrt_to_number(v);
  if (isnan(d)) {
    return false;
  }
  if (isinf(d)) {
    *order = d > 0.0 ? -1 : 1;
    return true;
  }
  const double whole = trunc(d);
  *order = cmp_signed(a, as_bi(jsrt_bigint_from_number(jsrt_number(whole))));
  if (*order == 0 && d != whole) {
    *order = d > whole ? -1 : 1;
  }
  return true;
}

bool jsrt_bigint_order(jsrt_value a, jsrt_value b, int *order) {
  if (jsrt_is_bigint(a)) {
    return order_against(as_bi(a), b, order);
  }
  const bool ordered = order_against(as_bi(b), a, order);
  *order = -*order;
  return ordered;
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