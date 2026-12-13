import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';

/** Changes whenever any engine file changes, so stored hit rates can be matched to the rules that produced them. */
export function rulesFingerprint(): string {
  const files = readdirSync(import.meta.dirname, { recursive: true, encoding: 'utf8' })
    .map((file) => file.replaceAll('\\', '/'))
    .filter((file) => file.endsWith('.ts'))
    .sort();
  const hash = createHash('sha256');
  for (const file of files) {
    const source = readFileSync(`${import.meta.dirname}/${file}`, 'utf8');
    hash.update(source.replaceAll('\r\n', '\n'));
  }
  return hash.digest('hex').slice(0, 16);
}
