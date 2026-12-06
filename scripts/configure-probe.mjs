import { writeFile } from 'node:fs/promises';
import { publicProbeUrl } from '../web/probe-config.mjs';

try {
  const url = publicProbeUrl(process.env.TLS_PROBE_URL);
  const config = { tlsProbeUrl: url?.href ?? null };
  await writeFile(new URL('../web/probe-config.json', import.meta.url), JSON.stringify(config, null, 2) + '\n');
  console.log(url ? 'Public TLS probe configured.' : 'Local material checks and examples enabled. Set TLS_PROBE_URL to enable public TLS checks.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
