/**
 * A build may target local previews or HTTPS custom domains. Only public
 * site origins are read, never token or account configuration.
 * @param {Record<string, string | undefined>} env
 */
const localHosts = new Set(['127.0.0.1', 'localhost', '[::1]']);
export function isPublicOrigin(origin) {
  const url = new URL(origin);
  return url.protocol === 'https:' && !localHosts.has(url.hostname);
}
export function origins(env) {
  const keys = ['SITE', 'DOCS', 'HUB'];
  const provided = keys.filter((key) => env['PUBLIC_' + key + '_ORIGIN'] !== undefined);
  if (provided.length > 0 && provided.length < keys.length)
    throw new Error('Set all PUBLIC_*_ORIGIN values together');
  const parse = (key, port) => {
    const input = env['PUBLIC_' + key + '_ORIGIN'] ?? 'http://127.0.0.1:' + port;
    const url = new URL(input);
    const local = localHosts.has(url.hostname);
    if (
      (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      url.pathname !== '/'
    )
      throw new Error('Use an HTTPS origin or loopback address for ' + key);
    return url.origin;
  };
  return { site: parse('SITE', 4321), docs: parse('DOCS', 4322), hub: parse('HUB', 4323) };
}
