/**
 * @overload
 * @param {number} a
 * @returns {number}
 */
/**
 * @overload
 * @param {string} a
 * @returns {string}
 */
/**
 * @param {unknown} a
 * @returns {unknown}
 */
function identity(a) {
    return a;
}
identity(1).toFixed();
identity("ok").toUpperCase();
identity(true);
/** @overload
 * @param {string} arg
 * @returns {string}
 */
/** @overload
 * @param {number} arg
 * @param {number} [extra]
 * @returns {number}
 */
/** @param {unknown} arg @param {unknown} [extra] @returns {unknown} */
function test(arg,extra) { return arg; }
test(1,2).toFixed();
test('ok').toUpperCase();
test(true);
