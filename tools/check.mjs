// Safety checks for the extension. Run with: npm run check
// They keep the promises in docs/privacy.html: only Keka is contacted, with no extra permissions and no outside code.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = 'extension', problems = [];
const fail = text => problems.push(text);
const files = fs.readdirSync(root, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => path.join(f.parentPath ?? f.path, f.name).replaceAll('\\', '/'));
const manifest = JSON.parse(fs.readFileSync(`${root}/manifest.json`, 'utf8'));

// Permissions: a new one needs a change here too, so it can't slip in unnoticed.
const same = (a, b) => JSON.stringify([...(a ?? [])].sort()) === JSON.stringify([...b].sort());
if (manifest.manifest_version !== 3) fail('manifest_version must be 3');
if (!/^\d+\.\d+\.\d+$/.test(manifest.version)) fail('version must look like 1.2.3');
if (!same(manifest.permissions, ['storage', 'alarms', 'notifications', 'scripting'])) fail('permissions changed in manifest.json');
if (!same(manifest.host_permissions, ['https://*.keka.com/*'])) fail('host_permissions changed in manifest.json');
for (const key of ['optional_permissions', 'optional_host_permissions', 'externally_connectable', 'content_security_policy', 'web_accessible_resources', 'update_url']) if (manifest[key]) fail(`${key} is not allowed in manifest.json`);
for (const script of manifest.content_scripts ?? []) if (!same(script.matches, ['https://*.keka.com/*'])) fail('content scripts may only run on keka.com');

// Every file the manifest and the popup name must exist.
const html = fs.readFileSync(`${root}/popup.html`, 'utf8');
const named = [manifest.background.service_worker, manifest.action.default_popup, ...Object.values(manifest.icons), ...manifest.content_scripts.flatMap(c => c.js), ...[...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(m => m[1])];
for (const name of named) if (!files.includes(`${root}/${name}`)) fail(`missing file: ${name}`);

const types = /\.(js|html|css|json|png|woff2|txt)$/;
for (const file of files) {
  if (!types.test(file)) fail(`unexpected file type: ${file}`);
  if (!/\.(js|html|css)$/.test(file)) continue;
  const text = fs.readFileSync(file, 'utf8');
  for (const [url] of text.matchAll(/(?:https?|wss?):\/\/[^\s'"`)<>]+/gi)) {
    if (!/^https:\/\/(\*|app)\.keka\.com(\/|$)/.test(url)) fail(`${file} names another site: ${url}`);
  }
  if (file.endsWith('.js')) {
    for (const [rule, name] of [[/\beval\s*\(/, 'eval'], [/new\s+Function\b/, 'new Function'], [/\bimport\s*\(/, 'import()'], [/\.(inner|outer)HTML\b|insertAdjacentHTML|document\.write/, 'writing HTML from text'], [/sendBeacon|XMLHttpRequest\s*\(|new\s+WebSocket|new\s+EventSource/, 'another way to send data'], [/\batob\s*\(/, 'atob']]) if (rule.test(text)) fail(`${file} uses ${name}`);
    // content.js is a classic script; the rest are modules.
    try { execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' }); } catch (e) { fail(`${file} does not parse: ${String(e.stderr).split('\n').slice(0, 4).join(' ')}`); }
  }
}

if (problems.length) {
  console.error(problems.map(p => `- ${p}`).join('\n'));
  process.exit(1);
}
console.log(`Checks passed: ${files.length} files, version ${manifest.version}`);
