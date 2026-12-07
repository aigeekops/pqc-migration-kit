import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { rootCertificates } from 'node:tls';

const goRoot = execFileSync('go', ['env', 'GOROOT'], { encoding: 'utf8' }).trim();
mkdirSync('build', { recursive: true });
execFileSync('go', ['build', '-trimpath', '-ldflags=-s -w', '-o', 'build/client.wasm', './client'], {
  env: { ...process.env, GOOS: 'js', GOARCH: 'wasm' }, stdio: 'inherit'
});
copyFileSync(join(goRoot, 'lib/wasm/wasm_exec.js'), 'build/wasm_exec.js');
writeFileSync('build/roots.mjs', 'export default ' + JSON.stringify(rootCertificates.join('\n')) + ';\n');
