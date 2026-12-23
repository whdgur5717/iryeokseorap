import { lookup } from 'node:dns/promises'
import { get as httpGet, type IncomingMessage } from 'node:http'
import { get as httpsGet } from 'node:https'
import ipaddr from 'ipaddr.js'
import { load } from 'cheerio/slim'
import { z } from 'zod'
import { ApplicationError } from '../../application/errors'

const job = z.object({
  '@type': z.union([
    z.literal('JobPosting'),
    z.array(z.string()).refine((types) => types.includes('JobPosting')),
  ]),
  title: z.string().catch(''),
  hiringOrganization: z.object({ name: z.string() }).nullish().catch(null),
  description: z.string().catch(''),
})

function jobs(value: unknown): unknown[] {
  if (Array.isArray(value)) return value.flatMap(jobs)
  if (value && typeof value === 'object' && '@graph' in value) return jobs(value['@graph'])
  return [value]
}

export function parsePosting(html: string) {
  const $ = load(html)
  const fields = { company: '', title: '', description: '' }
  for (const script of $('script[type="application/ld+json"]').toArray()) {
    try {
      const data = jobs(JSON.parse($(script).text()))
        .map((entry) => job.safeParse(entry))
        .find((item) => item.success)?.data
      if (!data) continue
      fields.company = data.hiringOrganization?.name.trim() ?? ''
      fields.title = data.title.trim()
      const description = load(data.description)
      description('script,style').remove()
      description('br,p,li,div').after('\n')
      fields.description = description.root().text().trim()
      break
    } catch {
      continue
    }
  }
  fields.title ||=
    $('meta[property="og:title"]').attr('content')?.trim() || $('title').first().text().trim()
  fields.description ||=
    $('meta[property="og:description"],meta[name="description"]').first().attr('content')?.trim() ??
    ''
  return fields
}

export async function importPosting(input: string) {
  try {
    let url = new URL(input)
    const signal = AbortSignal.timeout(8000)
    for (let redirects = 0; redirects <= 4; redirects++) {
      if (!['http:', 'https:'].includes(url.protocol) || url.port || url.username || url.password)
        break
      // 리디렉션마다 공개 주소인지 확인하고 검증한 주소로만 연결한다.
      const address = await lookup(url.hostname.replace(/^\[|\]$/g, ''))
      if (ipaddr.process(address.address).range() !== 'unicast') break
      const response = await new Promise<IncomingMessage>((resolve, reject) => {
        const get = url.protocol === 'https:' ? httpsGet : httpGet
        get(
          url,
          {
            agent: false,
            family: address.family,
            signal,
            headers: { accept: 'text/html', 'accept-encoding': 'identity' },
            lookup: (_host, _options, done) => done(null, address.address, address.family),
          },
          resolve,
        ).on('error', reject)
      })
      if (
        response.statusCode &&
        [301, 302, 303, 307, 308].includes(response.statusCode) &&
        response.headers.location
      ) {
        response.destroy()
        url = new URL(response.headers.location, url)
        continue
      }
      if (response.statusCode !== 200 || !response.headers['content-type']?.includes('text/html')) {
        response.destroy()
        break
      }
      const buffers: Buffer[] = []
      let size = 0
      for await (const chunk of response) {
        size += chunk.length
        if (size > 3 * 1024 * 1024) throw new Error('Page too large')
        buffers.push(chunk)
      }
      const fields = parsePosting(Buffer.concat(buffers).toString('utf8'))
      if (Object.values(fields).some(Boolean)) return fields
      break
    }
  } catch {
    // 외부 페이지의 응답이나 URL은 오류 메시지에 노출하지 않는다.
  }
  throw new ApplicationError(
    'PostingUnavailable',
    '공고를 불러오지 못했습니다. 입력한 내용은 유지됩니다. 직접 작성해 주세요.',
  )
}
