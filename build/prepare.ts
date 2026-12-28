import manifest from '../package.json' with { type: 'json' }
import { platforms } from './installers.ts'

export default function prepare() {
  return {
    matrix: platforms.map(({ name, arch, files }) => ({
      runner: `${name.toLowerCase()}-latest`,
      arch,
      paths: files.map((file) => `${manifest.build.directories.output}/${file}`).join('\n'),
    })),
    tag: `v${manifest.version}`,
    files: platforms.flatMap(({ files }) => files).join('\n'),
  }
}
