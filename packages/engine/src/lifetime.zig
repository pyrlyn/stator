//! Who owns a published template, its bytecode and its native code, and when they are released
//! (docs/ENGINE.md §3.1).
//!
//! Until its root is published the bytecode compiler owns a template. From then on this file does.
//! A closure holds its template by a raw pointer the collector does not follow, so a script with
//! functions in it is kept for the life of the process, with everything it compiled. A script
//! without one can have no closure: when its only activation has returned, nothing names its
//! template, its caches or its native code, and all of it is released.

const std = @import("std");
const bc = @import("bytecode.zig");
const jit = @import("jit/jit.zig");
const Template = bc.Template;

/// Where published templates and their tables live.
pub const gpa = std.heap.c_allocator;

pub const Usage = struct {
    templates: usize = 0,
    /// Templates with all their tables: instructions, constants, caches.
    bytecode_bytes: usize = 0,
    /// Executable mappings, whole pages: what the process holds, not what the code fills.
    code_bytes: usize = 0,
};

/// A `Usage` that several threads' scripts add to.
const Counters = struct {
    values: std.EnumArray(std.meta.FieldEnum(Usage), std.atomic.Value(usize)) = .initFill(.init(0)),

    fn read(counters: *Counters) Usage {
        var usage: Usage = .{};
        inline for (comptime std.enums.values(std.meta.FieldEnum(Usage))) |field|
            @field(usage, @tagName(field)) = counters.values.getPtr(field).load(.monotonic);
        return usage;
    }

    fn update(counters: *Counters, comptime op: std.lang.AtomicRmwOp, change: Usage) void {
        inline for (comptime std.enums.values(std.meta.FieldEnum(Usage))) |field|
            _ = @atomicRmw(usize, &counters.values.getPtr(field).raw, op, @field(change, @tagName(field)), .monotonic);
    }
};

var held: Counters = .{};
var given_back: Counters = .{};

/// What published templates hold now. None of it is in the collector's heap, whose own counters
/// do not see it.
pub fn live() Usage {
    return held.read();
}

/// What they have given back so far.
pub fn released() Usage {
    return given_back.read();
}

/// Takes `root` and every function template in it from the compiler.
pub fn publish(root: *Template) void {
    for (root.funcs) |t| publish(t);
    held.update(.Add, .{ .templates = 1, .bytecode_bytes = root.footprint() });
}

/// The JIT gave a template `n` bytes of executable memory.
pub fn addCode(n: usize) void {
    held.update(.Add, .{ .code_bytes = n });
}

/// The only activation of the script `root` has returned. No frame, native code included, runs
/// it any more, and no other script can name it.
pub fn scriptDone(root: *Template) void {
    std.debug.assert(root.kind == .script);
    if (root.funcs.len != 0) return;
    const freed: Usage = .{ .templates = 1, .bytecode_bytes = root.footprint(), .code_bytes = jit.release(root) };
    root.destroy(gpa);
    held.update(.Sub, freed);
    given_back.update(.Add, freed);
}
