import { copyFileSync } from 'fs';
import { basename, join } from 'path';

import { ensureDirectory } from '../utils/fileManagement.js';
import { publicDir, srcFiles } from './index.js';

/**
 * @description ensures directories exist and populates the Chronous logo
 */
export function populateChronousLogo() {
  ensureDirectory(publicDir.logoDir);
  try {
    const logoName = basename(srcFiles.logo);
    copyFileSync(srcFiles.logo, join(publicDir.logoDir, logoName));
  } catch (_) {
    /* we do not handle this */
  }
}
