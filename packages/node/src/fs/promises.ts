// `node:fs/promises` (#393): every member lives in `internal/fs-promises.ts`, and the default export
// is that module's namespace, as `node:fs` does it.

import * as promises from '../internal/fs-promises.ts';

export * from '../internal/fs-promises.ts';

export default promises;
