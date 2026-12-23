//! String storage: flat strings, and the append buffer behind `s += x` (docs/VALUE.md §2,
//! plan.md §9 Task 6.23, F12).
//!
//! A flat string is one pointer-free block: the JSString header, then its own code units, with
//! `data` pointing at them. Nothing in it is a reference the collector must follow, so it is an
//! atomic allocation.
//!
//! Concatenation used to copy both operands every time, so a string built by `+=` in a loop cost
//! O(n^2). Now a string that is itself the result of a concatenation grows through an append
//! buffer: one block of code units with spare capacity, and `used`, the end of the longest string
//! viewing it. Every string over a buffer is a prefix of it (`data` is the buffer's first unit), so
//! writing past `used` changes no string anyone holds. Appending onto the string whose length IS
//! `used` -- the one the loop just made -- writes in place and allocates only a header. Appending
//! onto an older, shorter prefix of the same buffer cannot (its next units belong to someone
//! else), so it copies into a fresh buffer, as any other string does. Capacity doubles, so the
//! copies cost O(n) in total.
//!
//! Several headers share one append buffer, so the buffer is a collected object of its own, not
//! storage a header owns: each header names it in `buffer` and its kind traces that reference.
//! Neither can reach a cycle, so both kinds are acyclic.

const std = @import("std");
const concurrent = @import("jsrt_concurrent.zig");
var append_lock: std.c.pthread_mutex_t = .{};
const mem = @import("jsrt_mem.zig");
const gc = @import("jsrt_gc.zig");
const c = mem.c;

/// Below this many code units a concatenation result stays flat even when it grows a string:
/// copying a short string is cheaper than a buffer, and most concatenations are short.
const reserve_floor: u32 = 64;

const Buffer = extern struct {
    capacity: u32,
    used: u32,

    fn units(self: *Buffer) [*]u16 {
        return @ptrCast(@alignCast(@as([*]u8, @ptrCast(self)) + @sizeOf(Buffer)));
    }
};

const flat_kind = gc.kind(anyopaque, "string", null, null, .{ .cyclic = false });
const buffer_kind = gc.kind(anyopaque, "string buffer", null, null, .{ .cyclic = false });
const view_kind = gc.kind(c.JSString, "string", traceView, null, .{ .cyclic = false });

fn traceView(s: *c.JSString, visit: c.jsrt_gc_visit_fn) void {
    visit.?(s.buffer);
}

fn box(s: *c.JSString) c.jsrt_value {
    return c.JSRT_BOX(c.JSRT_TAG_STRING, @intFromPtr(s));
}

fn unbox(v: c.jsrt_value) *c.JSString {
    return @ptrFromInt(v & mem.payload_mask);
}

fn units(s: *const c.JSString) []const u16 {
    return s.data[0..s.length];
}

export fn jsrt_string_alloc(len: u32) *c.JSString {
    const block: [*]u8 = @ptrCast(gc.alloc(@sizeOf(c.JSString) + @as(usize, len) * @sizeOf(u16), &flat_kind));
    const s: *c.JSString = @ptrCast(@alignCast(block));
    s.* = .{
        .length = len,
        .flags = 0,
        .data = @ptrCast(@alignCast(block + @sizeOf(c.JSString))),
        .buffer = null,
    };
    return s;
}

/// A header viewing the first `len` units of `buf`.
fn view(buf: *Buffer, len: u32) c.jsrt_value {
    const s: *c.JSString = @ptrCast(@alignCast(gc.alloc(@sizeOf(c.JSString), &view_kind)));
    s.* = .{ .length = len, .flags = c.JSRT_STRING_GROWN, .data = buf.units(), .buffer = buf };
    return box(s);
}

fn newBuffer(len: u32) *Buffer {
    const capacity: u32 = @min(@max(len *| 2, 2 * reserve_floor), c.JSRT_MAX_STRING_LENGTH);
    const block = gc.alloc(@sizeOf(Buffer) + @as(usize, capacity) * @sizeOf(u16), &buffer_kind);
    const buf: *Buffer = @ptrCast(@alignCast(block));
    buf.* = .{ .capacity = capacity, .used = 0 };
    return buf;
}

