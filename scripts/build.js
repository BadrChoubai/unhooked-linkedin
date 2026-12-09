// Builds the extension into dist/: copies the files that ship and writes manifest.json with the
// version from package.json, the one place the version lives.
//
// Set EXTENSION_UPDATE_URL to add a Firefox update_url, so a self-distributed copy updates
// itself (CI does this; see the README).

import fs from 'node:fs';

const here = (p) => new URL(p, import.meta.url).pathname;
const dist = here('../dist/');

const { version } = JSON.parse(fs.readFileSync(here('../package.json'), 'utf8'));
const manifest = JSON.parse(fs.readFileSync(here('../manifest.json'), 'utf8'));
manifest.version = version;
if (process.env.EXTENSION_UPDATE_URL) {
  manifest.browser_specific_settings.gecko.update_url = process.env.EXTENSION_UPDATE_URL;
}

fs.rmSync(dist, { recursive: true, force: true });
for (const dir of ['src', 'popup', 'icons']) {
  fs.cpSync(here(`../${dir}`), `${dist}${dir}`, { recursive: true });
}
fs.writeFileSync(`${dist}manifest.json`, JSON.stringify(manifest, null, 2) + '\n');

console.log(`Built dist/ (version ${version}${manifest.browser_specific_settings.gecko.update_url ? ', with update_url' : ''})`);
