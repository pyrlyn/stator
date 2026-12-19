//! Promise.all uses the same subscription queue as await. Subscribe before requesting the
//! next item, even if a later step will reject the whole operation.
const common = @import("jsrt_concurrent.zig");
const gc = @import("jsrt_gc.zig");
const alloc = @import("jsrt_alloc.zig");
const c = common.c;
const Value = common.Value;
const undef = c.JSRT_UNDEFINED;

const All = struct {
    results: Value,
    promise: Value,
    remaining: u32 = 0,

    fn trace(all: *All, visit: c.jsrt_gc_visit_fn) void {
        gc.visitValues(&.{ all.results, all.promise }, visit);
    }
};

const Element = struct {
    all: *All,
    index: u32,

    fn trace(element: *Element, visit: c.jsrt_gc_visit_fn) void {
        visit.?(element.all);
    }

    fn settle(raw: ?*anyopaque, value: Value, rejected: bool) callconv(.c) void {
        const element: *Element = @ptrCast(@alignCast(raw.?));
        const all = element.all;
        if (rejected) return c.jsrt_promise_settle(all.promise, value, true);
        c.jsrt_array_set(all.results, c.jsrt_number(@floatFromInt(element.index)), value);
        all.remaining -= 1;
        if (all.remaining == 0) c.jsrt_promise_settle(all.promise, all.results, false);
    }
};

const all_kind = gc.kind(All, "Promise.all", All.trace, null, .{});
const element_kind = gc.kind(Element, "Promise.all element", Element.trace, null, .{});

fn step(iterator: Value, next: Value, out: *Value) bool {
    if (next == undef) return c.jsrt_iterator_step(iterator, out);
    out.* = c.jsrt_call_with_this(next, iterator, 0, null);
    if (c.jsrt_pending()) return false;
    if (!c.jsrt_is_object(out.*)) {
        c.jsrt_throw_error(&c.jsrt_class_type_error, "Iterator result is not an object");
        return false;
    }
    const done = c.jsrt_get_prop(out.*, "done", null);
    if (c.jsrt_pending() or c.jsrt_truthy(done)) return false;
    out.* = c.jsrt_get_prop(out.*, "value", null);
    return !c.jsrt_pending();
}

export fn jsrt_promise_all(iterable: Value) Value {
    var frame: common.Roots(7) = .{};
    frame.open(.{ iterable, undef, undef, undef, undef, undef, undef });
    defer frame.pop();
    const s = &frame.slots;
    s[1] = c.jsrt_promise_new();
    if (c.jsrt_pending()) return undef;
    s[2] = alloc.jsrt_array_new(0, null);
    const all = common.allocate(All, &all_kind);
    all.* = .{ .promise = s[1], .results = s[2] };
    s[3] = common.box(all);
    s[0] = c.jsrt_get_iterator_record(iterable, &s[4]);
    // Reactions are always queued. Until the walk finishes remaining is also the next index.
    while (!c.jsrt_pending() and step(s[0], s[4], &s[5])) {
        _ = c.jsrt_array_push(all.results, undef);
        s[5] = c.jsrt_promise_resolve(s[5]);
        const element = common.allocate(Element, &element_kind);
        element.* = .{ .all = all, .index = all.remaining };
        s[6] = common.box(element);
        all.remaining += 1;
        c.jsrt_promise_subscribe(s[5], Element.settle, element);
    }
    // GetIterator and IteratorStepValue failures reject directly, without calling return().
    if (c.jsrt_pending()) {
        s[5] = c.jsrt_take_exception();
        c.jsrt_promise_settle(all.promise, s[5], true);
    } else if (all.remaining == 0) {
        c.jsrt_promise_settle(all.promise, all.results, false);
    }
    return all.promise;
}
