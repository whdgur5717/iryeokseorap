import manifest from '../package.json' with { type: 'json' }
import { platforms } from './installers.ts'

if (
  process.env.GITHUB_EVENT_NAME === 'push' &&
  process.env.GITHUB_REF_NAME !== `v${manifest.version}`
) {
  throw new Error(`태그 ${process.env.GITHUB_REF_NAME}와 앱 버전 v${manifest.version}이 다릅니다.`)
}

const matrix = platforms.map(({ name, arch, files }) => ({
  runner: `${name.toLowerCase()}-latest`,
  arch,
  paths: files.map((file) => `${manifest.build.directories.output}/${file}`).join('\n'),
}))

console.log(`matrix=${JSON.stringify(matrix)}`)
console.log(`product=${manifest.build.productName}`)
console.log(`files<<EOF\n${platforms.flatMap(({ files }) => files).join('\n')}\nEOF`)
