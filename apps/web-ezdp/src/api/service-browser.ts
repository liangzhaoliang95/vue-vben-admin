import { pluginSession } from './plugin-session';

export const browser = pluginSession('/vncPreview', 'browser');

export function browserSocket(path: string) {
  const url = new URL(path, window.location.origin);
  url.protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return new URL('websockify', url).href;
}
