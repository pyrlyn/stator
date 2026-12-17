// Issue #386: new Set/Map from an iterable.
console.log(new Set([1, 2, 2]).size);
console.log(new Map([["a", 1]]).get("a"));