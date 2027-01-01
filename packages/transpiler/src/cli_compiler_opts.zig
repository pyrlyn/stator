const std = @import("std");
const Allocator = std.mem.Allocator;
const project = @import("project.zig");
const Config = project.Config;
const Options = project.Options;

fn oom() noreturn {
    @panic("out of memory");
}

fn diag5024(a: Allocator, cfg: *Config, name: []const u8) void {
    const msg = std.fmt.allocPrint(a, "Compiler option '{s}' requires a value of type boolean.", .{name}) catch oom();
    cfg.config_diags.append(a, .{ .code = 5024, .option = name, .msg = msg }) catch oom();
}

fn diagMissingValue(a: Allocator, cfg: *Config, name: []const u8) void {
    const msg = std.fmt.allocPrint(a, "Compiler option '{s}' expects an argument.", .{name}) catch oom();
    cfg.config_diags.append(a, .{ .code = 6044, .option = name, .msg = msg }) catch oom();
}

/// The word after a boolean option when it is that option's value: tsc takes `--strict false`.
pub fn booleanWord(argv: []const []const u8, at: usize) ?[]const u8 {
    if (at + 1 >= argv.len) return null;
    for ([_][]const u8{ "true", "false", "null" }) |w| if (std.mem.eql(u8, argv[at + 1], w)) return w;
    return null;
}

fn applyField(a: Allocator, cwd: []const u8, cfg: *Config, comptime field: []const u8, inline_value: ?[]const u8, argv: []const []const u8, at: *usize) void {
    const T = @TypeOf(@field(Options{}, field));
    if (T == ?bool) {
        const v = inline_value orelse blk: {
            const w = booleanWord(argv, at.*) orelse break :blk "true";
            at.* += 1;
            break :blk w;
        };
        if (std.mem.eql(u8, v, "null")) {
            @field(cfg.options, field) = null;
        } else if (std.mem.eql(u8, v, "true") or std.mem.eql(u8, v, "false")) {
            @field(cfg.options, field) = std.mem.eql(u8, v, "true");
        } else diag5024(a, cfg, field);
        return;
    }
    const v = inline_value orelse blk: {
        at.* += 1;
        break :blk if (at.* < argv.len) argv[at.*] else {
            diagMissingValue(a, cfg, field);
            return;
        };
    };
    // As in a tsconfig, `null` takes back what the project set.
    if (std.mem.eql(u8, v, "null")) {
        @field(cfg.options, field) = null;
        return;
    }
    if (T == ?[]const u8) {
        const is_path = comptime (std.mem.eql(u8, field, "outDir") or std.mem.eql(u8, field, "rootDir") or std.mem.eql(u8, field, "baseUrl"));
        if (is_path) {
            @field(cfg.options, field) = std.fs.path.resolve(a, &.{ cwd, v }) catch oom();
        } else @field(cfg.options, field) = if (project.takesValue(a, cfg, field, v)) v else null;
        return;
    }
    if (T == ?[]const []const u8) {
        var list: std.ArrayList([]const u8) = .empty;
        var words = std.mem.splitScalar(u8, v, ',');
        while (words.next()) |w| {
            const word = std.mem.trim(u8, w, " \t\r\n");
            if (word.len > 0 and project.takesValue(a, cfg, field, word)) list.append(a, word) catch oom();
        }
        @field(cfg.options, field) = list.items;
    }
}

/// Consume `tsc`-style `--compilerOption` / `--compilerOption value` tokens for check/build.
pub fn apply(a: Allocator, cwd: []const u8, cfg: *Config, argv: []const []const u8) void {
    const info = @typeInfo(Options).@"struct";
    var i: usize = 0;
    while (i < argv.len) : (i += 1) {
        const raw = argv[i];
        if (!std.mem.startsWith(u8, raw, "--")) {
            const msg = std.fmt.allocPrint(a, "Unexpected token '{s}'.", .{raw}) catch oom();
            cfg.config_diags.append(a, .{ .code = 5023, .option = raw, .msg = msg }) catch oom();
            continue;
        }
        const eq = std.mem.indexOfScalar(u8, raw, '=');
        const opt = if (eq) |e| raw[2..e] else raw[2..];
        const value: ?[]const u8 = if (eq) |e| raw[e + 1 ..] else null;

        var matched = false;
        inline for (info.field_names) |fname| {
            if (std.mem.eql(u8, fname, opt)) {
                applyField(a, cwd, cfg, fname, value, argv, &i);
                matched = true;
            }
        }
        if (!matched) project.unknownOption(a, cfg, opt);
    }
}

test "booleans take a word, lists split at commas and null takes a value back" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    var cfg = Config{ .root = "/p", .options = .{ .target = "es2022", .strict = true } };
    apply(arena.allocator(), "/p", &cfg, &.{ "--strict", "false", "--noEmit", "--lib", "es2022, DOM", "--target", "null" });
    try std.testing.expectEqual(0, cfg.config_diags.items.len);
    try std.testing.expectEqual(false, cfg.options.strict);
    try std.testing.expectEqual(true, cfg.options.noEmit);
    try std.testing.expectEqual(null, cfg.options.target);
    try std.testing.expectEqual(2, cfg.options.lib.?.len);
    try std.testing.expectEqualStrings("DOM", cfg.options.lib.?[1]);
}

test "a value the option does not take, a removed one and a missing one are errors" {
    var arena = std.heap.ArenaAllocator.init(std.testing.allocator);
    defer arena.deinit();
    var cfg = Config{ .root = "/p" };
    apply(arena.allocator(), "/p", &cfg, &.{ "--jsx", "solid", "--module", "amd", "--lib", "es2022,zz", "--target" });
    const diags = cfg.config_diags.items;
    try std.testing.expectEqual(4, diags.len);
    for ([_]u32{ 6046, 5108, 6046, 6044 }, diags) |code, d| try std.testing.expectEqual(code, d.code);
    try std.testing.expectEqual(null, cfg.options.jsx);
    try std.testing.expectEqual(1, cfg.options.lib.?.len);
}
