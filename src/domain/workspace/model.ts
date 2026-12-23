export interface Workspace {
  readonly id: string
  readonly name: string
  readonly directory: string
}

export class InvalidWorkspaceName extends Error {}

export function workspaceName(input: unknown): string {
  if (typeof input !== 'string' || !input.trim()) {
    throw new InvalidWorkspaceName('작업 공간 이름을 입력해 주세요.')
  }
  const name = input.trim()
  const invalidCharacters =
    /[<>:"/\\|?*]/.test(name) || [...name].some((character) => character.charCodeAt(0) < 32)
  if (
    name === '.' ||
    name === '..' ||
    invalidCharacters ||
    /[. ]$/.test(name) ||
    /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)
  ) {
    throw new InvalidWorkspaceName('폴더 이름으로 사용할 수 없는 문자가 포함돼 있습니다.')
  }
  return name
}
