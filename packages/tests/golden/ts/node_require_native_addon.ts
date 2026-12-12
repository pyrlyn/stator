// createRequire resolving a present `.node` file (issue #398): MODULE_NOT_FOUND → ERR_DLOPEN_FAILED.
import { createRequire } from 'node:module';
import { mkdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = '/tmp/stator_native_addon_golden';
mkdirSync(dir);
const addon = join(dir, 'addon.node');
writeFileSync(addon, 'not a native addon');
const requirer = join(dir, 'native-addon.js');
writeFileSync(requirer, '');

const require = createRequire(requirer);
try {
  require('./addon.node');
  console.log('no error');
} catch (e) {
  const err = e as { code: string; message: string };
  console.log(err.code, err.message.split('\n')[0]);
}

unlinkSync(addon);
unlinkSync(requirer);
rmdirSync(dir);