import { StreamLanguage } from '@codemirror/language';
import { dockerFile } from '@codemirror/legacy-modes/mode/dockerfile';
import { go } from '@codemirror/legacy-modes/mode/go';
import {
  javascript,
  json,
  typescript,
} from '@codemirror/legacy-modes/mode/javascript';
import { nginx } from '@codemirror/legacy-modes/mode/nginx';
import { properties } from '@codemirror/legacy-modes/mode/properties';
import { python } from '@codemirror/legacy-modes/mode/python';
import { shell } from '@codemirror/legacy-modes/mode/shell';
import { standardSQL } from '@codemirror/legacy-modes/mode/sql';
import { toml } from '@codemirror/legacy-modes/mode/toml';
import { html, xml } from '@codemirror/legacy-modes/mode/xml';
import { yaml } from '@codemirror/legacy-modes/mode/yaml';

export function languageFor(name: string) {
  const modes = [
    [/^Dockerfile(?:\..*)?$/i, 'Dockerfile', dockerFile],
    [/^nginx\.conf$/i, 'Nginx', nginx],
    [/\.(?:sh|bash|bashrc|zsh|zshrc|profile)$/i, 'Shell', shell],
    [/\.json$/i, 'JSON', json],
    [/\.ya?ml$/i, 'YAML', yaml],
    [/\.toml$/i, 'TOML', toml],
    [
      /\.(?:ini|conf|properties|service|cfg|env(?:\..*)?)$/i,
      '配置',
      properties,
    ],
    [/\.py$/i, 'Python', python],
    [/\.go$/i, 'Go', go],
    [/\.[cm]?js$/i, 'JavaScript', javascript],
    [/\.ts$/i, 'TypeScript', typescript],
    [/\.sql$/i, 'SQL', standardSQL],
    [/\.(?:xml|svg)$/i, 'XML', xml],
    [/\.html?$/i, 'HTML', html],
  ] as const;
  const mode = modes.find(([pattern]) => pattern.test(name));
  return mode
    ? { label: mode[1], extension: StreamLanguage.define(mode[2]) }
    : { label: '纯文本', extension: [] };
}
