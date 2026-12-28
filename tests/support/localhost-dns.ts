import dns from 'node:dns';

// Resolves *.localhost to 127.0.0.1 in Node, like browsers do: Windows only resolves "localhost" itself.
// Imported by playwright.config.ts, so it runs in the runner and every worker.

/** Reuse in any test.use({ launchOptions }), which replaces the config ones */
export const BROWSER_ARGS = [
  // ignoreHTTPSErrors doesn't apply to the service worker script
  '--ignore-certificate-errors',
  // Docker Desktop IPv6 port forwarding can hang, force IPv4
  '--host-resolver-rules=MAP *.localhost 127.0.0.1',
  // The software rendering, default in headless mode, is too slow for the 3D tiles
  '--enable-gpu'
];

const isLocalhostSubdomain = (hostname: unknown) =>
  typeof hostname === 'string' && /\.localhost\.?$/i.test(hostname);

/** IPv4 only: Docker Desktop IPv6 port forwarding can hang */
function loopback(_options: unknown): dns.LookupAddress[] {
  return [{ address: '127.0.0.1', family: 4 }];
}

const wantsAll = (options: unknown) => typeof options === 'object' && options !== null && !!(options as any).all;

const originalLookup = dns.lookup;
(dns as any).lookup = function (hostname: string, options: any, callback?: any) {
  if (!isLocalhostSubdomain(hostname)) {
    return (originalLookup as any).apply(dns, arguments);
  }
  if (typeof options === 'function') {
    callback = options;
    options = undefined;
  }
  const addresses = loopback(options);
  process.nextTick(() =>
    wantsAll(options) ? callback(null, addresses) : callback(null, addresses[0].address, addresses[0].family)
  );
};

const originalPromisesLookup = dns.promises.lookup;
(dns.promises as any).lookup = async function (hostname: string, options?: any) {
  if (!isLocalhostSubdomain(hostname)) {
    return (originalPromisesLookup as any).apply(dns.promises, arguments);
  }
  const addresses = loopback(options);
  return wantsAll(options) ? addresses : addresses[0];
};
