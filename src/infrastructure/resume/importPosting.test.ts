import { expect, it } from 'vitest'
import { importPosting, parsePosting } from './importPosting'
it('공고 JSON-LD를 읽고 HTML 태그와 스크립트를 제거한다', () => {
  expect(
    parsePosting(
      `<title>사이트</title><script type="application/ld+json">invalid</script><script type="application/ld+json">{"@graph":[{"@type":"JobPosting","title":"FE","description":"<p>React</p><p>TS</p>","hiringOrganization":{"name":"예시전자"}}]}</script>`,
    ),
  ).toEqual({ title: 'FE', company: '예시전자', description: 'React\nTS' })
})
it('일부 필드가 없는 페이지는 추출 가능한 내용만 채운다', () => {
  expect(parsePosting('<meta property="og:title" content="채용">')).toEqual({
    title: '채용',
    company: '',
    description: '',
  })
})
it('로컬 주소와 파일을 공고로 읽지 않는다', async () => {
  for (const url of [
    'http://127.0.0.1',
    'http://[::1]',
    'file:///tmp/test',
    'http://169.254.169.254',
  ])
    await expect(importPosting(url)).rejects.toMatchObject({ code: 'PostingUnavailable' })
})
