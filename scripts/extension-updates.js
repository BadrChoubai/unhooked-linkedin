// Write updates.json next to a signed .xpi, in the format Firefox polls for self-hosted add-ons:
// https://extensionworkshop.com/documentation/manage/updating-your-extension/
//
//   node scripts/extension-updates.js artifacts/unhooked-linkedin-0.1.1.xpi https://github.com/<owner>/<repo>/releases/download/v0.1.1
//
// The second argument is the URL the .xpi is downloaded from, minus the file name.
// Firefox checks the hash before installing.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const [xpi, base] = process.argv.slice(2);
if (!xpi || !base) {
  console.error('usage: extension-updates.js <signed.xpi> <download base URL>');
  process.exit(1);
}
const file = path.basename(xpi);
const version = file.match(/-(\d+\.\d+\.\d+)\.xpi$/)?.[1];
if (!version) {
  console.error(`can't read a version from ${file}; expected unhooked-linkedin-<x.y.z>.xpi`);
  process.exit(1);
}

const manifest = JSON.parse(fs.readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
const { id } = manifest.browser_specific_settings.gecko;
const hash = crypto.createHash('sha256').update(fs.readFileSync(xpi)).digest('hex');
const updates = {
  addons: {
    [id]: {
      updates: [{ version, update_link: `${base.replace(/\/$/, '')}/${file}`, update_hash: `sha256:${hash}` }],
    },
  },
};
const out = path.join(path.dirname(xpi), 'updates.json');
fs.writeFileSync(out, JSON.stringify(updates, null, 2) + '\n');
console.log(`Wrote ${out} (${id} ${version})`);
