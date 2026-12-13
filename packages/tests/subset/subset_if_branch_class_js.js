// @mode: js
// @verdict: error
// @code: STA0012
// A class declaration is not a statement: Node throws a SyntaxError for it as an if branch.

if (false) ; else class C {}
