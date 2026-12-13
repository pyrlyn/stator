const std = @import("std");
const builtin = @import("builtin");
const Allocator = std.mem.Allocator;
const Io = std.Io;
const fspath = std.fs.path;
const emit = @import("emit.zig");
const ast = @import("ast.zig");

fn oom() noreturn {
    @panic("out of memory");
}

pub const diag_code_overwrite_input: u32 = 5055;
pub const diag_code_collision: u32 = 5056;
pub const diag_code_not_under_root: u32 = 6059;

pub const PlanDiag = struct {
    code: u32,
    file: ?[]const u8 = null,
    line: u32 = 1,
    col: u32 = 1,
    msg: []const u8,
};

fn pathFoldsCase() bool {
    return switch (builtin.os.tag) {
        .windows, .macos => true,
        else => false,
    };
}

/// Resolves symlinks where the path exists; otherwise canonicalizes the parent directory.
pub fn canonicalPath(a: Allocator, io: Io, path: []const u8) ![]const u8 {
    const absolute = try fspath.resolve(a, &.{".", path});
    defer a.free(absolute);
    if (Io.Dir.cwd().realPathFileAlloc(io, absolute, a)) |canonical| {
        return canonical;
    } else |_| {}
    const parent = fspath.dirname(absolute) orelse return a.dupe(u8, absolute);
    const base = fspath.basename(absolute);
    const parent_canon = Io.Dir.cwd().realPathFileAlloc(io, parent, a) catch try a.dupe(u8, parent);
    defer a.free(parent_canon);
    return fspath.join(a, &.{ parent_canon, base });
}

fn pathsEqual(a: []const u8, b: []const u8) bool {
    if (pathFoldsCase()) return std.ascii.eqlIgnoreCase(a, b);
    return std.mem.eql(u8, a, b);
}

fn isPathPrefix(prefix: []const u8, path: []const u8) bool {
    if (!std.mem.startsWith(u8, path, prefix)) return false;
    if (path.len == prefix.len) return true;
    const sep = path[prefix.len];
    return sep == '/' or (builtin.os.tag == .windows and sep == '\\');
}

pub const PlanSource = struct {
    path: []const u8,
    file: *ast.File,
};

pub const PlanInput = struct {
    io: Io,
    base: []const u8,
    /// When set, every source path must lie under this directory (TS6059).
    strict_root_dir: ?[]const u8 = null,
    out_dir: ?[]const u8,
    jsx: emit.Jsx,
    sources: []const PlanSource,
};

pub const Plan = struct {
    outs: []const []const u8,
    diags: []const PlanDiag,
};

const Entry = struct {
    out_path: []const u8,
    canon: []const u8,
    src_idx: usize,
};

pub fn compute(a: Allocator, in: PlanInput) Plan {
    var diags: std.ArrayList(PlanDiag) = .empty;
    const outs = a.alloc([]const u8, in.sources.len) catch oom();

    const strict_root = if (in.strict_root_dir) |r| canonicalPath(a, in.io, r) catch r else null;
    defer if (strict_root) |r| {
        if (in.strict_root_dir) |raw| if (!std.mem.eql(u8, r, raw)) a.free(r);
    };

    for (in.sources, 0..) |src, i| {
        const rel = fspath.relative(a, "/", null, in.base, src.path) catch {
            const msg = std.fmt.allocPrint(a, "Cannot compute output path for '{s}'.", .{src.path}) catch oom();
            diags.append(a, .{ .code = diag_code_not_under_root, .file = src.path, .msg = msg }) catch oom();
            outs[i] = "";
            continue;
        };
        const target = if (in.out_dir) |od| fspath.join(a, &.{ od, rel }) catch oom() else src.path;
        outs[i] = emit.outputPath(a, target, in.jsx);

        const src_canon = canonicalPath(a, in.io, src.path) catch src.path;
        defer if (!std.mem.eql(u8, src_canon, src.path)) a.free(src_canon);
        const out_canon = canonicalPath(a, in.io, outs[i]) catch outs[i];
        defer if (!std.mem.eql(u8, out_canon, outs[i])) a.free(out_canon);

        if (pathsEqual(src_canon, out_canon)) {
            const msg = std.fmt.allocPrint(a, "Cannot write file '{s}' because it would overwrite input file.", .{outs[i]}) catch oom();
            diags.append(a, .{ .code = diag_code_overwrite_input, .file = src.path, .msg = msg }) catch oom();
        }

        if (strict_root) |root| {
            if (!isPathPrefix(root, src_canon)) {
                const shown = in.strict_root_dir orelse root;
                const msg = std.fmt.allocPrint(a, "File '{s}' is not under 'rootDir' '{s}'. 'rootDir' is expected to contain all source files.", .{ src.path, shown }) catch oom();
                diags.append(a, .{ .code = diag_code_not_under_root, .file = src.path, .msg = msg }) catch oom();
            }
        }
    }

    var entries: std.ArrayList(Entry) = .empty;
    for (in.sources, 0..) |_, i| {
        if (outs[i].len == 0) continue;
        const out_canon = canonicalPath(a, in.io, outs[i]) catch outs[i];
        entries.append(a, .{ .out_path = outs[i], .canon = out_canon, .src_idx = i }) catch oom();
    }
    std.mem.sort(Entry, entries.items, {}, struct {
        fn less(_: void, l: Entry, r: Entry) bool {
            if (pathFoldsCase()) return std.ascii.lessThanIgnoreCase(l.canon, r.canon);
            return std.mem.lessThan(u8, l.canon, r.canon);
        }
    }.less);

    var j: usize = 0;
    while (j < entries.items.len) {
        var k = j + 1;
        while (k < entries.items.len and pathsEqual(entries.items[j].canon, entries.items[k].canon)) : (k += 1) {}
        if (k - j > 1) {
            const rep = entries.items[j];
            const msg = std.fmt.allocPrint(a, "Cannot write file '{s}' because it would be overwritten by multiple input files.", .{rep.out_path}) catch oom();
            diags.append(a, .{ .code = diag_code_collision, .file = in.sources[rep.src_idx].path, .msg = msg }) catch oom();
        }
        j = k;
    }
    for (entries.items) |e| {
        if (!std.mem.eql(u8, e.canon, e.out_path)) a.free(e.canon);
    }

    std.mem.sort(PlanDiag, diags.items, {}, struct {
        fn less(_: void, l: PlanDiag, r: PlanDiag) bool {
            if (l.code != r.code) return l.code < r.code;
            const lp = l.file orelse "";
            const rp = r.file orelse "";
            return std.mem.lessThan(u8, lp, rp);
        }
    }.less);

    return .{ .outs = outs, .diags = diags.items };
}

test "canonicalPath joins missing leaf" {
    const a = std.testing.allocator;
    const io = std.testing.io;
    var dir = std.testing.tmpDir(.{});
    defer dir.cleanup();
    try dir.dir.writeFile(io, .{ .sub_path = "base.txt", .data = "ok" });
    const parent = try dir.dir.realPathFileAlloc(io, ".", a);
    defer a.free(parent);
    const planned = try fspath.join(a, &.{ parent, "out", "a.js" });
    defer a.free(planned);
    const canon = try canonicalPath(a, io, planned);
    defer a.free(canon);
    try std.testing.expect(std.mem.endsWith(u8, canon, "/out/a.js"));
}