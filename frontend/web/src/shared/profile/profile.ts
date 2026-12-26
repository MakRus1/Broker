import { firstCluster } from './firstCluster';

const segmenter =
  typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : undefined;

function firstGrapheme(input: string): string {
  return segmenter?.segment(input).containing(0)?.segment ?? firstCluster(input);
}

export function profileName(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts
    .slice(1)
    .map((part) => `${firstGrapheme(part)}.`)
    .join(' ')}`;
}
