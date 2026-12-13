// @mode: js
// @verdict: error
// @code: STA0012
// A generator declaration is not a legal if branch even in sloppy code.

if (true) function* g() {}
