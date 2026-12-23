import { useState } from 'react'
import { Button, HStack, Icon, IconChevronLeftLine } from '@jongh/ui'
import type { Resume } from './data'
import RichText from '../components/RichText'
import styles from './PrintPreview.module.css'

export default function PrintPreview({ resume, onClose }: { resume: Resume; onClose: () => void }) {
  const [template, setTemplate] = useState('기본')
  return (
    <div className={styles.page}>
      <HStack className={styles.toolbar} align="center" px="4" gap="3" wrap>
        <Button size="sm" variant="secondary" onClick={onClose}>
          <Icon svg={IconChevronLeftLine} size={16} />
          편집으로
        </Button>
        <strong>템플릿</strong>
        {['기본', '클래식', '사이드바'].map((name) => (
          <Button
            key={name}
            size="sm"
            variant={template === name ? 'primary' : 'secondary'}
            aria-pressed={template === name}
            onClick={() => setTemplate(name)}
          >
            {name}
          </Button>
        ))}
        <Button size="sm" variant="primary" onClick={() => window.print()}>
          인쇄 / PDF 저장
        </Button>
      </HStack>
      <main className={styles.paper} data-template={template}>
        <header>
          <h1>{resume.name}</h1>
          <p>{resume.title}</p>
          <div className={styles.contact}>
            {[resume.email, resume.phone, resume.link].map(
              (value, i) => value && <span key={i}>{value}</span>,
            )}
          </div>
        </header>
        <div>
          <h2>소개</h2>
          <RichText value={resume.intro} label="소개" />
          {resume.jobs.length > 0 && <h2>경력</h2>}
          {resume.jobs.map((job, i) => (
            <section key={i}>
              <strong>{job.company}</strong>
              <p>{[job.role, job.period].filter(Boolean).join(' · ')}</p>
              <RichText value={job.details} label="경력 상세" />
            </section>
          ))}
          {resume.skills && (
            <>
              <h2>기술</h2>
              {resume.skills}
            </>
          )}
        </div>
      </main>
    </div>
  )
}
