import { describe, expect, it } from 'vitest'
import { InvalidWorkspaceName, workspaceName } from './model'

describe('작업 공간 이름', () => {
  it('한글과 공백을 보존하고 앞뒤 공백을 정리한다', () => {
    expect(workspaceName('  내 이력서  ')).toBe('내 이력서')
  })

  it.each([
    '',
    ' ',
    '.',
    '..',
    '../outside',
    'a/b',
    'a\\b',
    'a:b',
    'a\0b',
    'CON',
    'nul.txt',
    'name.',
  ])('%j는 폴더 이름으로 허용하지 않는다', (name) => {
    expect(() => workspaceName(name)).toThrow(InvalidWorkspaceName)
  })

  it('타입을 우회한 입력도 거절한다', () => {
    expect(() => workspaceName({ name: 'bad' })).toThrow(InvalidWorkspaceName)
  })
})
