import { build } from 'vite';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { syncOutput } from './sync-output.mjs';

// Studio's launcher checks both volumes and holds the project's build lock.
if (process.env.SOONAMI_STUDIO_OUTPUT !== '1') {
  await build();
} else {
  const stage = mkdtempSync(join(process.env.TMPDIR, 'soonami-build-'));
  try {
    await build({build: {outDir:stage, copyPublicDir:false, emptyOutDir:false}});
    console.log('Studio output', syncOutput('public',stage,'dist'));
  } finally {
    rmSync(stage, {recursive:true,force:true});
  }
}
