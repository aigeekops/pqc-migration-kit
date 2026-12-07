import { connect } from 'cloudflare:sockets';
import './build/wasm_exec.js';
import wasm from './build/client.wasm';
import roots from './build/roots.mjs';

export async function observeHome(host, ip) {
  // Go verifies the operator's hostname against public roots on this exact TCP stream.
  const tcp = connect({ hostname: ip, port: 443 }, { secureTransport: 'off' });
  void tcp.closed.catch(() => {});
  const reader = tcp.readable.getReader(), writer = tcp.writable.getWriter();
  const bridgeKey = 'pqc_' + crypto.randomUUID();
  let expired = false;
  const timer = setTimeout(() => { expired = true; void tcp.close().catch(() => {}); }, 10000);
  try {
    await tcp.opened;
    const bridge = { host, roots,
      async read() { const chunk = await reader.read(); return chunk.done ? null : chunk.value; },
      write(chunk) { return writer.write(chunk); }
    };
    globalThis[bridgeKey] = bridge;
    const go = new globalThis.Go();
    go.argv = ['pqc-https', bridgeKey];
    const instance = await WebAssembly.instantiate(wasm, go.importObject);
    await go.run(instance);
    const facts = JSON.parse(bridge.result);
    if (expired && facts.httpReason) facts.httpReason = 'timeout';
    if (expired && facts.error) facts.error = 'timeout';
    return { ip, ...facts };
  } catch {
    return { ip, error: expired ? 'timeout' : 'connection' };
  } finally {
    clearTimeout(timer);
    delete globalThis[bridgeKey];
    reader.releaseLock();
    writer.releaseLock();
    await tcp.close().catch(() => {});
  }
}
