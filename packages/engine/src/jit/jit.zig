//! The engine's baseline JIT (docs/ENGINE.md §3): in `jit` mode a template's first call compiles
//! it through pyrlyn/zjit for the host (AArch64 or x86-64), and every call after runs that code.
//! A template the JIT does not take — or a host it has no backend for — runs in the interpreter.

const std = @import("std");
const builtin = @import("builtin");
const pj = @import("pyrlyn_jit");
const rt = @import("../rt.zig");
const c = rt.c;
const bc = @import("../bytecode.zig");
const analyze = @import("analyze.zig");
const lower = @import("lower.zig");
const helpers = @import("helpers.zig");
const Timing = @import("timing.zig").Timing;
const layout = @import("layout.zig");
const lifetime = @import("../lifetime.zig");
const Value = rt.Value;
const Template = bc.Template;

pub const Mode = enum { interp, jit };

/// The process's execution mode; `interp` unless the engine's entry (src/engine.zig) chose `jit`.
pub var mode: Mode = .interp;

/// Templates compiled so far, for the tests and `--stats`.
pub var compiled: usize = 0;

const host = switch (builtin.cpu.arch) {
    .aarch64 => if (pj.build_options.aarch64) pj.aarch64_compiler else void,
    // pyrlyn/zjit's x86-64 compiler targets the SysV ABI; Windows stays interpreted.
    .x86_64 => if (pj.build_options.x86_64 and builtin.os.tag != .windows) pj.x86_64_compiler else void,
    else => void,
};

/// Whether this build has a backend for the host.
pub const available = host != void;

pub const Native = *const fn (*helpers.Ctx) callconv(.c) Value;
pub const Stack = helpers.Stack;

/// The native code for `t`, compiling it on its first call; null to interpret it.
pub fn codeFor(t: *Template) ?Native {
    if (mode != .jit or !available) return null;
    switch (t.jit.state) {
        .compiled => return @ptrCast(@alignCast(t.jit.code.?)),
        .rejected => return null,
        .untried => {},
    }
    const fun = (compile(t) catch |e| blk: {
        trace(t, "rejected: {s}", .{@errorName(e)});
        break :blk null;
    }) orelse {
        t.jit.state = .rejected;
        return null;
    };
    const native = fun.ptr(Native);
    t.jit = .{
        .state = .compiled,
        .code = @ptrCast(native),
        .region = fun.mem,
        .code_len = fun.code_len,
        .direct = !t.kind.ctor() and !t.is_async and !t.generator,
    };
    lifetime.addCode(fun.mem.len);
    compiled += 1;
    return native;
}

/// Unmaps `t`'s native code, which must not be running, and answers the bytes of its mapping.
pub fn release(t: *Template) usize {
    const n = t.jit.region.len;
    if (n != 0) (pj.JitRuntime.Function{ .mem = t.jit.region, .code_len = t.jit.code_len }).release();
    t.jit = .{};
    return n;
}

/// Native code entered from the interpreter, for the tests: a call between compiled functions
/// does not count.
pub var entries: usize = 0;

/// Runs `native` on the frame `vm.exec` or `vm.callCompiled` set up for it: the window is
/// published as a GC root and its call values are in place.
pub fn enter(native: Native, t: *Template, fe: ?*c.JSRTEnv, w: [*]Value, argv: []const Value, frame: *c.JSRTFrame, stack: *const helpers.Stack) Value {
    var cx: helpers.Ctx = .{ .w = w, .argv = argv.ptr, .argc = argv.len, .frame = frame, .t = t, .fe = fe, .stack = stack };
    return native(&cx);
}

fn compile(t: *Template) !?pj.JitRuntime.Function {
    if (host == void) return null;
    var timing = Timing.start(traceEnabled());
    var success = false;
    defer timing.report(std.mem.span(t.name), success);
    const gpa = std.heap.c_allocator;
    const analysis = try analyze.analyze(gpa, t);
    timing.mark(0);
    const plan = switch (analysis) {
        .plan => |p| p,
        .reject => |why| {
            switch (why) {
                .shape => |s| trace(t, "rejected: {s}", .{s}),
                .op => |o| trace(t, "rejected: opcode {s}", .{@tagName(o)}),
                .depth => |pc| trace(t, "rejected: depths disagree at {d}", .{pc}),
            }
            return null;
        },
    };
    defer plan.deinit(gpa);
    var f = pj.ir.Func.init(gpa);
    defer f.deinit();
    try lower.lower(&f, t, plan);
    try layout.orderAcyclic(&f);
    timing.mark(1);
    var cb = pj.CodeBuffer.init(gpa);
    defer cb.deinit();
    _ = try host.compile(gpa, &f, &cb, .{});
    timing.mark(2);
    // The template owns the mapping (`release`).
    const fun = try pj.JitRuntime.add(&cb);
    timing.mark(3);
    success = true;
    trace(t, "compiled: {d} instructions, {d} bytes", .{ plan.insns.len, cb.code().len });
    return fun;
}

var trace_on: ?bool = null;

/// `STATOR_JIT_TRACE=1` prints what the JIT did with each template, for tuning and benchmarks.
fn trace(t: *const Template, comptime fmt: []const u8, args: anytype) void {
    if (!traceEnabled()) return;
    std.debug.print("jit: {s}: " ++ fmt ++ "\n", .{std.mem.span(t.name)} ++ args);
}

pub fn traceEnabled() bool {
    return trace_on orelse blk: {
        const v = std.c.getenv("STATOR_JIT_TRACE");
        const b = v != null and v.?[0] != 0 and v.?[0] != '0';
        trace_on = b;
        break :blk b;
    };
}

test {
    _ = analyze;
    _ = layout;
}
