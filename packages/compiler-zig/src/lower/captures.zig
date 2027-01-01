//! Which functions need a closure environment and how far each reference climbs to reach it.
const std = @import("std");
const Allocator = std.mem.Allocator;
const api = @import("../frontend/gate_api.zig");
const gate = @import("../frontend/gate.zig");
const gate_types = @import("../frontend/gate_types.zig");
const gate_globals = @import("../frontend/gate_globals.zig");
const ast = api.ast;
const Gate = api.Gate;
const Node = api.Node;
const oom = api.oom;

pub const RECEIVER_NAME = " this";

pub const EnvCapture = struct {
    name: []const u8,
    decl: ?*Node,
    levels: u32,
    index: u32,
};

pub const CaptureInfo = struct {
    env_vars: []const []const u8,
    env_decls: []const ?*Node,
    captures: []const EnvCapture,
    needs_env: bool,
};

pub const CaptureMap = std.AutoHashMapUnmanaged(*Node, CaptureInfo);

pub const isFunctionLike = api.hasOwnBody;
const isArrow = api.isArrowFunction;

fn enclosingThisOwner(node: *Node) ?*Node {
    var saw_arrow = false;
    var current = node.parent;
    while (current) |c| : (current = c.parent) {
        if (isArrow(c)) {
            saw_arrow = true;
            continue;
        }
        if (isFunctionLike(c)) return c;
        if (saw_arrow and c.data == .property_decl and c.parent != null and c.parent.?.data == .class and !gate_types.isStaticMember(c)) return c.parent;
        if (c.data == .source_file) return null;
    }
    return null;
}

pub fn enclosingFunction(node: *const Node) ?*Node {
    return nearestScope(node, false);
}

/// A class is a scope too: its members see the class's own bindings.
fn enclosingScope(node: *const Node) ?*Node {
    return nearestScope(node, true);
}

fn nearestScope(node: *const Node, comptime or_class: bool) ?*Node {
    var current = node.parent;
    while (current) |c| : (current = c.parent) {
        if (isFunctionLike(c) or (or_class and c.data == .class)) return c;
        if (c.data == .source_file) return null;
    }
    return null;
}

/// The scope whose environment the code at `node` runs in. An instance field initializer runs in its
/// class's constructor; the class itself stands for a constructor nobody wrote.
fn runningScope(node: *const Node) ?*Node {
    var child = node;
    var current = node.parent;
    while (current) |c| : (current = c.parent) {
        if (isFunctionLike(c)) return c;
        if (isInstanceInitializer(c, child)) {
            const class = c.parent orelse return null;
            return writtenConstructor(class) orelse class;
        }
        child = c;
    }
    return null;
}

/// Whether `child` is the initializer of the instance field `node` declares.
pub fn isInstanceInitializer(node: *const Node, child: *const Node) bool {
    return node.data == .property_decl and node.data.property_decl.init == child and !gate_types.isStaticMember(node);
}

fn writtenConstructor(class: *const Node) ?*Node {
    for (class.data.class.members) |m| {
        if (api.isConstructor(m) and m.data.func.body != null) return m;
    }
    return null;
}

/// The class an identifier names: by its declaration, a bound or inner expression name, or an alias.
pub fn namedClass(g: *Gate, node: *Node) ?*Node {
    return gate_types.aliasedClassDeclaration(g, node) orelse gate_types.classExpressionTarget(g, node) orelse gate_types.innerClassExpression(g, node);
}

/// Whether every evaluation of `class` makes a class object of its own, held in a binding. A generic
/// class has one descriptor per type tuple instead.
pub fn hasClassBinding(class: *Node) bool {
    return !gate.hasOneClassObject(class) and class.data.class.type_params.items.len == 0;
}

