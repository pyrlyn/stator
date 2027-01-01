//! Promise.all and Promise.race use the same subscription queue as await. Subscribe before requesting the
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
    /// Reactions are always queued, so until the walk finishes this is also the next index.
    remaining: u32 = 0,

    fn open(promise: Value, slot: *Value) *All {
        slot.* = alloc.jsrt_array_new(0, null);
        const all = common.allocate(All, &all_kind);
        all.* = .{ .promise = promise, .results = slot.* };
        slot.* = common.box(all);
        return all;
    }

    fn add(all: *All, item: Value, slot: *Value) void {
        _ = c.jsrt_array_push(all.results, undef);
        const element = common.allocate(Element, &element_kind);
        element.* = .{ .all = all, .index = all.remaining };
        slot.* = common.box(element);
        all.remaining += 1;
        c.jsrt_promise_subscribe(item, Element.settle, element);
    }

    fn close(all: *All) void {
        if (all.remaining == 0) c.jsrt_promise_settle(all.promise, all.results, false);
    }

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

/// The promise itself is the reaction state: the first item to settle settles it. An empty input
/// leaves it pending.
const Race = struct {
    promise: Value,

    fn open(promise: Value, _: *Value) Race {
        return .{ .promise = promise };
    }

    fn add(race: Race, item: Value, _: *Value) void {
        c.jsrt_promise_subscribe(item, settle, @ptrFromInt(race.promise));
    }

    fn close(_: Race) void {}

    fn settle(raw: ?*anyopaque, value: Value, rejected: bool) callconv(.c) void {
        c.jsrt_promise_settle(@intFromPtr(raw), value, rejected);
    }
};

/// Hands every item of `iterable` to the combinator as a promise. `open` and `add` each get a
/// rooted slot for what they allocate.
fn combine(comptime Combinator: type, iterable: Value) Value {
    var frame: common.Roots(6) = .{};
    frame.open(.{ iterable, undef, undef, undef, undef, undef });
    defer frame.pop();
    const s = &frame.slots;
    s[1] = c.jsrt_promise_new();
    if (c.jsrt_pending()) return undef;
    const combinator = Combinator.open(s[1], &s[2]);
    s[0] = c.jsrt_get_iterator_record(iterable, &s[3]);
    while (!c.jsrt_pending() and step(s[0], s[3], &s[4])) {
        s[4] = c.jsrt_promise_resolve(s[4]);
        combinator.add(s[4], &s[5]);
    }
    // GetIterator and IteratorStepValue failures reject directly, without calling return().
    if (c.jsrt_pending()) {
        s[4] = c.jsrt_take_exception();
        c.jsrt_promise_settle(s[1], s[4], true);
    } else combinator.close();
    return s[1];
}

export fn jsrt_promise_all(iterable: Value) Value {
    return combine(All, iterable);
}

export fn jsrt_promise_race(iterable: Value) Value {
    return combine(Race, iterable);
}
