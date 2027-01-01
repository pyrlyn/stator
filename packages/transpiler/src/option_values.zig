//! The options that take one of a closed set of names. The sets and their order were read from
//! tsc 7.1.2, which prints them in TS6046. Names compare without case, as in tsc.
const std = @import("std");

/// A name tsc 7 still recognises only to say that it is gone (TS5108), and how it spells it there.
const Removed = struct { name: []const u8, shown: []const u8 };

const Set = struct {
    option: []const u8,
    names: []const []const u8,
    removed: []const Removed = &.{},
};

const sets = [_]Set{
    .{
        .option = "target",
        .names = &.{ "es6", "es2015", "es2016", "es2017", "es2018", "es2019", "es2020", "es2021", "es2022", "es2023", "es2024", "es2025", "es2026", "esnext" },
        .removed = &.{.{ .name = "es5", .shown = "ES5" }},
    },
    .{
        .option = "module",
        .names = &.{ "commonjs", "es6", "es2015", "es2020", "es2022", "esnext", "node16", "node18", "node20", "nodenext", "preserve" },
        .removed = &.{ .{ .name = "amd", .shown = "AMD" }, .{ .name = "umd", .shown = "UMD" }, .{ .name = "system", .shown = "System" } },
    },
    .{
        .option = "moduleResolution",
        .names = &.{ "node16", "nodenext", "bundler" },
        .removed = &.{ .{ .name = "node10", .shown = "node10" }, .{ .name = "node", .shown = "node10" }, .{ .name = "classic", .shown = "Classic" } },
    },
    .{ .option = "moduleDetection", .names = &.{ "auto", "legacy", "force" } },
    .{ .option = "jsx", .names = &.{ "preserve", "react-native", "react-jsx", "react-jsxdev", "react" } },
    .{ .option = "newLine", .names = &.{ "crlf", "lf" } },
    .{ .option = "lib", .names = &.{ "es5", "es6", "es2015", "es7", "es2016", "es2017", "es2018", "es2019", "es2020", "es2021", "es2022", "es2023", "es2024", "es2025", "es2026", "esnext", "dom", "dom.iterable", "dom.asynciterable", "webworker", "webworker.importscripts", "webworker.iterable", "webworker.asynciterable", "scripthost", "es2015.core", "es2015.collection", "es2015.generator", "es2015.iterable", "es2015.promise", "es2015.proxy", "es2015.reflect", "es2015.symbol", "es2015.symbol.wellknown", "es2016.array.include", "es2016.intl", "es2017.arraybuffer", "es2017.date", "es2017.object", "es2017.sharedmemory", "es2017.string", "es2017.intl", "es2017.typedarrays", "es2018.asyncgenerator", "es2018.asynciterable", "es2018.intl", "es2018.promise", "es2018.regexp", "es2019.array", "es2019.object", "es2019.string", "es2019.symbol", "es2019.intl", "es2020.bigint", "es2020.date", "es2020.promise", "es2020.sharedmemory", "es2020.string", "es2020.symbol.wellknown", "es2020.intl", "es2020.number", "es2021.promise", "es2021.string", "es2021.weakref", "es2021.intl", "es2022.array", "es2022.error", "es2022.intl", "es2022.object", "es2022.string", "es2022.regexp", "es2023.array", "es2023.collection", "es2023.intl", "es2024.arraybuffer", "es2024.collection", "es2024.object", "es2024.promise", "es2024.regexp", "es2024.sharedmemory", "es2024.string", "es2025.collection", "es2025.float16", "es2025.intl", "es2025.iterator", "es2025.promise", "es2025.regexp", "es2026.array", "es2026.collection", "es2026.error", "es2026.iterator", "es2026.json", "es2026.math", "es2026.typedarrays", "esnext.asynciterable", "esnext.symbol", "esnext.bigint", "esnext.weakref", "esnext.object", "esnext.regexp", "esnext.string", "esnext.float16", "esnext.array", "esnext.collection", "esnext.error", "esnext.typedarrays", "esnext.iterator", "esnext.promise", "esnext.date", "esnext.decorators", "esnext.disposable", "esnext.intl", "esnext.modulesource", "esnext.sharedmemory", "esnext.temporal", "decorators", "decorators.legacy" } },
};

pub const Problem = struct { code: u32, msg: []const u8 };

fn setOf(option: []const u8) ?*const Set {
    for (&sets) |*s| if (std.mem.eql(u8, s.option, option)) return s;
    return null;
}

pub fn isNamed(option: []const u8) bool {
    return setOf(option) != null;
}

/// What tsc says about `value`, or null when `option` takes it. An option without a closed set
/// takes anything, and an empty value leaves the option unset.
pub fn check(a: std.mem.Allocator, option: []const u8, value: []const u8) std.mem.Allocator.Error!?Problem {
    const set = setOf(option) orelse return null;
    if (value.len == 0) return null;
    for (set.names) |n| if (std.ascii.eqlIgnoreCase(n, value)) return null;
    for (set.removed) |r| if (std.ascii.eqlIgnoreCase(r.name, value)) {
        return .{ .code = 5108, .msg = try std.fmt.allocPrint(a, "Option '{s}={s}' has been removed. Please remove it from your configuration.", .{ option, r.shown }) };
    };
    const names = try std.mem.join(a, "', '", set.names);
    return .{ .code = 6046, .msg = try std.fmt.allocPrint(a, "Argument for '--{s}' option must be: '{s}'.", .{ option, names }) };
}

test "a value outside the set names the set" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const p = (try check(a, "moduleDetection", "always")).?;
    try std.testing.expectEqual(6046, p.code);
    try std.testing.expectEqualStrings("Argument for '--moduleDetection' option must be: 'auto', 'legacy', 'force'.", p.msg);
    try std.testing.expectEqual(null, try check(a, "moduleDetection", "FORCE"));
    try std.testing.expectEqual(null, try check(a, "moduleDetection", ""));
    try std.testing.expectEqual(null, try check(a, "outDir", "anything"));
}

test "a removed value is named the way tsc names it" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    const a = arena.allocator();
    const p = (try check(a, "moduleResolution", "Node")).?;
    try std.testing.expectEqual(5108, p.code);
    try std.testing.expectEqualStrings("Option 'moduleResolution=node10' has been removed. Please remove it from your configuration.", p.msg);
}
