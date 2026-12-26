import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { isBuiltin } from 'node:module'
import { dirname, relative, resolve, sep } from 'node:path'
import ts from 'typescript'
import { expect, it } from 'vitest'

const src = resolve('src')
const components = resolve(src, 'desktop/renderer/components') + sep

function files(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = resolve(directory, entry.name)
    return entry.isDirectory()
      ? files(path)
      : /\.tsx?$/.test(entry.name) && !entry.name.endsWith('.test.ts')
        ? [path]
        : []
  })
}

function layer(path: string): string {
  const parts = relative(src, path).replaceAll('\\', '/').split('/')
  return parts[0] === 'desktop' ? parts.slice(0, 2).join('/') : parts[0]
}

const allowed: Record<string, string[]> = {
  domain: ['domain'],
  'desktop/main': ['domain', 'desktop/main'],
  'desktop/renderer': ['domain', 'desktop/renderer'],
  'desktop/preload': ['desktop/preload'],
}

it('네이티브 모듈은 메인 진입점에서만 로드하고 렌더러는 라우터 타입만 참조한다', () => {
  const violations: string[] = []
  for (const file of files(src)) {
    const from = layer(file)
    const ast = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
    for (const statement of ast.statements) {
      if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier))
        continue
      const specifier = statement.moduleSpecifier.text
      if (specifier.startsWith('.')) {
        const destination = resolve(dirname(file), specifier)
        if (file.startsWith(components) && !destination.startsWith(components)) {
          violations.push(`${file} → ${specifier}`)
          continue
        }
        if (
          from === 'desktop/main' &&
          destination === resolve('native/workspace.node') &&
          (file === resolve(src, 'desktop/main/index.ts') || statement.importClause?.isTypeOnly)
        )
          continue
        if (
          from === 'desktop/renderer' &&
          statement.importClause?.isTypeOnly &&
          destination === resolve(src, 'desktop/main/trpc/router')
        )
          continue
        if (!allowed[from]?.includes(layer(destination))) violations.push(`${file} → ${specifier}`)
      } else if (
        (from === 'domain' && specifier !== 'zod') ||
        (from === 'desktop/renderer' &&
          (specifier === 'electron' || specifier.startsWith('electron/') || isBuiltin(specifier)))
      ) {
        violations.push(`${file} → ${specifier}`)
      }
    }
  }
  expect(violations).toEqual([])
})

it('Rust의 도메인과 애플리케이션은 SQLite 구현 및 Node 바인딩에 의존하지 않는다', () => {
  const {
    packages,
  }: {
    packages: { name: string; dependencies: { name: string; path?: string }[] }[]
  } = JSON.parse(
    execFileSync('cargo', ['metadata', '--no-deps', '--locked', '--format-version', '1'], {
      encoding: 'utf8',
    }),
  )
  expect(
    Object.fromEntries(
      packages.map(({ name, dependencies }) => [
        name,
        dependencies
          .filter((dep) => dep.path)
          .map((dep) => dep.name)
          .sort(),
      ]),
    ),
  ).toEqual({
    domain: [],
    application: ['domain'],
    infrastructure: ['application', 'domain'],
    node_binding: ['application', 'infrastructure'],
  })
})
