import { link, readFile, rename, rm, writeFile } from 'node:fs/promises'
import type { z } from 'zod'
import { ApplicationError } from '../../application/errors'

export async function readJson<T>(path: string, schema: z.ZodType<T>): Promise<T | null> {
  try {
    return schema.parse(JSON.parse(await readFile(path, 'utf8')))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw new ApplicationError('InvalidMetadata', `설정 파일을 읽을 수 없습니다. ${path}`)
  }
}

export async function writeJson(path: string, value: unknown, mode: 'create' | 'replace') {
  const temp = path + '.' + crypto.randomUUID() + '.tmp'
  try {
    await writeFile(temp, JSON.stringify(value, null, 2) + '\n', { flag: 'wx', flush: true })
    if (mode === 'replace') await rename(temp, path)
    else await link(temp, path)
  } finally {
    await rm(temp, { force: true })
  }
}

export function encode(value: object) {
  return new TextEncoder().encode(JSON.stringify({ schemaVersion: 1, ...value }, null, 2) + '\n')
}

export function decode<T>(bytes: Uint8Array, schema: z.ZodType<T>) {
  try {
    return schema.parse(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)))
  } catch {
    throw new ApplicationError('InvalidResume', '이력서 파일 형식을 확인해 주세요.')
  }
}
