// Builds the two downloads in docs/ from extension/ and installer/. Run with: npm run build
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const docs = path.resolve('docs'), temp = fs.mkdtempSync(path.join(os.tmpdir(), 'keka-hours-'));
function zip(folder, name) {
  const out = path.join(temp, name), items = fs.readdirSync(folder);
  // Windows 10 and later include a tar that can write zip files.
  if (process.platform === 'win32') execFileSync(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe'), ['-a', '-c', '-f', out, ...items], { cwd: folder });
  else execFileSync('zip', ['-qr', out, ...items], { cwd: folder });
  fs.copyFileSync(out, path.join(docs, name));
  console.log(`docs/${name}`);
}

zip(path.resolve('extension'), 'hours-left-for-keka.zip');
const box = path.join(temp, 'installer', 'HoursLeftForKeka');
fs.mkdirSync(box, { recursive: true });
fs.cpSync('extension', path.join(box, 'extension'), { recursive: true });
// Windows needs CRLF line endings in batch files, whatever Git checked out.
fs.writeFileSync(path.join(box, 'Install.bat'), fs.readFileSync('installer/Install.bat', 'utf8').replace(/\r?\n/g, '\r\n'));
zip(path.join(temp, 'installer'), 'hours-left-installer.zip');
fs.rmSync(temp, { recursive: true, force: true });
