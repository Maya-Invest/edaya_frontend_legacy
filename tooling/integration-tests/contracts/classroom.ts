import { createScenario } from '@edaya/mock-api'

export const classGroupId = '00000000-0000-4000-8000-000000000020'
export const schoolId = '00000000-0000-4000-8000-000000000003'
export function classroom(academicYearId: string | null = '00000000-0000-4000-8000-000000000004') {
  const state = createScenario('staff')
  const { challenge } = state.handle('/auth/edaya/otp/start', { value: 'invited-school-owner@edaya.test' }, new Headers()).body as { challenge: string }
  const login = state.handle('/auth/edaya/otp/verify', { challenge, code: '314159' }, new Headers())
  const { accessToken } = state.handle('/auth/edaya/access-token', {}, new Headers({ cookie: login.cookie! })).body as { accessToken: string }
  const headers = new Headers({ 'authorization': `Bearer ${accessToken}`, 'x-actor-kind': 'staff', 'x-school-id': schoolId })
  if (academicYearId !== null)
    headers.set('x-academic-year-id', academicYearId)
  return (path: string, input: object, method = 'POST', contentType?: string) => {
    const request = contentType ? new Headers({ 'content-type': contentType }) : headers
    return state.handle(path, { ...input }, request, method)
  }
}
