import type { JSONContent } from '@tiptap/react'

const resume = {
  name: '김지훈',
  title: 'Frontend Developer',
  email: 'jihoon@example.com',
  phone: '010-0000-1234',
  link: 'github.com/jihoon',
  intro:
    '사용자가 어디서 망설이는지 데이터로 확인하고, 작은 실험으로 개선하는 5년 차 프론트엔드 개발자입니다.',
  jobs: [
    {
      company: '모노페이',
      role: '결제 경험팀 · Frontend Developer',
      period: '2023. 03 – 현재',
      details:
        '공통 결제 컴포넌트 18개를 설계하고 4개 서비스에 적용했습니다.\n결제 SDK의 초기 로딩 시간을 2.4초에서 1.1초로 줄였습니다.',
    },
    {
      company: '스튜디오 오브',
      role: '커머스팀 · Frontend Developer',
      period: '2021. 07 – 2023. 02',
      details:
        '상품 상세 페이지에 서버 렌더링을 도입해 검색 유입을 32% 늘렸습니다.\n주문 내역과 환불 화면을 React와 TypeScript로 전환했습니다.',
    },
  ],
  skills: 'TypeScript, React, Next.js, TanStack Query, Playwright',
}

export type Resume = Omit<typeof resume, 'intro' | 'jobs'> & {
  intro: string | JSONContent
  jobs: (Omit<(typeof resume.jobs)[number], 'details'> & { details: string | JSONContent })[]
}

export function version(label: string, draft: Resume) {
  return { label, draft, saved: draft, history: [] as { time: string; content: Resume }[] }
}

export function posting(company: string, role: string, description: string, base: Resume = resume) {
  return { company, role, description, note: '', versions: [version('기본 이력서', base)] }
}

const sample = [
  posting(
    '토스',
    'Frontend Developer',
    '결제 서비스 · 정규직 · 서울 강남구\n\n합류하면 함께할 업무\n온·오프라인 결제 과정에서 사용자가 겪는 불편을 발견하고 개선해요.\n여러 서비스에서 사용할 수 있는 공통 결제 컴포넌트와 SDK를 개발해요.\n\n이런 분과 함께하고 싶어요\nReact와 TypeScript로 웹 서비스를 개발하고 운영한 경험이 있는 분을 찾아요.\n데이터를 바탕으로 문제를 정의하고 사용자 경험을 개선한 분이면 좋아요.\n\n이력서에 담아 주세요\n어떤 문제를 발견했고 왜 그 방법을 선택했는지, 개선 전후의 변화를 수치와 함께 알려 주세요.',
  ),
  posting(
    '당근',
    '프론트엔드 개발자',
    '지역 생활 · 정규직 · 서울 서초구\n\n합류하면 함께할 업무\n이웃 간의 거래와 소통을 돕는 웹 서비스를 만듭니다.\n모바일 웹뷰의 초기 로딩 속도와 접근성을 개선합니다.\n\n자격 요건\nReact와 TypeScript 기반으로 사용자 경험을 개선한 사례를 들려주세요.',
  ),
  posting(
    '네이버',
    'Web Frontend Engineer',
    '검색 서비스 · 정규직 · 성남시 분당구\n\n주요 업무\n검색 결과의 렌더링 성능과 웹 접근성을 개선합니다.\n\n우대 사항\n대규모 트래픽 환경에서 서버 렌더링을 운영한 경험이 있는 분',
  ),
  posting(
    '무신사',
    'Frontend Engineer',
    '커머스 · 정규직 · 서울 성동구\n\n주요 업무\n주문부터 환불까지 구매 흐름을 설계하고 개선합니다.\n\n자격 요건\n커머스 도메인에서 디자인 시스템을 구축하고 운영한 경험이 있는 분',
  ),
]
sample[0].versions.push(
  version('결제 경험 강조', {
    ...resume,
    intro:
      '결제와 주문을 더 쉽고 빠르게 만드는 5년 차 프론트엔드 개발자입니다.\n사용자가 어디서 망설이는지 데이터로 확인하고, 작은 실험으로 개선합니다.',
    jobs: [
      {
        ...resume.jobs[0],
        details:
          '결제 단계를 5단계에서 3단계로 줄여 결제 완료율을 12%p 높였습니다.\n' +
          resume.jobs[0].details,
      },
      resume.jobs[1],
    ],
  }),
)

export const initial = { posts: sample, selected: 0, index: 1 }