/// Whether `node` names its class where no class object is needed: a type, its own declaration, an
/// alias, `typeof C` and `C.name`, which are all answered at compile time.
fn isInertClassUse(node: *const Node) bool {
    const parent = node.parent orelse return false;
    return switch (parent.data) {
        .expr_with_type_args => {
            const clause = parent.parent orelse return true;
            return clause.data != .heritage_clause or clause.data.heritage_clause.tok != .kw_extends;
        },
        .qualified_name, .typeof_expr => true,
        .class => |x| x.name == node,
        .var_decl => |x| x.init == node and gate_types.isSingleConstDeclarator(parent),
        .prop_access => |x| x.expr == node and api.identifierOrPrivateIs(x.name, "name"),
        else => api.isTypeNode(parent),
    };
}

/// A static with storage of its own: a field, or a method or accessor with a body.
fn isBoundStatic(member: *const Node) bool {
    if (!gate_types.isStaticMember(member)) return false;
    return member.data == .property_decl or (isFunctionLike(member) and member.data.func.body != null);
}

/// Whether `node` is a class whose statics live in the environment of the scope that evaluates it.
pub fn ownsBoundStatics(node: *Node) bool {
    if (node.data != .class or !hasClassBinding(node)) return false;
    for (node.data.class.members) |m| if (isBoundStatic(m)) return true;
    return false;
}

/// The variable or parameter a declaration belongs to: a name in a pattern is declared by the
/// element that holds it, at any depth, and lives exactly as long as a plain name there would.
fn patternRootOf(decl: *const Node) *const Node {
    var root = decl;
    while (root.data == .binding_elem) {
        const pattern = root.parent orelse return root;
        root = pattern.parent orelse return root;
    }
    return root;
}

/// Whether `decl` is a `var` binding, plain or in a pattern: one binding for the whole function.
pub fn isVarBinding(decl: *const Node) bool {
    const root = patternRootOf(decl);
    const list = root.parent orelse return false;
    return root.data == .var_decl and list.data == .var_list and list.data.var_list.kind == .@"var";
}

/// The declaration an identifier reads or writes. In the shorthand `{ a }` the name's own symbol is
/// the property, so the variable has to be asked for by name.
pub fn referencedDeclaration(g: *Gate, node: *Node) ?*Node {
    const parent = node.parent;
    const shorthand = parent != null and parent.?.data == .shorthand_assign and parent.?.data.shorthand_assign.name == node;
    const symbol = (if (shorthand) g.shorthandValueSymbol(node) else g.symbolAt(node)) orelse return null;
    return symbol.value_decl;
}

fn isCapturableDeclaration(decl: *const Node) bool {
    return switch (decl.data) {
        .var_decl, .param, .binding_elem => true,
        else => api.isFunctionDeclaration(decl),
    };
}

fn declarationName(g: *const Gate, decl: *const Node) ?[]const u8 {
    if (decl.data == .class) return gate_types.classDisplayName(decl);
    if (isClassElement(decl)) return api.sourceText(g, api.declarationName(decl) orelse return null);
    const name = switch (decl.data) {
        .func => |x| x.name orelse return null,
        .var_decl => |x| x.name,
        .param => |x| x.name,
        .binding_elem => |x| x.name,
        else => return null,
    };
    return if (name.data == .identifier) name.data.identifier else null;
}

fn isClassElement(decl: *const Node) bool {
    const parent = decl.parent orelse return false;
    return parent.data == .class and (decl.data == .property_decl or decl.data == .func);
}

pub fn loopScopeOf(decl: *const Node) ?*Node {
    var current = decl.parent;
    while (current) |n| : (current = n.parent) {
        if (isFunctionLike(n)) return null;
        if (api.isIterationStatement(n)) return n;
    }
    return null;
}

pub const VisibleDecl = struct { decl: *Node, name: []const u8 };

const VisibleRow = struct { start: u32, decl: *Node, name: []const u8 };

fn visibleLess(_: void, a: VisibleRow, b: VisibleRow) bool {
    return a.start < b.start;
}

