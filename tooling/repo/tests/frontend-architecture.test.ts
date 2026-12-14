import { describe, expect, test } from 'bun:test'
import { checkFrontendImports, checkWorkspaceReferences } from '../lib/frontend-architecture'

const view = 'apps/webapp/src/routes/(app)/school/students/components/StudentView.svelte'
const script = (source: string) => `<script lang="ts">${source}</script>`
describe('frontend ownership guardrails', () => {
  test('injects the administration context at the component boundary', () => {
    const store = 'apps/webadmin/src/routes/users/state.svelte.ts'
    const lookup = 'import { administration } from \'$lib/composition/context\''
    expect(checkFrontendImports(store, lookup)).toHaveLength(1)
    expect(checkFrontendImports(store, 'import type { Administration } from \'$lib/composition/context\'')).toEqual([])
    expect(checkFrontendImports(view, script(lookup))).toEqual([])
  })
  test('allows type-only API imports and pure payload helpers', () => {
    expect(checkFrontendImports(view, script(`
      import { ApiError } from '@maya-invest/edaya-api-client';
      import type { saveMutation } from '$lib/api/mutations/subject.mutations';
      import { type SchoolClient } from '$lib/api/school-client';
      import { createTeacherAssignmentPayload } from '../../teachers/lib/teacher-detail-mutations';
    `))).toEqual([])
  })
  test.each([
    'import { authClient } from \'$lib/auth/client\';',
    'import { authRequest } from \'$lib/auth/client\';',
    'import client, { ApiError } from \'@maya-invest/edaya-api-client\';',
    'import { createSchoolClient } from \'@maya-invest/edaya-api-client\';',
    'import { runStudentRouteMutation } from \'../lib/student-route-mutation\';',
    'import {} from \'$lib/api/school-client\';',
    'import { queryClient } from \'$lib/queries/client\';',
    'const client = await import(`$lib/api/school-client`);',
    'import { updateSubjectMutation } from \'$lib/api/mutations/subject.mutations\';',
    'import { type SchoolClient, getBrowserSchoolClient } from \'$lib/api/school-client\';',
    'export * from \'$lib/api/account-client\';',
    'const client = await import(\'$lib/api/school-client\');',
    'import { saveTeacherAssignmentOnPage } from \'../../teachers/lib/teacher-detail-mutations\';',
    'import * as mutations from \'../../teachers/lib/teacher-detail-mutations\';',
  ])('rejects runtime presentation I/O: %s', (source) => {
    expect(checkFrontendImports(view, script(source))).toHaveLength(1)
  })
  test('route state receives browser effects through injected capabilities', () => {
    for (const store of ['apps/webapp/src/lib/session.svelte.ts', 'apps/webapp/src/routes/invite/state.svelte.ts', 'apps/webadmin/src/routes/settings/state.svelte.ts']) {
      for (const source of [
        'window.confirm(message)',
        'document.hidden',
        'navigator.clipboard.writeText(value)',
        'globalThis.history.replaceState({}, "", url)',
        'globalThis["localStorage"]',
        'crypto.randomUUID()',
        'setTimeout(save, 10)',
        'Date.now()',
      ]) expect(checkFrontendImports(store, source)).toHaveLength(1)
      expect(checkFrontendImports(store, 'const document = terms.document; port.show(document.version); this.history.clear()')).toEqual([])
    }
  })
  test('route helpers take the current client from composition and services take the time from a port', () => {
    const route = 'apps/webapp/src/routes/school/'
    const client = 'import { getBrowserSchoolClient } from \'$lib/api/school-client\''
    expect(checkFrontendImports(`${route}lib/load.ts`, client)).toHaveLength(1)
    expect(checkFrontendImports(`${route}lib/load.ts`, client.replace('import', 'import type'))).toEqual([])
    expect(checkFrontendImports(`${route}composition/load.ts`, client)).toEqual([])
    expect(checkFrontendImports(`${route}composition.ts`, client)).toEqual([])
    expect(checkFrontendImports(`${route}login-composition.ts`, client)).toEqual([])
    expect(checkFrontendImports(`${route}application/id.ts`, 'const id = Date.now()')).toHaveLength(1)
  })
  test('reactive route state cannot reach through the router or composition root', () => {
    const state = 'apps/webapp/src/routes/invite/state.svelte.ts'
    for (const name of ['$app/state', '$app/navigation', '$lib/navigation/app-navigation', '$lib/composition/workspace', './composition']) {
      expect(checkFrontendImports(state, `import { current } from '${name}'`)).toHaveLength(1)
      expect(checkFrontendImports(state, `import type { Current } from '${name}'`)).toEqual([])
    }
  })
  test('owner state cannot import a concrete client', () => {
    expect(checkFrontendImports(view.replace('StudentView.svelte', 'student-state.svelte.ts'), 'import { getBrowserSchoolClient } from \'$lib/api/school-client\';')).toHaveLength(1)
  })
  test('rejects retired aliases, relative paths, re-exports and dynamic imports', () => {
    for (const source of [
      'import value from \'$lib\';',
      'import StaffPicker from \'$lib/components/school/shared/pickers/StaffPicker.svelte\';',
      'export { default } from \'$lib/components/school/dashboard/DirectorDashboardView.svelte\';',
      'await import(\'$lib/components/account/AccountLinkingSection.svelte\');',
    ]) expect(checkFrontendImports(view, script(source))).toHaveLength(1)
    expect(checkFrontendImports('apps/webapp/src/lib/components/layout/View.svelte', script('import AppRail from \'./AppRail.svelte\';'))).toHaveLength(1)
  })
  test('comments and type expressions do not create runtime imports', () => {
    expect(checkFrontendImports(view, script('// import client from \'$lib/api/school-client\';\ntype Client = import(\'$lib/api/school-client\').SchoolClient;'))).toEqual([])
  })
  test('preserves genuinely shared scheduling modules', () => {
    expect(checkFrontendImports(view, script('import { mondayOfWeekUtc } from \'$lib/scheduling/planning-calendar\';'))).toEqual([])
  })
  test('checks application filters and workflow package inputs', () => {
    const names = new Set(['@edaya/webapp', '@edaya/webadmin'])
    expect(checkWorkspaceReferences('package.json', 'bun --filter @edaya/webapp build && turbo --filter=@edaya/webadmin quality', names)).toEqual([])
    expect(checkWorkspaceReferences('package.json', 'bun --filter @edaya/website build', names)).toHaveLength(1)
    expect(checkWorkspaceReferences('deploy.yml', 'package: "@edaya/website"', names)).toHaveLength(1)
  })
})

