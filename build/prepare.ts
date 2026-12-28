import { readFileSync } from 'node:fs'
import manifest from '../package.json' with { type: 'json' }
import { platforms } from './installers.ts'

const matrix = platforms.map(({ name, arch, files }) => ({
  runner: `${name.toLowerCase()}-latest`,
  arch,
  paths: files.map((file) => `${manifest.build.directories.output}/${file}`).join('\n'),
}))

const notes = readFileSync('CHANGELOG.md', 'utf8')
  .split(/^## .+$/m, 2)[1]
  .trim()
const release = {
  tag: `v${manifest.version}`,
  title: `${manifest.build.productName} v${manifest.version}`,
  files: platforms.flatMap(({ files }) => files).join('\n'),
  notes: `${notes}\n\n[설치 안내](https://iryeokseorap.vercel.app/#install) · 공인 코드 서명과 Apple 공증이 없어 실행이 제한될 수 있습니다.`,
}

console.log(`matrix=${JSON.stringify(matrix)}`)
console.log(`release=${JSON.stringify(release)}`)