/// `a + b` for two strings. Past the maximum string length it leaves Node's catchable
/// `RangeError: Invalid string length` pending and answers the empty string, so a caller that
/// reads the answer before its pending check still holds a string.
export fn jsrt_string_concat(a: c.jsrt_value, b: c.jsrt_value) c.jsrt_value {
    // Concatenation cannot publish a worker. The same permanent transition that guards the
    // collector is set before any other thread can observe an append buffer.
    const shared = gc.isConcurrent();
    if (shared) concurrent.lock(&append_lock);
    defer if (shared) concurrent.unlock(&append_lock);
    // The emitter and jsrt_op_add reach here only with two strings; anything else is a compiler bug.
    if (!c.jsrt_is(a, c.JSRT_TAG_STRING) or !c.jsrt_is(b, c.JSRT_TAG_STRING)) {
        c.jsrt_panic("jsrt_string_concat: an operand is not a string");
    }
    const sa = unbox(a);
    const sb = unbox(b);
    if (sb.length == 0) return a;
    if (sa.length == 0) return b;
    if (@as(u64, sa.length) + sb.length > c.JSRT_MAX_STRING_LENGTH) {
        c.jsrt_throw_error(&c.jsrt_class_range_error, "Invalid string length");
        return box(jsrt_string_alloc(0));
    }
    const len = sa.length + sb.length;
    if (sa.buffer) |raw| {
        const buf: *Buffer = @ptrCast(@alignCast(raw));
        if (buf.used == sa.length and len <= buf.capacity) {
            // `b` may be `a` itself, or another prefix of this buffer: it ends at or before
            // `used`, so the copy never reads a unit it writes.
            @memcpy(buf.units()[buf.used..len], units(sb));
            buf.used = len;
            return view(buf, len);
        }
    }
    if (len >= reserve_floor and (sa.buffer != null or sa.flags & c.JSRT_STRING_GROWN != 0)) {
        const buf = newBuffer(len);
        @memcpy(buf.units()[0..sa.length], units(sa));
        @memcpy(buf.units()[sa.length..len], units(sb));
        buf.used = len;
        return view(buf, len);
    }
    const out = jsrt_string_alloc(len);
    out.flags = c.JSRT_STRING_GROWN;
    @memcpy(out.data[0..sa.length], units(sa));
    @memcpy(out.data[sa.length..len], units(sb));
    return box(out);
}

/// String.raw reads the length once. An indexed getter or a conversion can
/// allocate, throw, or change the next segment before it is read.
export fn jsrt_string_raw(argc: u32, argv: [*c]const c.jsrt_value, _: ?*c.JSRTEnv) c.jsrt_value {
    const array_like = @import("jsrt_typed.zig");
    var frame: mem.Frame(3) = .{};
    frame.push();
    defer frame.pop();
    const raw = &frame.slots[0];
    const result = &frame.slots[1];
    const part = &frame.slots[2];
    const template = c.jsrt_arg(argc, argv, 0);
    if (!c.jsrt_is_nullish(template)) raw.* = c.jsrt_get_prop(template, "raw", null);
    if (c.jsrt_pending()) return c.JSRT_UNDEFINED;
    if (c.jsrt_is_nullish(raw.*)) {
        c.jsrt_throw_error(&c.jsrt_class_type_error, "Cannot convert undefined or null to object");
        return c.JSRT_UNDEFINED;
    }
    const count = array_like.lengthOf(raw.*) orelse return c.JSRT_UNDEFINED;
    result.* = c.jsrt_string_from_utf8("", 0);
    for (0..count) |i| {
        if (i != 0 and i < argc) {
            part.* = argv[i];
            if (!appendPart(result, part)) return c.JSRT_UNDEFINED;
        }
        part.* = array_like.elementOf(raw.*, i);
        if (c.jsrt_pending() or !appendPart(result, part)) return c.JSRT_UNDEFINED;
    }
    return result.*;
}

fn appendPart(result: *c.jsrt_value, part: *c.jsrt_value) bool {
    part.* = c.jsrt_to_string(part.*);
    if (c.jsrt_pending()) return false;
    result.* = jsrt_string_concat(result.*, part.*);
    return !c.jsrt_pending();
}
