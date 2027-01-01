// Names the output declares for itself cannot be taken at the top of a CommonJS module.
export function exports(): void;
export function exports(x?: number) { return x; }
enum require { A }
class Object { }
export const inner = [require.A, Object, class exports { }];
export function scope(require: number) {
	const exports = require;
	return exports;
}
declare function ambient(): typeof exports;
ambient();
