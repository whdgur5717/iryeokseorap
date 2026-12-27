import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { build, Platform } from 'electron-builder'

const output = await mkdtemp(join(tmpdir(), 'resume-package-'))
try {
  // 제품 패키지에는 테스트 진입점과 테스트용 폴더 선택기를 넣지 않는다.
  let executable
  await build({
    targets: Platform.current().createTarget('dir'),
    publish: 'never',
    config: {
      directories: { output },
      files: ['tests/electronSmoke.mjs'],
      extraMetadata: { main: 'tests/electronSmoke.mjs' },
      afterPack: ({ appOutDir, packager }) => {
        const { productFilename } = packager.appInfo
        executable =
          process.platform === 'darwin'
            ? join(appOutDir, productFilename + '.app', 'Contents', 'MacOS', productFilename)
            : join(appOutDir, productFilename + '.exe')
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
} catch (error) {
  if (error.stdout) console.error(error.stdout)
  throw error
} finally {
  await rm(output, { recursive: true, force: true, maxRetries: 5 })
}
