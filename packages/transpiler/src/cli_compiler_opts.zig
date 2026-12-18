const std = @import("std");
const Allocator = std.mem.Allocator;
const project = @import("project.zig");
const Config = project.Config;
const Options = project.Options;

fn oom() noreturn {
    @panic("out of memory");
}

fn diagUnknown(a: Allocator, cfg: *Config, name: []const u8) void {
    const msg = std.fmt.allocPrint(a, "Unknown compiler option '{s}'.", .{name}) catch oom();
    cfg.config_diags.append(a, .{ .code = 5023, .option = name, .msg = msg }) catch oom();
}

fn diag5024(a: Allocator, cfg: *Config, name: []const u8) void {
    const msg = std.fmt.allocPrint(a, "Compiler option '{s}' requires a value of type boolean.", .{name}) catch oom();
    cfg.config_diags.append(a, .{ .code = 5024, .option = name, .msg = msg }) catch oom();
}

fn diagMissingValue(a: Allocator, cfg: *Config, name: []const u8) void {
    const msg = std.fmt.allocPrint(a, "Compiler option '{s}' requires a value.", .{name}) catch oom();
    cfg.config_diags.append(a, .{ .code = 5025, .option = name, .msg = msg }) catch oom();
}

fn applyField(a: Allocator, cwd: []const u8, cfg: *Config, comptime field: []const u8, mut_value: *?[]const u8, argv: []const []const u8, at: *usize) void {
    const T = @TypeOf(@field(Options{}, field));
    if (T == ?bool) {
        const b = if (mut_value.*) |v| blk: {
            if (!std.mem.eql(u8, v, "true") and !std.mem.eql(u8, v, "false")) {
                diag5024(a, cfg, field);
                return;
            }
            break :blk std.mem.eql(u8, v, "true");
        } else true;
        @field(cfg.options, field) = b;
        return;
    }
    if (mut_value.* == null) {
        at.* += 1;
        mut_value.* = if (at.* < argv.len) argv[at.*] else null;
    }
    const v = mut_value.* orelse {
        diagMissingValue(a, cfg, field);
        return;
    };
    if (T == ?[]const u8) {
        const is_path = comptime (std.mem.eql(u8, field, "outDir") or std.mem.eql(u8, field, "rootDir") or std.mem.eql(u8, field, "baseUrl"));
        @field(cfg.options, field) = if (is_path) std.fs.path.resolve(a, &.{ cwd, v }) catch oom() else v;
        return;
    }
    if (T == ?[]const []const u8) {
        var list: std.ArrayList([]const u8) = .empty;
        list.append(a, v) catch oom();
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
        var value: ?[]const u8 = if (eq) |e| raw[e + 1 ..] else null;

        var matched = false;
        inline for (info.field_names) |fname| {
            if (std.mem.eql(u8, fname, opt)) {
                applyField(a, cwd, cfg, fname, &value, argv, &i);
                matched = true;
            }
        }
        if (!matched) diagUnknown(a, cfg, opt);
    }
}