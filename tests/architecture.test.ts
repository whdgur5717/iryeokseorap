import { readdirSync, readFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import ts from 'typescript'
import { expect, it } from 'vitest'

const src = resolve('src')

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
  application: ['domain', 'application'],
  infrastructure: ['domain', 'application', 'infrastructure'],
  bootstrap: ['application', 'infrastructure', 'bootstrap'],
  'desktop/main': ['domain', 'application', 'desktop/main'],
  'desktop/renderer': ['domain', 'desktop/renderer'],
  'desktop/preload': ['desktop/preload'],
}

it('안쪽 레이어와 렌더러가 바깥 구현에 의존하지 않는다', () => {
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
        if (from === 'desktop/main' && destination === resolve(src, 'bootstrap')) continue
        if (
          from === 'desktop/renderer' &&
          statement.importClause?.isTypeOnly &&
          destination === resolve(src, 'desktop/main/trpc/router')
        )
          continue
        if (from === 'infrastructure' && destination.startsWith(resolve('native'))) continue
        if (allowed[from] && !allowed[from].includes(layer(destination)))
          violations.push(`${file} → ${specifier}`)
      } else if (
        (from === 'domain' && specifier !== 'zod') ||
        (from === 'application' && !['diff', '@nestjs/common'].includes(specifier)) ||
        (from === 'bootstrap' &&
          !['@nestjs/common', '@nestjs/core', 'reflect-metadata'].includes(specifier)) ||
        (from === 'desktop/main' &&
          (specifier.startsWith('@nestjs/') || specifier === 'reflect-metadata')) ||
        (from === 'desktop/renderer' && (specifier === 'electron' || specifier.startsWith('node:')))
      ) {
        violations.push(`${file} → ${specifier}`)
      }
    }
  }
  expect(violations).toEqual([])
})
