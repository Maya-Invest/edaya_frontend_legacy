import { createContract } from '@edaya/mock-api'
import { createSchoolClient } from '@edaya/web-api'
import { recordingTransport, testClock } from '@edaya/web-testing'
import { expect, test } from 'bun:test'
import { classroom } from './classroom'

const contract = createContract()
const id = 'term-review'
const target = { campaignId: id, targetId: 'review-maths' }

test('campaign review uses the generated query and command bodies and only publishes moderated text', async () => {
  const clock = testClock()
  const handle = classroom()
  const requests: { path: string, body: object, method: string }[] = []
  function post(path: string, body: object) {
    const check = contract('POST', new URL(path, 'http://127.0.0.1:9999'), body)
    const result = handle(path, body)
    expect(result.status).toBe(200)
    check(result.status, result.body)
    requests.push({ path, body, method: 'POST' })
    return result.body
  }
  const close = { id, requestId: clock.id() }
  const save = { ...target, requestId: clock.id(), themeDraft: 'Practical examples' }
  const publish = { id, requestId: clock.id() }
  const archive = { id, requestId: clock.id() }
  const transport = recordingTransport([
    post('/core/queries/get-family-feedback-campaign', { id }),
    post('/core/commands/close-family-feedback-campaign', close),
    post('/core/queries/list-family-feedback-comments', target),
    post('/core/commands/save-family-feedback-theme-draft', save),
    post('/core/commands/publish-family-feedback-campaign', publish),
    post('/core/queries/get-family-feedback-aggregate-review', { campaignId: id }),
    post('/core/commands/archive-family-feedback-campaign', archive),
    post('/core/queries/get-family-feedback-campaign', { id }),
  ])
  const { commands, queries } = createSchoolClient(transport)
  const signal = new AbortController().signal
  expect(await queries.getFamilyFeedbackCampaign({ id }, { signal })).toMatchObject({ status: 'open' })
  expect(transport.requests[0]?.signal).toBe(signal)
  expect(await commands.closeFamilyFeedbackCampaign(close)).toMatchObject({ status: 'closed' })
  const comment = 'Worked examples helped us practise at home.'
  expect(await queries.listFamilyFeedbackComments(target)).toMatchObject({ comments: [{ comment }] })
  expect(await commands.saveFamilyFeedbackThemeDraft(save)).toMatchObject({ themeDraft: save.themeDraft })
  expect(await commands.publishFamilyFeedbackCampaign(publish)).toMatchObject({ status: 'published' })
  const results = await queries.getFamilyFeedbackAggregateReview({ campaignId: id })
  expect(results).toMatchObject({ targets: [{ themes: save.themeDraft }] })
  expect(JSON.stringify(results)).not.toContain(comment)
  expect(await commands.archiveFamilyFeedbackCampaign(archive)).toMatchObject({ status: 'archived' })
  expect(await queries.getFamilyFeedbackCampaign({ id })).toMatchObject({ status: 'archived', targets: [{ themeDraft: save.themeDraft }] })
  expect(transport.requests.map(({ path, body, method }) => ({ path, body, method }))).toEqual(requests)
})

test('an invalid lifecycle command and an unknown target are rejected without changing another scenario', () => {
  const clock = testClock()
  const first = classroom()
  const second = classroom()
  const close = { id, requestId: clock.id() }
  first('/core/commands/close-family-feedback-campaign', close)
  expect(() => first('/core/commands/close-family-feedback-campaign', close)).toThrow()
  expect(() => first('/core/queries/list-family-feedback-comments', { ...target, targetId: 'unknown' })).toThrow()
  expect(second('/core/queries/get-family-feedback-campaign', { id }).body).toMatchObject({ status: 'open' })
})
