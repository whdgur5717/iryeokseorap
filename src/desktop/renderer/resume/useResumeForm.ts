import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { resumeSchema } from './schema'

export default function useResumeForm(defaultValues: resumeSchema) {
  return useForm<resumeSchema>({
    resolver: zodResolver(resumeSchema),
    defaultValues,
    mode: 'onTouched',
    shouldUnregister: false,
  })
}
