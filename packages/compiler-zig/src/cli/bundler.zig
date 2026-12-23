//! The Node adapter returns an in-memory source overlay. Stator Transpiler checks the resulting
//! graph, and the same position lookup serves diagnostics and the lowerer's span remapper.
const std = @import("std");
const api = @import("../frontend/gate_api.zig");
const modules = @import("../frontend/gate_modules.zig");
const location = @import("../frontend/location.zig");
const program = @import("../frontend/program.zig");
const ctx = @import("../lower/ctx.zig");
const failure = @import("failure.zig");
const Host = @import("link.zig").Host;
const oom = failure.oom;
const Text = []const u8;
const Segment = struct { start: u32, original: ?ctx.Remapped };
const Source = struct { path: Text, text: Text };

pub const Bundle = struct {
    version: u32,
    path: ?Text = null,
    files: []const Source = &.{},
    lines: []const []const Segment = &.{},
    inputs: []const Text = &.{},
    failure: ?failure.Failure = null,

    pub fn remap(self: *Bundle) ctx.SpanRemap {
        return .{ .file = self.path.?, .ctx = self, .map = lookup };
    }

    fn lookup(ptr: *anyopaque, line: u32, column: u32) ?ctx.Remapped {
        const self: *Bundle = @ptrCast(@alignCast(ptr));
        if (line == 0 or line > self.lines.len) return null;
        const row = self.lines[line - 1];
        var lo: usize = 0;
        var hi = row.len;
        while (lo < hi) {
            const mid = lo + (hi - lo) / 2;
            if (row[mid].start <= column) lo = mid + 1 else hi = mid;
        }
        return if (lo == 0) null else row[lo - 1].original;
    }
};

/// Keep ordinary graphs independent of Node. The shared planner decides which bindings to request.
pub fn needsAdapter(g: *api.Gate, loaded: program.Loaded) bool {
    for (loaded.session.prog.files.items) |sf| {
        if (!location.isProjectFile(sf, g.paths.?.std_package) or modules.isNodeSourceFile(g, sf.file.path)) continue;
        if (g.on_node and modules.isCommonJsFile(g, sf.file)) return true;
        for (sf.file.root.data.source_file.stmts) |stmt| {
            const spec = switch (stmt.data) {
                .import_decl => |x| x.specifier,
                .export_decl => |x| x.specifier orelse continue,
                else => continue,
            };
            if (modules.isPackageSpecifier(g, api.text(spec) orelse continue)) return true;
        }
    }
    return false;
}

pub fn prepare(h: Host, compiler: Text, request: program.Request, choice: Text) failure.Error!?*Bundle {
    const script = std.fs.path.join(h.a, &.{ compiler, "src", "cli", "vendor-overlay.ts" }) catch oom();
    const result = std.process.run(h.a, h.io, .{
        .argv = &.{ "node", script, request.entry, choice, if (request.node) "node" else "default" },
        .environ_map = h.env,
        .stdout_limit = .unlimited,
    }) catch |err| return h.r.fail("STA0014", "cannot start the Node bundler adapter: {t}", .{err});
    if (result.term != .exited or result.term.exited != 0) return h.r.fail("STA0015", "the bundle step failed: {s}", .{result.stderr});
    const bundle = h.a.create(Bundle) catch oom();
    bundle.* = std.json.parseFromSliceLeaky(Bundle, h.a, result.stdout, .{}) catch |err| return h.r.fail("STA0015", "invalid vendor overlay: {t}", .{err});
    if (bundle.version != 1) return h.r.fail("STA0015", "unsupported vendor overlay version {d}", .{bundle.version});
    if (bundle.failure) |err| return h.r.fail(err.code, "{s}", .{err.message});
    return if (bundle.path == null) null else bundle;
}

fn offsetIn(h: Host, at: ctx.Remapped) u32 {
    const source = std.Io.Dir.cwd().readFileAlloc(h.io, at.file, h.a, .unlimited) catch return 0;
    var offset: usize = 0;
    for (1..at.line) |_| {
        offset = (std.mem.indexOfScalarPos(u8, source, offset, '\n') orelse return 0) + 1;
    }
    return @import("../support/diagnostics.zig").positionOf(source, @intCast(offset)).utf16_offset + at.column - 1;
}

pub fn reported(h: Host, bundle: ?*Bundle, diagnostics: []const ctx.Diagnostic) []const ctx.Diagnostic {
    const b = bundle orelse return diagnostics;
    if (diagnostics.len == 0) return diagnostics;
    const mapped = h.a.dupe(ctx.Diagnostic, diagnostics) catch oom();
    for (mapped) |*d| {
        if (!std.mem.eql(u8, d.file, b.path.?)) continue;
        if (Bundle.lookup(b, d.line, d.column)) |at| {
            d.file = at.file;
            d.line = at.line;
            d.column = at.column;
            d.span.start = offsetIn(h, at);
        } else {
            d.file = ctx.UNMAPPED_FILE;
            d.message = std.mem.concat(h.a, u8, &.{ d.message, " (bundler runtime helper, no source mapping)" }) catch oom();
        }
    }
    return mapped;
}