/// Variable and parameter bindings a direct `eval` at `node` can name, inner scopes first.
pub fn visibleEvalDecls(a: Allocator, g: *Gate, node: *Node) []const VisibleDecl {
    var seen: std.StringHashMapUnmanaged(void) = .empty;
    var out: std.ArrayList(VisibleDecl) = .empty;
    var at = node.parent;
    while (at) |scope_node| : (at = scope_node.parent) {
        const table = scope_node.locals() orelse continue;
        var rows: std.ArrayList(VisibleRow) = .empty;
        var keys = table.map.keyIterator();
        while (keys.next()) |key| {
            const sym = key.*.resolve();
            if (sym.flags & api.F.variable == 0) continue;
            const decl = sym.value_decl orelse continue;
            if (decl.data != .var_decl and decl.data != .param) continue;
            const decl_file = g.fileOf(decl) orelse continue;
            const call_file = g.fileOf(node) orelse continue;
            if (decl_file != call_file) continue;
            const name_node = switch (decl.data) {
                .var_decl => |v| v.name,
                .param => |p| p.name,
                else => continue,
            };
            if (name_node.data != .identifier) continue;
            rows.append(a, .{ .start = decl.start, .decl = decl, .name = name_node.data.identifier }) catch oom();
        }
        std.mem.sort(VisibleRow, rows.items, {}, visibleLess);
        for (rows.items) |row| {
            if (seen.contains(row.name)) continue;
            seen.put(a, row.name, {}) catch oom();
            out.append(a, .{ .decl = row.decl, .name = row.name }) catch oom();
        }
    }
    return out.items;
}

fn isPerIterationBinding(decl: *const Node) bool {
    if (decl.data == .class or isClassElement(decl)) return loopScopeOf(decl) != null;
    const root = patternRootOf(decl);
    if (root.data != .var_decl or isVarBinding(root)) return false;
    const parent = root.parent orelse return false;
    return (parent.data == .var_list or parent.data == .catch_clause) and loopScopeOf(root) != null;
}

const Owned = std.AutoArrayHashMapUnmanaged(?*Node, []const u8);

const Reference = struct {
    ref: *Node,
    decl_fn: *Node,
    name: []const u8,
    decl: ?*Node,
};

