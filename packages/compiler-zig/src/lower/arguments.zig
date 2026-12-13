//! The function-scoped `arguments` pseudo-variable in non-arrow functions.
const c = @import("ctx.zig");
const api = c.api;
const members = @import("members.zig");
const expressions = @import("expressions.zig");

const Lower = c.Lower;
const Node = c.Node;
const Scope = c.Scope;
const Expression = c.Expression;
const E = c.E;

pub fn lowerArgumentsExpression(l: *Lower, node: *Node, b: *Scope) E!?Expression {
    const argv_user_base = l.peekArgumentsArgvBase() orelse return null;
    switch (node.data) {
        .prop_access => |x| {
            if (x.expr.data != .identifier or !api.identifierIs(x.expr, "arguments")) return null;
            if (!c.eql(members.propertyText(node), "length")) return null;
            return l.ex(.arguments_length, .{ .type = c.H_NUMBER, .span = l.span(node), .argv_user_base = argv_user_base });
        },
        .elem_access => |x| {
            if (x.expr.data != .identifier or !api.identifierIs(x.expr, "arguments")) return null;
            const index = try expressions.lowerExpression(l, x.index, b);
            return l.ex(.arguments_element, .{ .type = c.hUnknown(false), .span = l.span(node), .index = index, .argv_user_base = argv_user_base });
        },
        else => return null,
    }
}