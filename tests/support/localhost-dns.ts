import dns from 'node:dns';

/**
 * Resolves the subdomains of localhost (app.localhost) to the loopback address in Node, like the browsers do
 * (RFC 6761). Windows only resolves "localhost" itself, so without this the requests of Playwright
 * (request fixture, route.fetch) fail with "getaddrinfo ENOTFOUND app.localhost", unless an entry is added
 * to the hosts file of every machine.
 *
 * Imported by playwright.config.ts, which is loaded by the runner and by each worker.
 */
const isLocalhostSubdomain = (hostname: unknown) =>
  typeof hostname === 'string' && /\.localhost\.?$/i.test(hostname);

function loopback(options: unknown): dns.LookupAddress[] {
  const family = typeof options === 'number' ? options : (options as dns.LookupOptions | undefined)?.family;
  const addresses: dns.LookupAddress[] = [];
  if (family !== 6 && family !== 'IPv6') {
    addresses.push({ address: '127.0.0.1', family: 4 });
  }
  if (family !== 4 && family !== 'IPv4') {
    addresses.push({ address: '::1', family: 6 });
  }
  return addresses;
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
