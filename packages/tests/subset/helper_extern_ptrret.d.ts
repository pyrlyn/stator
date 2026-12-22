/** Borrowed NUL-terminated UTF-8 at the FFI boundary (docs/FFI.md section 3). */
type CString = string & { readonly __statorCstr: "CString" };

/** An opaque handle owned by the C library, never dereferenced by generated code. */
type sqlite3 = { readonly __brand: "sqlite3" };

/** @statorExtern */
declare function extOpenDb(path: CString): sqlite3;

/** @statorExtern */
declare function extQuery(db: sqlite3): number;

/** @statorExtern */
declare function extClose(db: sqlite3): void;
