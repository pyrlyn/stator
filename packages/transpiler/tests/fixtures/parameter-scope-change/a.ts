// Whether a parameter needs a temporary below ES2017 decides if the block's variables are in scope.
function a1(a: unknown = x, b = class { static y = 1 }) { var x = 1; return [a, b, x]; }
function a2(a: unknown = x, { ...b } = { c: 1 }) { var x = 1; return [a, b, x]; }
function a3(a: unknown = x, { b = { ...{ c: 1 } } }: { b?: object }) { var x = 1; return [a, b, x]; }
function a4(a: unknown = x, [...b] = [1]) { var x = 1; return [a, b, x]; }
function a5(a: unknown = x, b = a ?? 1) { var x = 1; return [a, b, x]; }
function a6(a: unknown = x, b = (a as any)?.c) { var x = 1; return [a, b, x]; }
function a7(a: unknown = x, b = class { static { } }) { var x = 1; return [a, b, x]; }
function a8(a: unknown = x, b = class { static m() { } }) { var x = 1; return [a, b, x]; }
function a9(a: unknown = x, b = () => a ?? 1) { var x = 1; return [a, b, x]; }
function a10(a: unknown = x, b = (() => { const { ...z } = { z: 1 }; return z; })()) { var x = 1; return [a, b, x]; }
function a11(a: any = x, b = ({ ...a } = { c: 1 })) { var x = 1; return [a, b, x]; }
function a12(a: any = x, b = class { y = 1; }) { var x = 1; return [a, b, x]; }
function a13(a: any = x, b = class { static [a ?? 'x']() { } }) { var x = 1; return [a, b, x]; }
function a14(a: any = x, b = class { c = a ?? 1 }) { var x = 1; return [a, b, x]; }
function a15(a: any = x, b = { m() { return a ?? 1; } }) { var x = 1; return [a, b, x]; }
