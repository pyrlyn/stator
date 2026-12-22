const std = @import("std");
const builtin = @import("builtin");
const Allocator = std.mem.Allocator;
const Io = std.Io;
const fspath = std.fs.path;
const emit = @import("emit.zig");

fn oom() noreturn {
    @panic("out of memory");
}

pub const diag_code_overwrite_input: u32 = 5055;
pub const diag_code_write: u32 = 5033;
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

/// Missing descendants can sit below a symlink. Resolve the deepest existing
/// ancestor before appending the missing suffix, and never follow a dangling link.
pub fn canonicalPath(a: Allocator, io: Io, path: []const u8) ![]const u8 {
    const absolute = try fspath.resolve(a, &.{ ".", path });
    defer a.free(absolute);
    var ancestor: []const u8 = absolute;
    while (true) {
        const real = Io.Dir.cwd().realPathFileAlloc(io, ancestor, a) catch |err| {
            if (err != error.FileNotFound) return err;
            if (Io.Dir.cwd().statFile(io, ancestor, .{ .follow_symlinks = false })) |_| {
                return error.UnresolvedLink;
            } else |stat_err| if (stat_err != error.FileNotFound) return stat_err;
            ancestor = fspath.dirname(ancestor) orelse return err;
            continue;
        };
        defer a.free(real);
        return fspath.join(a, &.{ real, absolute[ancestor.len..] });
    }
}

// realpath preserves distinct hard-link names. Only multiply linked files
// need an identity check in addition to the path comparison.
fn linkedFile(io: Io, path: []const u8) ?Io.File.INode {
    const stat = Io.Dir.cwd().statFile(io, path, .{}) catch return null;
    return if (stat.kind == .file and stat.nlink > 1) stat.inode else null;
}

fn pathKey(a: Allocator, path: []const u8) []const u8 {
    return if (pathFoldsCase()) std.ascii.allocLowerString(a, path) catch oom() else path;
}

fn pathsEqual(a: []const u8, b: []const u8) bool {
    if (pathFoldsCase()) return std.ascii.eqlIgnoreCase(a, b);
    return std.mem.eql(u8, a, b);
}

fn isPathPrefix(prefix: []const u8, path: []const u8) bool {
    if (path.len < prefix.len or !pathsEqual(prefix, path[0..prefix.len])) return false;
    if (path.len == prefix.len or std.mem.endsWith(u8, prefix, fspath.sep_str)) return true;
    const sep = path[prefix.len];
    return sep == '/' or (builtin.os.tag == .windows and sep == '\\');
}

pub const PlanInput = struct {
    io: Io,
    base: []const u8,
    /// When set, every source path must lie under this directory (TS6059).
    strict_root_dir: ?[]const u8 = null,
    out_dir: ?[]const u8,
    jsx: emit.Jsx,
    sources: []const []const u8,
    inputs: []const []const u8,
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

    var arena = std.heap.ArenaAllocator.init(a);
    defer arena.deinit();
    const tmp = arena.allocator();
    const strict_root = if (in.strict_root_dir) |r| canonicalPath(tmp, in.io, r) catch r else null;
    const out_root = if (in.out_dir) |r| canonicalPath(tmp, in.io, r) catch null else null;
    var inputs: std.StringHashMapUnmanaged(void) = .empty;
    var linked_inputs: std.AutoHashMapUnmanaged(Io.File.INode, void) = .empty;
    var linked_outputs: std.AutoHashMapUnmanaged(Io.File.INode, []const u8) = .empty;
    for (in.inputs) |path| {
        if (linkedFile(in.io, path)) |id| linked_inputs.put(tmp, id, {}) catch oom();
        const canonical = canonicalPath(tmp, in.io, path) catch path;
        inputs.put(tmp, pathKey(tmp, canonical), {}) catch oom();
    }
    var entries: std.ArrayList(Entry) = .empty;
    for (in.sources, 0..) |src, i| {
        const rel = fspath.relative(a, "/", null, in.base, src) catch {
            const msg = std.fmt.allocPrint(a, "Cannot compute output path for '{s}'.", .{src}) catch oom();
            diags.append(a, .{ .code = diag_code_not_under_root, .file = src, .msg = msg }) catch oom();
            outs[i] = "";
            continue;
        };
        const target = if (in.out_dir) |od| fspath.join(a, &.{ od, rel }) catch oom() else src;
        outs[i] = emit.outputPath(a, target, in.jsx);

        const out_canon = canonicalPath(tmp, in.io, outs[i]) catch {
            diags.append(a, .{ .code = diag_code_write, .file = src, .msg = "Cannot resolve output path safely." }) catch oom();
            continue;
        };
        var key = pathKey(tmp, out_canon);
        var overwrites = inputs.contains(key);
        if (linkedFile(in.io, outs[i])) |id| {
            overwrites = overwrites or linked_inputs.contains(id);
            const entry = linked_outputs.getOrPut(tmp, id) catch oom();
            if (!entry.found_existing) entry.value_ptr.* = key;
            key = entry.value_ptr.*;
        }
        entries.append(tmp, .{ .out_path = outs[i], .canon = key, .src_idx = i }) catch oom();
        if (overwrites) {
            const msg = std.fmt.allocPrint(a, "Cannot write file '{s}' because it would overwrite input file.", .{outs[i]}) catch oom();
            diags.append(a, .{ .code = diag_code_overwrite_input, .file = src, .msg = msg }) catch oom();
        }

        if (in.out_dir) |od| {
            if (out_root == null or !isPathPrefix(out_root.?, out_canon)) {
                const msg = std.fmt.allocPrint(a, "Cannot write file '{s}' outside 'outDir' '{s}'.", .{ outs[i], od }) catch oom();
                diags.append(a, .{ .code = diag_code_write, .file = src, .msg = msg }) catch oom();
            }
        }
        if (strict_root) |root| {
            const src_canon = canonicalPath(tmp, in.io, src) catch src;
            if (!isPathPrefix(root, src_canon)) {
                const shown = in.strict_root_dir orelse root;
                const msg = std.fmt.allocPrint(a, "File '{s}' is not under 'rootDir' '{s}'. 'rootDir' is expected to contain all source files.", .{ src, shown }) catch oom();
                diags.append(a, .{ .code = diag_code_not_under_root, .file = src, .msg = msg }) catch oom();
            }
        }
    }

    std.mem.sort(Entry, entries.items, {}, struct {
        fn less(_: void, l: Entry, r: Entry) bool {
            return std.mem.lessThan(u8, l.canon, r.canon);
        }
    }.less);

    var j: usize = 0;
    while (j < entries.items.len) {
        var k = j + 1;
        while (k < entries.items.len and std.mem.eql(u8, entries.items[j].canon, entries.items[k].canon)) : (k += 1) {}
        if (k - j > 1) {
            const rep = entries.items[j];
            const msg = std.fmt.allocPrint(a, "Cannot write file '{s}' because it would be overwritten by multiple input files.", .{rep.out_path}) catch oom();
            diags.append(a, .{ .code = diag_code_collision, .file = in.sources[rep.src_idx], .msg = msg }) catch oom();
        }
        j = k;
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
