// @mode: js
// @verdict: error
// @code: STA0012
// A plain function declaration as an if branch is Annex B, sloppy code only.

'use strict';
if (true) function f() {}
