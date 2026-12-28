import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';

function inventory(root, files = new Map(), prefix = '') {
  if (!lstatSync(root).isDirectory()) throw new Error('Expected a directory: ' + root);
  for (const entry of readdirSync(root, {withFileTypes:true})) {
    const path = join(root,entry.name), name = join(prefix,entry.name);
    if (entry.isDirectory()) inventory(path,files,name);
    else if (!entry.isFile() || files.has(name)) throw new Error('Unsafe or duplicate build path: ' + name);
    else files.set(name,path);
  }
  return files;
}

// APFS can resolve paths with different case or normalization to one file.
// Reject ambiguous components before writing or deleting anything.
function checkSpelling(names) {
  const seen = new Map();
  for (const name of names) {
    let prefix = '';
    for (const part of name.split('/')) {
      prefix += '/' + part;
      const key = prefix.normalize('NFD').toLowerCase();
      if (seen.has(key) && seen.get(key) !== prefix) throw new Error('Ambiguous output path: '+name);
      seen.set(key,prefix);
    }
  }
}

// Compare bytes instead of timestamps. Write the entry point last, then retire
// stale chunks so neither Wrangler nor the receipt checker sees old bundles.
export function syncOutput(publicDir, stage, out) {
  const source = inventory(stage);
  if (!source.has('index.html') || ![...source.keys()].some(key => /^assets\/index-.*\.js$/.test(key)))
    throw new Error('Incomplete build');
  inventory(publicDir,source);
  mkdirSync(out,{recursive:true});
  const old = inventory(out);
  checkSpelling([...source.keys(), ...old.keys()]);
  const stats = {reused:0,bytesReused:0,written:0,removed:0};
  const names = [...source.keys()].filter(name => name !== 'index.html');
  for (const name of [...names,'index.html']) {
    const data = readFileSync(source.get(name));
    const dest = join(out,name);
    if (old.delete(name) && data.equals(readFileSync(dest))) {
      stats.reused++;
      stats.bytesReused += data.length;
      continue;
    }
    mkdirSync(dirname(dest),{recursive:true});
    const tmp = dest + '.' + randomUUID();
    try {
      writeFileSync(tmp,data,{flag:'wx'});
      renameSync(tmp,dest);
    } finally {
      if (existsSync(tmp)) unlinkSync(tmp);
    }
    stats.written++;
  }
  for (const file of old.values()) {
    unlinkSync(file);
    stats.removed++;
  }
  const final = inventory(out);
  if (source.size !== final.size || names.concat('index.html').some(name => !final.has(name)))
    throw new Error('Output inventory does not match build');
  return stats;
}
