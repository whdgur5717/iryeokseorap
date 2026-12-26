import { Button, Icon, IconChevronRightLine, VStack } from '@jongh/ui'
import {
  FileText,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Plus,
} from 'lucide-react'
import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute, Link, Outlet, useNavigate, useParams } from '@tanstack/react-router'
import { overlay } from 'overlay-kit'
import { useState } from 'react'
import type { Resume } from '../../../../domain/resume/model'
import IconButton from '../../components/IconButton'
import AppShell from '../../components/AppShell/AppShell'
import AppShellPanel from '../../components/AppShell/AppShellPanel'
import useAppShellPanel from '../../components/AppShell/useAppShellPanel'
import { trpc } from '../../trpc'
import useActiveWorkspace from '../../workspace/useActiveWorkspace'
import MetadataDialog from '../../resume/MetadataDialog'
import PostingPanel from '../../resume/PostingPanel'
import SectionPanel from '../../resume/sectionPanel'
import styles from '../../resume/Editor.module.css'

export const Route = createFileRoute('/resumes')({
  component: Layout,
  errorComponent: ({ error }) => (
    <main role="alert">
      {error instanceof Error ? error.message : '작업 공간을 열 수 없습니다.'}{' '}
      <Link to="/">작업 공간으로 돌아가기</Link>
    </main>
  ),
})

export default function Layout() {
  const { sessionId, name } = useActiveWorkspace()
  const { resumeId, mode } = useParams({ strict: false })
  const panel = useAppShellPanel('start')
  const aside = useAppShellPanel('end')
  const [sectionPanel, setSectionPanel] = useState<HTMLDivElement | null>(null)
  const navigate = useNavigate()
  const { data } = useSuspenseQuery(trpc.resume.list.queryOptions({ sessionId }))
  function open(resume: Resume) {
    return navigate({
      to: '/resumes/$resumeId/versions/$versionId/$mode',
      params: {
        resumeId: resume.id,
        versionId: resume.initialVersionId,
        mode: 'edit',
      },
    })
  }
  return (
    <AppShell
      header={
        <header className={styles.header}>
          <IconButton
            icon={panel.open ? PanelLeftClose : PanelLeftOpen}
            size={20}
            aria-label="이력서 목록"
            aria-expanded={panel.open}
            onClick={() => panel.setOpen(!panel.open)}
          />
          <Link to="/">작업 공간</Link>
          <Icon svg={IconChevronRightLine} size={12} color="fg.neutral.subtle" />
          <Link to="/resumes">{name}</Link>
          {resumeId && (
            <>
              <Icon svg={IconChevronRightLine} size={12} color="fg.neutral.subtle" />
              <strong>{data.find((item) => item.id === resumeId)?.metadata.name}</strong>
              {mode === 'edit' && (
                <IconButton
                  icon={aside.open ? PanelRightClose : PanelRightOpen}
                  size={20}
                  aria-label="이력서 정보"
                  aria-expanded={aside.open}
                  onClick={() => aside.setOpen(!aside.open)}
                />
              )}
            </>
          )}
        </header>
      }
      sidebar={
        <AppShellPanel
          panel={panel}
          label="이력서 목록"
          resizable={{ defaultSize: 210, minSize: 170, maxSize: 350 }}
        >
          <VStack gap="3" p="3" className={styles.sidebar}>
            <Button
              id="new-resume"
              variant={resumeId ? 'outline' : 'primary'}
              size="sm"
              onClick={() =>
                overlay.open((props) => (
                  <MetadataDialog {...props} sessionId={sessionId} onCreated={open} />
                ))
              }
            >
              <Icon svg={Plus} size={16} />
              이력서 추가
            </Button>
            <VStack gap="1">
              <strong>이력서</strong>
              {data.map((item) =>
                item.defaultVersionId === null ? (
                  <div key={item.id} aria-disabled="true" className={styles.unavailable}>
                    <Icon svg={FileText} size={16} />
                    <span>
                      {item.metadata.name}
                      <small>열 수 있는 버전 없음</small>
                    </span>
                  </div>
                ) : (
                  <Link
                    key={item.id}
                    data-selected={resumeId === item.id}
                    to="/resumes/$resumeId/versions/$versionId/$mode"
                    params={{
                      resumeId: item.id,
                      versionId: item.defaultVersionId,
                      mode: 'edit',
                    }}
                  >
                    <Icon svg={FileText} size={16} />
                    {item.metadata.name}
                  </Link>
                ),
              )}
            </VStack>
          </VStack>
        </AppShellPanel>
      }
      aside={
        resumeId &&
        mode === 'edit' && (
          <AppShellPanel
            panel={aside}
            label="이력서 정보"
            resizable={{ defaultSize: 250, minSize: 180, maxSize: 420 }}
          >
            <div ref={setSectionPanel} />
            <PostingPanel key={resumeId} sessionId={sessionId} resumeId={resumeId} />
          </AppShellPanel>
        )
      }
    >
      <SectionPanel value={sectionPanel}>
        <Outlet />
      </SectionPanel>
    </AppShell>
  )
}
