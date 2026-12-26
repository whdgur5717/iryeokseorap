import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { build, Platform } from 'electron-builder'

const { build: config } = JSON.parse(await readFile(new URL('../package.json', import.meta.url)))
const output = await mkdtemp(join(tmpdir(), 'resume-package-'))
try {
  // 제품 패키지에는 테스트 진입점과 테스트용 폴더 선택기를 넣지 않는다.
  let executable
  await build({
    targets: Platform.current().createTarget('dir'),
    publish: 'never',
    config: {
      ...config,
      directories: { output },
      files: [...config.files, 'tests/electronSmoke.mjs'],
      extraMetadata: { main: 'tests/electronSmoke.mjs' },
      afterPack: ({ appOutDir }) => {
        executable =
          process.platform === 'darwin'
            ? join(appOutDir, config.productName + '.app', 'Contents', 'MacOS', config.productName)
            : join(appOutDir, config.productName + '.exe')
      },
    },
  })
  const { stdout } = await promisify(execFile)(
    executable,
    ['--user-data-dir=' + join(output, 'profile')],
    { timeout: 210000 },
  )
  if (!stdout.includes('"packaged":true')) throw new Error(stdout)
  console.log(stdout)
} finally {
  await rm(output, { recursive: true, force: true })
}
