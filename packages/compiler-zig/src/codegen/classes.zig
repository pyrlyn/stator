//! Class objects and descriptors of classes whose evaluation can repeat (docs/VALUE.md §4.26).
//! Mirrors `packages/compiler/src/codegen/classes.ts`.

const std = @import("std");
const nodes = @import("../hir/nodes.zig");
const emitter = @import("emitter.zig");
const helpers = @import("helpers.zig");
const literals = @import("literals.zig");
const slots = @import("slots.zig");

const Emitter = emitter.Emitter;
const Error = emitter.Error;

/// The class object a by-name use of `class_name` reads when each evaluation makes its own.
pub fn evaluatedClass(e: *Emitter, class_name: []const u8) Error!?[]const u8 {
    const binding = (try e.classAt(class_name)).value_binding orelse return null;
    return try slots.slotRef(e, binding);
}

/// The closure of a member `owner` declares, called with `receiver` as its `this`. A class evaluated
/// here may not be the one that built the receiver, so a member that reads an environment takes it
/// from the receiver's own class.
pub fn memberClosure(e: *Emitter, owner: []const u8, function: *const nodes.FunctionExpr, receiver: []const u8) Error![]const u8 {
    if ((try e.classAt(owner)).value_binding == null) return e.closureValue(function);
    return e.closureValueIn(function, try e.fmt("jsrt_class_env({s}, &_jsrt_class_{d})", .{ receiver, e.class_ids.get(owner).? }));
}

/// One evaluation of a class: its class object, stored in the class's own binding.
pub fn bindClassExpr(e: *Emitter, class: *const nodes.ClassDeclaration, binding: []const u8) Error![]const u8 {
    const id = e.class_ids.get(class.name).?;
    const base = if (class.base) |name| try evaluatedClass(e, name) else null;
    return e.fmt("{s} = jsrt_class_bind(&_jsrt_class_{d}, {s}, {s}, {s}, {s}, {s}, {s})", .{
        try slots.slotRef(e, binding),
        id,
        base orelse "JSRT_UNDEFINED",
        if (try boundMethods(e, class) == null) "NULL" else try e.fmt("_jsrt_bound_{d}", .{id}),
        try constructorName(e, class),
        try constructorArity(e, class),
        e.currentEnv(),
        try boundStatics(e, class),
    });
}

/// The templates `jsrt_class_bind` closes over an environment, parallel to the method table, or null
/// when no method of `class` reads one.
pub fn boundMethods(e: *Emitter, class: *const nodes.ClassDeclaration) Error!?[]const u8 {
    if (class.value_binding == null) return null;
    var own: emitter.Parts = .empty;
    var reads = false;
    for (class.vtable) |entry| {
        const function = if (std.mem.eql(u8, entry.class_name, class.name)) methodNamed(class, entry.name) else null;
        const bound = function != null and function.?.needs_env;
        reads = reads or bound;
        try own.append(e.arena, if (bound) try e.fmt("&_jsrt_closure_{d}", .{try e.functionId(function.?)}) else "NULL");
    }
    return if (reads) try e.join(own.items) else null;
}

fn methodNamed(class: *const nodes.ClassDeclaration, name: []const u8) ?*const nodes.FunctionExpr {
    for (class.methods) |method| if (std.mem.eql(u8, method.name, name)) return method.@"fn";
    return null;
}

/// The statics rows of one evaluation: each points at the environment slot or global that holds the
/// member, never at a frame slot, which the class can outlive.
fn boundStatics(e: *Emitter, class: *const nodes.ClassDeclaration) Error![]const u8 {
    if (class.static_props.len == 0) return "NULL";
    var rows: emitter.Parts = .empty;
    for (class.static_props) |row| {
        const slot = try slots.slotRef(e, row.binding);
        if (std.mem.startsWith(u8, slot, "JSRT_LOCAL")) return e.fail("static {s} of an evaluated class lives in a frame", .{row.binding});
        try rows.append(e.arena, try staticRow(e, row, slot));
    }
    try rows.append(e.arena, statics_end);
    return e.fmt("(const JSRTStaticEntry[]){{{s}}}", .{try e.join(rows.items)});
}

pub const statics_end = "{NULL, NULL, 0}";

pub fn staticRow(e: *Emitter, row: nodes.StaticProp, slot: []const u8) Error![]const u8 {
    return e.fmt("{{{s}, &{s}, {s}}}", .{ try literals.cNameLiteral(e.arena, row.name), slot, staticKind(row.kind) });
}

fn staticKind(kind: nodes.StaticPropKind) []const u8 {
    return switch (kind) {
        .field => "JSRT_STATIC_FIELD",
        .method => "JSRT_STATIC_METHOD",
        .get => "JSRT_STATIC_GETTER",
        .set => "JSRT_STATIC_SETTER",
    };
}

/// Class object of a generic class read as a value (`jsrt_class_object_new`, docs/VALUE.md §4.26).
pub fn freshClassObjectExpr(e: *Emitter, class_name: []const u8) Error![]const u8 {
    const class = try e.classAt(class_name);
    return e.fmt("jsrt_class_object_new(&_jsrt_class_{d}, {s}, {s}, {s})", .{
        e.class_ids.get(class_name).?,
        try constructorName(e, class),
        try constructorArity(e, class),
        try literals.cNameLiteral(e.arena, literals.descriptorName(class_name)),
    });
}

pub fn constructorName(e: *Emitter, class: *const nodes.ClassDeclaration) Error![]const u8 {
    const ctor = class.ctor orelse return "NULL";
    return e.fmt("_jsrt_fn_{d}", .{try e.functionId(ctor.@"fn")});
}

pub fn constructorArity(e: *Emitter, class: *const nodes.ClassDeclaration) Error![]const u8 {
    const ctor = class.ctor orelse return "0";
    if (ctor.implicit == true) return "0";
    return e.fmt("{d}", .{helpers.closureMeta(ctor.@"fn").arity});
}