const Walk = struct {
    a: Allocator,
    g: *Gate,
    source: *Node,
    captured: std.AutoArrayHashMapUnmanaged(*Node, Owned) = .empty,
    references: std.ArrayList(Reference) = .empty,

    fn own(w: *Walk, owner: *Node) *Owned {
        const entry = w.captured.getOrPut(w.a, owner) catch oom();
        if (!entry.found_existing) entry.value_ptr.* = .empty;
        return entry.value_ptr;
    }

    fn referenceStatic(w: *Walk, ref: *Node, member: *Node) void {
        // Both halves of an accessor share the name one use spells.
        const name = declarationName(w.g, member) orelse return;
        for (member.parent.?.data.class.members) |half| {
            if (isBoundStatic(half) and std.mem.eql(u8, declarationName(w.g, half) orelse continue, name)) w.reference(ref, half, false);
        }
    }

    /// Records what a use of a class reads, and whether `node` was one.
    fn referenceClass(w: *Walk, node: *Node) bool {
        const target = namedClass(w.g, node) orelse return false;
        if (!hasClassBinding(target)) return false;
        if (node.parent) |access| if (access.data == .prop_access and access.data.prop_access.expr == node) {
            if (gate_types.staticMemberOf(w.g, access, null)) |found| {
                if (hasClassBinding(found.owner)) w.referenceStatic(node, found.member);
                if (!api.isMethodDeclaration(found.member)) return true;
            }
        };
        if (!isInertClassUse(node)) w.reference(node, target, false);
        return true;
    }

    fn visitClassUse(w: *Walk, node: *Node) void {
        if (ownsBoundStatics(node)) {
            for (node.data.class.members) |m| if (isBoundStatic(m)) w.reference(node, m, true);
        }
        if (node.data == .this_expr) if (gate_types.staticThisClass(node)) |self| {
            if (hasClassBinding(self)) w.reference(node, self, false);
        };
        if (node.data == .prop_access and (node.data.prop_access.expr.data == .this_expr or node.data.prop_access.expr.data == .super_expr)) {
            if (gate_types.staticMemberOf(w.g, node, null)) |found| {
                if (hasClassBinding(found.owner)) w.referenceStatic(node, found.member);
            }
        }
    }

    fn visit(w: *Walk, node: *Node) void {
        w.visitClassUse(node);
        if (node.data == .this_expr or node.data == .super_expr) {
            if (enclosingThisOwner(node)) |owner| {
                if (owner != enclosingFunction(node)) {
                    w.own(owner).put(w.a, null, RECEIVER_NAME) catch oom();
                    w.references.append(w.a, .{ .ref = node, .decl_fn = owner, .name = RECEIVER_NAME, .decl = null }) catch oom();
                    if (owner.data == .class) {
                        if (writtenConstructor(owner)) |m| w.own(m).put(w.a, null, RECEIVER_NAME) catch oom();
                    }
                }
            }
        }
        if (node.data == .identifier) {
            if (w.referenceClass(node) or gate_types.isClassAliasUse(w.g, node)) return;
            if (referencedDeclaration(w.g, node)) |decl| {
                if (isCapturableDeclaration(decl) and api.declarationName(decl) != node) w.reference(node, decl, false);
            }
        }
        // A direct eval reads every binding it can see through its address, including ones in its
        // own function: the evaluated code may close over them (docs/INTERPRETER.md §3).
        if (node.data == .call and gate_globals.isGlobalNamed(w.g, node.data.call.callee, "eval")) {
            for (visibleEvalDecls(w.a, w.g, node)) |seen| w.reference(node, seen.decl, true);
        }
        ast.forEachChild(node, w, visit);
    }

    fn reference(w: *Walk, ref: *Node, decl: *Node, same_owner: bool) void {
        const enclosing = runningScope(decl);
        const name = declarationName(w.g, decl) orelse return;
        const decl_fn = enclosing orelse (if (isPerIterationBinding(decl)) w.source else null);
        const owner = decl_fn orelse return;
        const crosses = runningScope(ref) != enclosing;
        if (!crosses and !same_owner) return;
        w.own(owner).put(w.a, decl, name) catch oom();
        if (crosses) w.references.append(w.a, .{ .ref = ref, .decl_fn = owner, .name = name, .decl = decl }) catch oom();
    }
};

const CapturesByDecl = std.AutoArrayHashMapUnmanaged(?*Node, EnvCapture);

const Collect = struct {
    fn record(c: *@This(), n: *Node) void {
        c.result.put(c.a, n, .{
            .env_vars = c.env_vars.get(n) orelse &.{},
            .env_decls = c.env_decls.get(n) orelse &.{},
            .captures = if (c.captures_of.getPtr(n)) |own| own.values() else &.{},
            .needs_env = c.needs_env.contains(n),
        }) catch oom();
    }

    fn visit(c: *@This(), n: *Node) void {
        if (isFunctionLike(n) or n.data == .class) c.record(n);
        ast.forEachChild(n, c, visit);
    }

    a: Allocator,
    result: *CaptureMap,
    env_vars: *const std.AutoHashMapUnmanaged(*Node, []const []const u8),
    env_decls: *const std.AutoHashMapUnmanaged(*Node, []const ?*Node),
    captures_of: *std.AutoHashMapUnmanaged(*Node, CapturesByDecl),
    needs_env: *const std.AutoHashMapUnmanaged(*Node, void),
};

const Entry = struct { decl: ?*Node, name: []const u8 };