test.each([
  ['apps/webapp/src/lib/application/payment.ts', 'import { page } from \'$app/state\''],
  ['apps/webadmin/src/lib/application/operators.ts', 'import { api } from \'../adapters/platform\''],
  ['apps/webapp/src/lib/application/payment.ts', 'globalThis.fetch("/api")'],
  ['apps/webapp/src/lib/application/payment.ts', 'window.localStorage.clear()'],
  ['apps/webapp/src/lib/state/student.ts', 'await import(\'@edaya/web-api\')'],
  ['apps/webadmin/src/lib/a.ts', 'export * from \'../../../webapp/src/lib/state\''],
  ['packages/web-auth/src/index.ts', 'import type { Fake } from \'@edaya/web-testing\''],
  ['apps/webapp/src/lib/foo.ts', 'import { createSchoolClient } from \'@maya-invest/edaya-api-client\''],
])('rejects forbidden dependencies in %s', (file, source) => {
  expect(checkFrontendImports(file, source).length).toBeGreaterThan(0)
})

test('ports can reuse schema types and explicit adapters may assemble the generated client', () => {
  expect(checkFrontendImports('apps/webadmin/src/lib/application/ports.ts', 'import type { components } from \'@maya-invest/edaya-api-client/schema\'')).toEqual([])
  expect(checkFrontendImports('apps/webapp/src/lib/adapters/students.ts', 'import { createSchoolClient } from \'@edaya/web-api\'')).toEqual([])
})

test('limits global replacements to SvelteKit virtual modules in the framework preload', () => {
  const preload = 'apps/webapp/tests/support/sveltekit-mocks.ts'
  const framework = 'mock.module("$app/navigation", () => ({}))'
  expect(checkFrontendImports(preload, framework)).toEqual([])
  expect(checkFrontendImports('apps/webadmin/tests/support/sveltekit-mocks.ts', framework)).toHaveLength(1)
  expect(checkFrontendImports('apps/webapp/tests/unit/import.test.ts', framework)).toHaveLength(1)
  expect(checkFrontendImports(preload, 'mock.module("$lib/api/school-client", () => ({}))')).toHaveLength(1)
  expect(checkFrontendImports(preload, 'mock.module(path, factory)')).toHaveLength(1)
})
