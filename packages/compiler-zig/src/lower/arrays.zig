//! Array literals and the spread lists calls share with them.
const std = @import("std");
const c = @import("ctx.zig");
const Lower = c.Lower;
const Node = c.Node;
const Scope = c.Scope;
const Expression = c.Expression;
const HType = c.HType;
const Span = c.Span;
const E = c.E;
const H = c.H;
const N = c.N;
const gt = c.gt;
const expressions = @import("expressions.zig");
const calls = @import("calls.zig");

pub const Segment = union(enum) {
    elems: *c.ExprList,
    spread: Expression,
};

pub const Segments = std.ArrayList(Segment);

fn arrayConcatExpr(l: *Lower, target: Expression, other: Expression, span: Span) Expression {
    const t = if (N.ARRAY_OPS.get(.concat).result == .self) target.getType() else c.hUnknown(false);
    return l.ex(.array_op, .{ .type = t, .span = span, .op = .concat, .target = target, .args = l.dupe(Expression, &.{other}), .spread = true });
}

fn emptyArrayLiteral(l: *Lower, t: *const HType, span: Span) Expression {
    return l.ex(.array_literal, .{ .type = t, .span = span, .elements = &.{} });
}

fn spreadOperand(l: *Lower, operand: Expression, span: Span) Expression {
    if (operand.getType().* == .array) return operand;
    return calls.globalCallNode(l, .@"...", l.dupe(Expression, &.{operand}), l.hArray(c.hUnknown(false)), span);
}

pub fn foldSpreadList(l: *Lower, segments: []const Segment, list_type: *const HType, span: Span) Expression {
    const empty_type = if (list_type.* == .array) list_type else l.hArray(c.hUnknown(false));
    var result: ?Expression = null;
    for (segments, 0..) |segment, index| switch (segment) {
        .elems => |list| {
            const run = l.ex(.array_literal, .{ .type = list_type, .span = span, .elements = list.items });
            result = if (result) |r| arrayConcatExpr(l, r, run, span) else run;
        },
        .spread => |spread| {
            const piece = spreadOperand(l, spread, span);
            if (result) |r| {
                result = arrayConcatExpr(l, r, piece, span);
            } else if (H.hTypeEquals(piece.getType(), empty_type)) {
                result = if (index + 1 < segments.len) piece else arrayConcatExpr(l, piece, emptyArrayLiteral(l, empty_type, span), span);
            } else {
                result = arrayConcatExpr(l, emptyArrayLiteral(l, empty_type, span), piece, span);
            }
        },
    };
    return result orelse emptyArrayLiteral(l, empty_type, span);
}

/// `lower` takes one element node, unwrapped from its spread.
pub fn lowerSpreadSegments(l: *Lower, elements: []const *Node, lower: anytype) E!Segments {
    var segments: Segments = .empty;
    for (elements) |element| {
        const is_spread = element.data == .spread_elem;
        const lowered = try lower.lower(if (is_spread) element.data.spread_elem.expr else element);
        if (is_spread) {
            l.push(&segments, Segment{ .spread = lowered });
            continue;
        }
        if (segments.items.len > 0 and segments.items[segments.items.len - 1] == .elems) {
            l.push(segments.items[segments.items.len - 1].elems, lowered);
        } else {
            const list = l.create(c.ExprList.empty);
            l.push(list, lowered);
            l.push(&segments, Segment{ .elems = list });
        }
    }
    return segments;
}

pub fn emptyArrayContextType(l: *Lower, node: *Node, b: ?*Scope) ?*const HType {
    if (node.data.array_lit.elems.len != 0) return null;
    const contextual = gt.layoutContextualType(l.g, node) orelse return null;
    const declared = l.toH(contextual);
    const t = if (b) |scope| expressions.ground(l, declared, scope) else declared;
    return if (t.* == .array and !H.hasTypeParam(t)) t else null;
}

const PlainLower = struct {
    l: *Lower,
    b: *Scope,

    pub fn lower(s: PlainLower, element: *Node) E!Expression {
        return expressions.lowerExpression(s.l, element, s.b);
    }
};

