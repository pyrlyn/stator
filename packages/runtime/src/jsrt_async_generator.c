/* Async generator objects for compiled `async function*` (ECMA-262 §27.6). */
#include "jsrt.h"
#include "jsrt_value.h"
#include <stdint.h>
#include <string.h>
typedef enum { AG_START=0, AG_SUSPENDED_YIELD=1, AG_EXECUTING=2, AG_AWAITING_RETURN=3, AG_COMPLETED=4 } AgStatus;
const JSRTClass jsrt_class_async_generator = {"AsyncGenerator", 0, NULL, NULL, 0, NULL, NULL, NULL, NULL};
JSRT_GC_TRACE(async_generator_trace, JSRTAsyncGenerator, g) { visit(g->env); jsrt_gc_visit_value(g->queue, visit); }
static const JSRTGcKind async_generator_kind = JSRT_GC_KIND("async generator", async_generator_trace, NULL, JSRT_GC_CYCLIC, 1);
static JSRTAsyncGenerator *as_ag(jsrt_value v) { return (JSRTAsyncGenerator *)jsrt_ptr(v); }
static AgStatus ag_status(JSRTAsyncGenerator *g) { return (AgStatus)g->status; }
static void ag_set_status(JSRTAsyncGenerator *g, AgStatus s) { g->status = (uint8_t)s; }
static jsrt_value *ag_queue(JSRTAsyncGenerator *g) { return jsrt_as_array(g->queue)->elements; }
static uint32_t ag_queue_len(JSRTAsyncGenerator *g) { return jsrt_as_array(g->queue)->length; }
static void ag_complete(JSRTAsyncGenerator *g, jsrt_value value, bool done, bool rejected) {
  if (ag_queue_len(g) == 0) return;
  const jsrt_value promise = ag_queue(g)[2];
  const jsrt_value settled = rejected ? value : jsrt_iterator_result(value, done);
  jsrt_promise_settle(promise, settled, rejected);
  const uint32_t rest = ag_queue_len(g) > 3 ? ag_queue_len(g) - 3 : 0;
  g->queue = rest == 0 ? jsrt_array_new(0, NULL) : jsrt_array_new(rest, ag_queue(g) + 3);
}
static void ag_drain(JSRTAsyncGenerator *g);
static void ag_run(JSRTAsyncGenerator *g, jsrt_value sent, uint8_t mode);
static void ag_return_settled(void *state, jsrt_value value, bool rejected) {
  JSRTAsyncGenerator *g = (JSRTAsyncGenerator *)state;
  ag_set_status(g, AG_COMPLETED); ag_complete(g, value, true, rejected); ag_drain(g);
}
static void ag_after_resume(JSRTAsyncGenerator *g) {
  if (jsrt_pending()) { ag_set_status(g, AG_COMPLETED); ag_complete(g, jsrt_take_exception(), true, true); ag_drain(g); return; }
  if (g->awaiting) return;
  if (ag_status(g) == AG_SUSPENDED_YIELD) return;
  if (ag_status(g) == AG_COMPLETED) ag_drain(g);
}
static void ag_await_settled(void *state, jsrt_value value, bool rejected) {
  JSRTAsyncGenerator *g = (JSRTAsyncGenerator *)state; g->awaiting = false; g->resume(g, value, rejected); ag_after_resume(g);
}
static void ag_run(JSRTAsyncGenerator *g, jsrt_value sent, uint8_t mode) {
  g->inject = mode; g->awaiting = false; g->resume(g, sent, false); ag_after_resume(g);
}
static void ag_drain(JSRTAsyncGenerator *g) {
  while (ag_queue_len(g) > 0) {
    const uint8_t mode = (uint8_t)jsrt_to_number(ag_queue(g)[0]); const jsrt_value value = ag_queue(g)[1];
    AgStatus s = ag_status(g);
    if (s == AG_START && mode != JSRT_GEN_INJECT_NONE) { ag_set_status(g, AG_COMPLETED); s = AG_COMPLETED; }
    if (s == AG_COMPLETED) {
      switch (mode) {
      case JSRT_GEN_INJECT_NONE: ag_complete(g, JSRT_UNDEFINED, true, false); break;
      case JSRT_GEN_INJECT_THROW: ag_complete(g, value, true, true); break;
      default: ag_set_status(g, AG_AWAITING_RETURN); {
        const jsrt_value p = jsrt_promise_resolve(value);
        if (jsrt_pending()) { ag_set_status(g, AG_COMPLETED); ag_complete(g, jsrt_take_exception(), true, true); break; }
        jsrt_promise_subscribe(p, ag_return_settled, g); return;
      }}
      continue;
    }
    ag_set_status(g, AG_EXECUTING); ag_run(g, value, mode); return;
  }
}
jsrt_value jsrt_async_generator_new(JSRTEnv *env, JSRTAgResume resume) {
  JSRTAsyncGenerator *g = JSRT_GC_NEW(JSRTAsyncGenerator, &async_generator_kind);
  *g = (JSRTAsyncGenerator){.cls = &jsrt_class_async_generator, .env = env, .resume = resume, .queue = jsrt_array_new(0, NULL), .status = AG_START};
  return JSRT_BOX(JSRT_TAG_OBJECT, (uintptr_t)g);
}
void jsrt_ag_yield(JSRTAsyncGenerator *self, jsrt_value value) { ag_set_status(self, AG_SUSPENDED_YIELD); ag_complete(self, value, false, false); }
void jsrt_ag_await(JSRTAsyncGenerator *self, jsrt_value awaited) { self->awaiting = true; jsrt_promise_subscribe(jsrt_promise_resolve(awaited), ag_await_settled, self); }
void jsrt_ag_body_return(JSRTAsyncGenerator *self, jsrt_value value) { ag_set_status(self, AG_COMPLETED); ag_complete(self, value, true, false); }
void jsrt_ag_body_throw(JSRTAsyncGenerator *self, jsrt_value reason) { ag_set_status(self, AG_COMPLETED); ag_complete(self, reason, true, true); }
jsrt_value jsrt_ag_enqueue(jsrt_value gen, uint8_t mode, jsrt_value value) {
  const jsrt_value promise = jsrt_promise_new();
  if (!jsrt_is_async_generator(gen)) { jsrt_throw_error(&jsrt_class_type_error, "AsyncGenerator method called on incompatible receiver"); return JSRT_UNDEFINED; }
  JSRTAsyncGenerator *g = as_ag(gen);
  (void)jsrt_array_push(g->queue, jsrt_number((double)mode)); (void)jsrt_array_push(g->queue, value); (void)jsrt_array_push(g->queue, promise);
  const AgStatus s = ag_status(g); if (s != AG_EXECUTING && s != AG_AWAITING_RETURN) ag_drain(g); return promise;
}
typedef jsrt_value (*GenProtocolFn)(jsrt_value, jsrt_value);
static jsrt_value gen_protocol_bound(uint32_t argc, const jsrt_value *argv, JSRTEnv *env) {
  const GenProtocolFn fn = (GenProtocolFn)(uintptr_t)jsrt_to_number(env->slots[1]); return fn(env->slots[0], jsrt_arg(argc, argv, 0));
}
static bool generator_protocol_member(jsrt_value gen, const char *key, jsrt_value *out, GenProtocolFn next, GenProtocolFn close, GenProtocolFn thr) {
  GenProtocolFn fn = NULL;
  if (strcmp(key, "next") == 0) fn = next; else if (strcmp(key, "return") == 0) fn = close; else if (strcmp(key, "throw") == 0) fn = thr; else return false;
  *out = jsrt_bound_method(gen, (uint32_t)(uintptr_t)fn, gen_protocol_bound, 1, key); return true;
}
static jsrt_value protocol_dispatch(jsrt_value it, jsrt_value value, uint8_t async_mode, jsrt_value (*sync)(jsrt_value, jsrt_value)) {
<<<<<<< HEAD
  if (jsrt_is_async_generator(it)) return jsrt_ag_enqueue(it, async_mode, value);
=======
  if (jsrt_is_async_generator(it)) {
    return jsrt_ag_enqueue(it, async_mode, value);
  }
>>>>>>> origin/main
  return sync(it, value);
}
bool jsrt_generator_member(jsrt_value gen, const char *key, jsrt_value *out) {
  if (!jsrt_is_generator(gen) && !jsrt_is_async_generator(gen)) return false;
  return generator_protocol_member(gen, key, out, &jsrt_protocol_next, &jsrt_protocol_close, &jsrt_protocol_throw);
}
/* jscpd:ignore-start */
jsrt_value jsrt_protocol_next(jsrt_value it, jsrt_value sent) { return protocol_dispatch(it, sent, JSRT_GEN_INJECT_NONE, jsrt_iterator_next); }
jsrt_value jsrt_protocol_close(jsrt_value it, jsrt_value value) { return protocol_dispatch(it, value, JSRT_GEN_INJECT_RETURN, jsrt_generator_close); }
jsrt_value jsrt_protocol_throw(jsrt_value it, jsrt_value value) { return protocol_dispatch(it, value, JSRT_GEN_INJECT_THROW, jsrt_generator_throw); }
/* jscpd:ignore-end */
