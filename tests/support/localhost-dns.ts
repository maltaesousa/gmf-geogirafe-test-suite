import dns from 'node:dns';

/**
 * Resolves the subdomains of localhost (app.localhost) to the loopback address in Node, like the browsers do
 * (RFC 6761). Windows only resolves "localhost" itself, so without this the requests of Playwright
 * (request fixture, route.fetch) fail with "getaddrinfo ENOTFOUND app.localhost", unless an entry is added
 * to the hosts file of every machine.
 *
 * Imported by playwright.config.ts, which is loaded by the runner and by each worker.
 */
/**
 * Arguments of the browser, for every test.use({ launchOptions }) that replaces the ones of playwright.config.ts
 */
export const BROWSER_ARGS = [
  // ignoreHTTPSErrors doesn't apply to the service worker script
  '--ignore-certificate-errors',
  // Chrome tries ::1 first for *.localhost, the IPv6 port forwarding of Docker Desktop can hang
  // (the connection is accepted but never answered): use IPv4, like Node (see loopback below)
  '--host-resolver-rules=MAP *.localhost 127.0.0.1'
];

const isLocalhostSubdomain = (hostname: unknown) =>
  typeof hostname === 'string' && /\.localhost\.?$/i.test(hostname);

/**
 * IPv4 only, even when IPv6 is asked: the IPv6 port forwarding of Docker Desktop can hang (the connection
 * is accepted but never answered), the browser does the same (--host-resolver-rules in playwright.config.ts).
 */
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