fn entryLess(_: void, x: Entry, y: Entry) bool {
    return switch (std.mem.order(u8, x.name, y.name)) {
        .lt => true,
        .gt => false,
        .eq => (if (x.decl) |d| @as(i64, d.start) else -1) < (if (y.decl) |d| @as(i64, d.start) else -1),
    };
}

pub fn analyzeCaptures(a: Allocator, g: *Gate, source: *Node) *CaptureMap {
    var walk: Walk = .{ .a = a, .g = g, .source = source };
    walk.visit(source);

    var env_decls_of: std.AutoHashMapUnmanaged(*Node, []const ?*Node) = .empty;
    var env_vars_of: std.AutoHashMapUnmanaged(*Node, []const []const u8) = .empty;
    var it = walk.captured.iterator();
    while (it.next()) |e| {
        const entries = a.alloc(Entry, e.value_ptr.count()) catch oom();
        for (entries, e.value_ptr.keys(), e.value_ptr.values()) |*out, decl, name| out.* = .{ .decl = decl, .name = name };
        std.sort.block(Entry, entries, {}, entryLess);
        const decls = a.alloc(?*Node, entries.len) catch oom();
        const names = a.alloc([]const u8, entries.len) catch oom();
        for (entries, decls, names) |entry, *d, *n| {
            d.* = entry.decl;
            n.* = entry.name;
        }
        env_decls_of.put(a, e.key_ptr.*, decls) catch oom();
        env_vars_of.put(a, e.key_ptr.*, names) catch oom();
    }

    const hasEnv = struct {
        fn call(vars: *const std.AutoHashMapUnmanaged(*Node, []const []const u8), f: *Node) bool {
            return (vars.get(f) orelse return false).len > 0;
        }
    }.call;

    var captures_of: std.AutoHashMapUnmanaged(*Node, CapturesByDecl) = .empty;
    for (walk.references.items) |r| {
        const ref_fn = runningScope(r.ref) orelse continue;
        const env = env_decls_of.get(r.decl_fn) orelse continue;
        const index = std.mem.indexOfScalar(?*Node, env, r.decl) orelse continue;
        var levels: u32 = 0;
        if (r.decl_fn.data == .class) {
            var at = enclosingScope(ref_fn);
            while (at) |s| : (at = enclosingScope(s)) {
                if (s == r.decl_fn) break;
                if (isFunctionLike(s) and hasEnv(&env_vars_of, s)) levels += 1;
            }
        } else {
            var at = runningScope(ref_fn);
            while (at) |s| : (at = runningScope(s)) {
                if (s == r.decl_fn) break;
                if (hasEnv(&env_vars_of, s)) levels += 1;
            }
        }
        const own = captures_of.getOrPut(a, ref_fn) catch oom();
        if (!own.found_existing) own.value_ptr.* = .empty;
        own.value_ptr.put(a, r.decl, .{ .name = r.name, .decl = r.decl, .levels = levels, .index = @intCast(index) }) catch oom();
    }

    var needs_env: std.AutoHashMapUnmanaged(*Node, void) = .empty;
    for (walk.references.items) |r| {
        const ref_fn = runningScope(r.ref) orelse continue;
        var f: ?*Node = ref_fn;
        if (r.decl_fn.data == .class) {
            while (f) |x| : (f = enclosingScope(x)) {
                if (x == r.decl_fn) break;
                needs_env.put(a, x, {}) catch oom();
            }
            continue;
        }
        while (f) |x| : (f = runningScope(x)) {
            if (x == r.decl_fn) break;
            needs_env.put(a, x, {}) catch oom();
        }
    }

    const result = a.create(CaptureMap) catch oom();
    result.* = .empty;
    var collect: Collect = .{ .a = a, .result = result, .env_vars = &env_vars_of, .env_decls = &env_decls_of, .captures_of = &captures_of, .needs_env = &needs_env };
    collect.record(source);
    collect.visit(source);
    return result;
}
