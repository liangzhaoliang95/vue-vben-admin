import { parseDocument } from 'yaml';

interface Kubeconfig {
  'current-context': string;
  contexts: { context: { cluster: string }; name: string }[];
  clusters: {
    cluster: {
      'insecure-skip-tls-verify'?: boolean;
      server: string;
      'tls-server-name'?: string;
    };
    name: string;
  }[];
}

export function readEndpoint(raw: string) {
  if (!raw.trim() || raw.length > 65_535) return;
  try {
    const doc = parseDocument(raw, { logLevel: 'silent' });
    if (doc.errors.length > 0) return;
    const cfg = doc.toJS({ maxAliasCount: 50 }) as Kubeconfig;
    const ctx = cfg.contexts.find(
      (item) => item.name === cfg['current-context'],
    );
    const cluster = cfg.clusters.find(
      (item) => item.name === ctx?.context.cluster,
    )?.cluster;
    if (!cluster || !ctx) return;
    const url = new URL(cluster.server);
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      return;
    return {
      server: cluster.server,
      host: url.hostname.replaceAll(/^\[|\]$/g, ''),
      port: Number(url.port || 443),
      path: url.pathname === '/' ? '' : url.pathname,
      tlsName: cluster['tls-server-name'],
      insecure: cluster['insecure-skip-tls-verify'] === true,
    };
  } catch {}
}
