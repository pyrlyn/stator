//! Errors tsc reads off the shape of a node: parameter order, repeated names in an object literal,
//! clashing `export *` declarations and, under `erasableSyntaxOnly`, syntax that emits code.
const std = @import("std");
const ast = @import("ast.zig");
const binder = @import("binder.zig");
const T = @import("types.zig");
const d = @import("decls.zig");
const expr = @import("expr.zig");
const checker = @import("checker.zig");
const Node = ast.Node;
const Checker = T.Checker;
const Symbol = binder.Symbol;
const err = expr.err;
const grammarErr = checker.grammarErr;
const oom = T.oom;

pub fn check(c: *Checker, n: *Node) void {
    switch (n.data) {
        .func => |x| parameterOrder(c, x.params),
        .object_lit => |x| if (!expr.isPatternTarget(n)) repeatedNames(c, x.props),
        .export_decl => exportStars(c, n),
        else => {},
    }
    if (c.prog.cfg.options.erasableSyntaxOnly == true) erasable(c, n);
}

/// The part of tsc's `checkGrammarParameterList` about optional parameters. It stops at the first
/// error, and a rest parameter that is not the last one is an error of its own.
fn parameterOrder(c: *Checker, params: []const *Node) void {
    var optional = false;
    for (params) |p| {
        const x = p.data.param;
        if (x.dotdotdot) return;
        if (x.question) {
            optional = true;
            if (x.init != null) return grammarErr(c, x.name, 1015, "Parameter cannot have question mark and initializer.");
        } else if (optional and x.init == null) {
            return grammarErr(c, x.name, 1016, "A required parameter cannot follow an optional parameter.");
        }
    }
}

const Member = enum { value, method, getter, setter, both_accessors };

/// The part of tsc's `checkGrammarObjectLiteralExpression` about names used more than once.
fn repeatedNames(c: *Checker, props: []const *Node) void {
    if (props.len < 2) return;
    var seen: std.StringHashMapUnmanaged(Member) = .empty;
    defer seen.deinit(c.a);
    for (props) |p| {
        const name, const kind: Member = switch (p.data) {
            .property_assign => |x| .{ x.name, .value },
            .shorthand_assign => |x| .{ x.name, .value },
            .func => |x| .{ x.name orelse continue, switch (x.kind) {
                .getter => .getter,
                .setter => .setter,
                else => .method,
            } },
            else => continue,
        };
        const gop = seen.getOrPut(c.a, nameKey(c, name) orelse continue) catch oom();
        if (!gop.found_existing) {
            gop.value_ptr.* = kind;
            continue;
        }
        const before = gop.value_ptr.*;
        if (kind == .method and before == .method) {
            const f = d.fileOf(c, name) orelse return;
            grammarErr(c, name, 2300, c.fmt("Duplicate identifier '{s}'.", .{f.src[name.start..name.end]}));
        } else if (kind == .value and before == .value) {
            grammarErr(c, name, 1117, "An object literal cannot have multiple properties with the same name.");
        } else if (isAccessor(kind) and isAccessor(before)) {
            if (before == .both_accessors or before == kind) {
                return grammarErr(c, name, 1118, "An object literal cannot have multiple get/set accessors with the same name.");
            }
            gop.value_ptr.* = .both_accessors;
        } else {
            return grammarErr(c, name, 1119, "An object literal cannot have property and accessor with the same name.");
        }
    }
}

/// A `unique symbol` goes by its declaration, since two of them can be called the same.
fn nameKey(c: *Checker, name: *Node) ?[]const u8 {
    if (name.data == .computed_name) {
        const t = expr.checkSilent(c, binder.stripParens(name.data.computed_name.expr));
        if (t.data == .unique) return c.fmt("__@{x}", .{@intFromPtr(t.data.unique)});
    }
    return expr.propNameOf(c, name);
}

fn isAccessor(m: Member) bool {
    return m == .getter or m == .setter or m == .both_accessors;
}

/// tsc's `getExportsOfModuleWorker`: two `export *` that pass on different things under one name
/// export neither, unless the module exports that name itself. The first `export *` speaks for all.
fn exportStars(c: *Checker, n: *Node) void {
    // tsc asks this of a `declare module` only when something imports it.
    if (n.parent == null or n.parent.?.data != .source_file) return;
    const f = d.fileOf(c, n) orelse return;
    const module = (f.symbol orelse return).resolve();
    const stars = module.stars();
    if (stars.len < 2 or stars[0] != n) return;
    const First = struct { sym: *Symbol, specifier: *Node };
    var seen: std.StringHashMapUnmanaged(First) = .empty;
    defer seen.deinit(c.a);
    for (stars) |star| {
        const specifier = star.data.export_decl.specifier orelse continue;
        const target = checker.moduleOf(c, star, specifier) orelse continue;
        for (d.exportsOf(c, target)) |e| {
            if (std.mem.eql(u8, e.name, "default") or std.mem.eql(u8, e.name, "export=")) continue;
            if (module.exports) |x| if (x.get(e.name) != null) continue;
            const gop = seen.getOrPut(c.a, e.name) catch oom();
            if (!gop.found_existing) {
                gop.value_ptr.* = .{ .sym = e, .specifier = specifier };
                continue;
            }
            const first = gop.value_ptr.*;
            if (c.prog.resolveAlias(first.sym, 0) == c.prog.resolveAlias(e, 0)) continue;
            err(c, star, 2308, c.fmt("Module {s} has already exported a member named '{s}'. Consider explicitly re-exporting to resolve the ambiguity.", .{ f.src[first.specifier.start..first.specifier.end], e.name }));
        }
    }
}

/// `erasableSyntaxOnly`: whatever a type stripper could not simply remove.
fn erasable(c: *Checker, n: *Node) void {
    const msg = "This syntax is not allowed when 'erasableSyntaxOnly' is enabled.";
    switch (n.data) {
        .type_assertion => |x| {
            // The error covers the type and its brackets, not what is asserted.
            const f = d.fileOf(c, n) orelse return;
            const close = std.mem.indexOfScalar(u8, f.src[x.type.end..@max(x.type.end, x.expr.start)], '>');
            const end = if (close) |i| x.type.end + @as(u32, @intCast(i)) + 1 else x.type.end;
            d.reportSpan(c, n, n.start, end, 1294, msg);
        },
        .param => {
            const m = n.mods;
            if (m.public or m.private or m.protected or m.readonly or m.override) err(c, n, 1294, msg);
        },
        .enum_decl => |x| if (!d.isAmbient(c, n)) err(c, x.name, 1294, msg),
        .import_equals => if (!d.isAmbient(c, n)) err(c, n, 1294, msg),
        .export_assign => |x| if (x.is_equals and !d.isAmbient(c, n)) err(c, n, 1294, msg),
        .module_decl => |x| {
            if (binder.Binder.isInstantiatedDecl(n) and !d.isAmbient(c, n)) err(c, x.name, 1294, msg);
        },
        else => {},
    }
}
