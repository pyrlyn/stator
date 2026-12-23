const std = @import("std");

pub fn build(b: *std.Build) void {
    const target = b.standardTargetOptions(.{});
    const optimize = b.standardOptimizeOption(.{});

    const mod = b.createModule(.{
        .root_source_file = b.path("src/main.zig"),
        .target = target,
        .optimize = optimize,
    });
    const spindle = b.dependency("spindle", .{ .target = target, .optimize = optimize }).module("spindle");
    const jstext = b.dependency("jstext", .{ .target = target, .optimize = optimize }).module("jstext");
    mod.addImport("spindle", spindle);
    mod.addImport("jstext", jstext);

    const lib = b.addModule("stator_transpiler", .{
        .root_source_file = b.path("src/lib.zig"),
        .target = target,
        .optimize = optimize,
    });
    lib.addImport("spindle", spindle);
    lib.addImport("jstext", jstext);

    const exe = b.addExecutable(.{ .name = "stator-transpiler", .root_module = mod });
    b.installArtifact(exe);

    const run = b.addRunArtifact(exe);
    run.addPassthruArgs();
    b.step("run", "Run stator-transpiler").dependOn(&run.step);

    const tests = b.addTest(.{ .root_module = mod });
    b.step("test", "Run unit tests").dependOn(&b.addRunArtifact(tests).step);
}