fn contextualArrayIsSpecific(l: *Lower, node: *Node) bool {
    const contextual = gt.layoutContextualType(l.g, node) orelse return false;
    if (!l.g.isArrayType(contextual)) return false;
    const args = l.g.typeArguments(contextual);
    if (args.len == 1 and (c.api.isAnyFlag(args[0]) or args[0].data == .unknown)) return false;
    return true;
}

fn classOfElement(l: *Lower, el: *Node) ?*Node {
    if (el.data == .spread_elem) return null;
    return gt.aliasedClassDeclaration(l.g, el) orelse gt.classExpressionTarget(l.g, el) orelse gt.innerClassExpression(l.g, el);
}

fn classExtends(l: *Lower, derived: *Node, base: *Node) bool {
    if (derived == base) return true;
    if (derived.data != .class) return false;
    for (derived.data.class.heritage) |clause| {
        if (clause.data != .heritage_clause) continue;
        for (clause.data.heritage_clause.types) |super| {
            const target = if (super.data == .expr_with_type_args) super.data.expr_with_type_args.expr else super;
            const parent = classOfElement(l, target) orelse continue;
            if (classExtends(l, parent, base)) return true;
        }
    }
    return false;
}

fn mixedTypedArray(elems: []const Expression) bool {
    var first: ?*const HType = null;
    for (elems) |e| {
        const element = e.getType();
        if (element.* != .uint8array) return false;
        if (first) |seen| {
            if (!H.hTypeEquals(seen, element)) return true;
        } else first = element;
    }
    return false;
}

fn shareABase(l: *Lower, classes: []const *Node) bool {
    for (classes) |base| {
        var ok = true;
        for (classes) |class| if (!classExtends(l, class, base)) {
            ok = false;
        };
        if (ok) return true;
    }
    return false;
}

/// `[Shape, Square]` with no annotation. The checker merges the constructors into one function;
/// tsc keeps them apart, so the array's element is Unknown.
fn arrayLiteralType(l: *Lower, node: *Node, b: *Scope) *const HType {
    const t = expressions.typeAt(l, node, b);
    // ts mode's one merged constructor is what tsc records. js mode keeps unrelated classes apart.
    if (l.g.mode != .js or t.* != .array or t.array.element.* != .@"fn") return t;
    if (contextualArrayIsSpecific(l, node)) return t;
    const elems = node.data.array_lit.elems;
    if (elems.len < 2) return t;
    const classes = l.a.alloc(*Node, elems.len) catch c.oom();
    for (elems, classes) |el, *slot| slot.* = classOfElement(l, el) orelse return t;
    if (shareABase(l, classes)) return t;
    return H.hArray(l.a, c.hUnknown(false)) catch c.oom();
}

pub fn lowerArrayLiteralExpression(l: *Lower, node: *Node, b: *Scope) E!Expression {
    const span = l.span(node);
    const elements = node.data.array_lit.elems;
    const literal_type = emptyArrayContextType(l, node, b) orelse arrayLiteralType(l, node, b);
    var has_spread = false;
    for (elements) |element| has_spread = has_spread or element.data == .spread_elem;
    if (!has_spread) {
        const out = l.a.alloc(Expression, elements.len) catch c.oom();
        for (elements, out) |element, *slot| slot.* = try expressions.lowerExpression(l, element, b);
        // `Buffer` is a `Uint8Array` subclass. A list that mixes the two is the union, which is
        // Unknown; the checker's best common type collapses both to the plain view.
        const element_type = if (mixedTypedArray(out) and literal_type.* == .array and H.hTypeEquals(literal_type.array.element, H.H_UINT8ARRAY))
            H.hArray(l.a, c.hUnknown(false)) catch c.oom()
        else
            literal_type;
        return l.ex(.array_literal, .{ .type = element_type, .span = span, .elements = out });
    }
    const segments = try lowerSpreadSegments(l, elements, PlainLower{ .l = l, .b = b });
    return foldSpreadList(l, segments.items, literal_type, span);
}
