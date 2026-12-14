import path from 'node:path'
import ts from 'typescript'
import retiredModules from './retired-frontend-modules.json'

const withoutExtension = (name: string) => name.replace(/\.(?:svelte(?:\.ts)?|[cm]?[jt]sx?)$/, '')
const retired = new Set(retiredModules.map(withoutExtension))

export interface ArchitectureIssue { file: string, message: string }

function canonicalModule(file: string, specifier: string): string {
  if (specifier === '$lib' || specifier.startsWith('$lib/')) {
    const app = file.match(/^apps\/[^/]+/)?.[0]
    return `${app}/src/lib/${specifier === '$lib' ? 'index' : specifier.slice(5)}`
  }
  return specifier.startsWith('.') ? path.posix.normalize(path.posix.join(path.posix.dirname(file), specifier)) : specifier
}

/** Parse imports, exports and literal dynamic imports; comments and import types are harmless. */
export function checkFrontendImports(file: string, source: string): ArchitectureIssue[] {
  const blocks = file.endsWith('.svelte')
    ? [...source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(match => match[1]!)
    : [source]
  const issues: ArchitectureIssue[] = []
  const app = file.match(/^apps\/([^/]+)\/src\//)?.[1]
  const production = (!!app || /^packages\/(?!web-testing\/)[^/]+\/src\//.test(file)) && !/\.(?:test|spec)\.[jt]s$/.test(file)
  const service = production && /\/application\//.test(file) && !file.endsWith('.svelte.ts')
  const store = production && (file.endsWith('.svelte.ts') || /\/(?:stores|state)\//.test(file))
  const forbidden = new Set(['window', 'document', 'navigator', 'location', 'localStorage', 'sessionStorage', 'fetch', 'crypto', 'performance', 'history', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval'])
  for (const block of blocks) {
    const ast = ts.createSourceFile(file, block, ts.ScriptTarget.Latest, true)
    function check(specifier: string, runtime: boolean, names?: string[]) {
      const module = withoutExtension(canonicalModule(file, specifier))
      if (retired.has(module)) {
        issues.push({ file, message: `Retired module import: ${specifier}` })
      }
      if (production && /^(?:@edaya\/(?:web-testing|integration-tests|mock-api)|packages\/web-testing|tooling\/(?:integration-tests|mock-api))(?:\/|$)/.test(module))
        issues.push({ file, message: `Production imports testing code: ${specifier}` })
      const target = module.match(/^(?:apps\/|@edaya\/)(webapp|webadmin)(?:\/|$)/)?.[1]
      if (production && target && target !== app)
        issues.push({ file, message: `Cross-application dependency: ${specifier}` })
      if (service && (/^(?:svelte|@sveltejs\/kit|\$app|\$env|@edaya\/web-api)(?:\/|$)/.test(specifier)
        || /\/(?:adapters|composition)(?:\/|$)/.test(module)
        || (runtime && (specifier.startsWith('@maya-invest/edaya-api-client') || /\/(?:api|auth|queries)\/(?:.*client|mutations\/)/.test(module))))) {
        issues.push({ file, message: `Application depends on infrastructure: ${specifier}` })
      }
      if (!runtime)
        return
      const client = /\/auth\/client$/.test(module)
        || /\/(?:api|queries)\/(?:[\w-]*client|mutations\/)/.test(module)
        || (specifier === '@maya-invest/edaya-api-client' && (!names?.length || names.some(name => name !== 'ApiError')))
      const runtimeAdapter = /^(?:@edaya\/web-api|@maya-invest\/edaya-api-client)(?:\/|$)/.test(specifier) && (!names?.length || names.some(name => name !== 'ApiError'))
      if (store && (/^\$app\/(?:state|navigation|stores|paths)$/.test(specifier) || module.endsWith('/composition/context')
        || (file.includes('/src/routes/') && (/\/composition\/|(?:\/|-)composition$/.test(module)
          || /\/navigation\/(?:app-navigation|route-surface-navigation)$/.test(module))))) {
        issues.push({ file, message: 'Pass dependencies into stores at the component boundary' })
      }
      if (store && (client || runtimeAdapter || /\/adapters\//.test(module)))
        issues.push({ file, message: `Store imports infrastructure: ${specifier}` })
      const routeClient = file.includes('/src/routes/') && /\/(?:api|queries|auth)\/[\w-]*client$/.test(module)
      if (production && !store && !service && !file.endsWith('.svelte') && app && (runtimeAdapter || routeClient) && !/\/(?:composition|adapters)\/|(?:\/|-)composition\.ts$/.test(file))
        issues.push({ file, message: `Assemble clients in composition or adapters: ${specifier}` })
      if (!file.endsWith('.svelte'))
        return
      const routeWrites = /(?:mutations?|mutation-runner)$/.test(module)
        && (!names?.length || names.some(name => /Mutation$|OnPage$|^run.*Mutation$/.test(name)))
      if (client || runtimeAdapter || routeWrites || /\/adapters\//.test(module)) {
        issues.push({ file, message: `Presentation imports runtime I/O: ${specifier}; use owner state or a typed callback` })
      }
    }
    // Resolve local bindings (e.g. a terms document or billing history) without
    // loading the application, its imports or DOM declarations for every file.
    let checker: ts.TypeChecker | undefined
    function local(node: ts.Identifier) {
      if (!checker) {
        const options = { noLib: true, noResolve: true }
        const host = ts.createCompilerHost(options)
        host.getSourceFile = name => name === file ? ast : undefined
        checker = ts.createProgram([file], options, host).getTypeChecker()
      }
      return !!checker.getSymbolAtLocation(node)?.declarations?.length
    }
    function visit(node: ts.Node) {
      if (/^apps\/(?:webapp|webadmin)\/(?:src|tests)\//.test(file)
        && ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)
        && node.expression.getText() === 'mock.module') {
        const target = node.arguments[0]
        const framework = target && ts.isStringLiteral(target) && /^\$(?:app|env)\//.test(target.text)
        if (!framework || file !== 'apps/webapp/tests/support/sveltekit-mocks.ts')
          issues.push({ file, message: 'Inject application dependencies instead of replacing modules globally' })
      }
      if ((service || store) && ts.isCallExpression(node) && node.expression.getText() === 'Date.now')
        issues.push({ file, message: 'Inject a clock into application logic' })
      if ((service || store) && ts.isElementAccessExpression(node) && node.expression.getText() === 'globalThis'
        && ts.isStringLiteralLike(node.argumentExpression) && forbidden.has(node.argumentExpression.text)) {
        issues.push({ file, message: `Application uses browser global: ${node.argumentExpression.text}` })
      }
      if ((service || store) && ts.isIdentifier(node) && forbidden.has(node.text)
        && !(ts.isPropertyAccessExpression(node.parent) && node.parent.name === node && node.parent.expression.getText() !== 'globalThis')
        && !(ts.isPropertyAssignment(node.parent) && node.parent.name === node)
        && !(ts.isPropertySignature(node.parent) && node.parent.name === node)
        && !(ts.isPropertyDeclaration(node.parent) && node.parent.name === node)
        && !local(node)) {
        issues.push({ file, message: `Application uses browser global: ${node.text}` })
      }
      if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
        const clause = node.importClause
        const bindings = clause?.namedBindings
        const names = bindings && ts.isNamedImports(bindings)
          ? [...(clause?.name ? ['default'] : []), ...bindings.elements.filter(entry => !entry.isTypeOnly).map(entry => (entry.propertyName ?? entry.name).text)]
          : undefined
        const runtime = !clause || (!clause.isTypeOnly && (!!clause.name || !bindings || ts.isNamespaceImport(bindings) || bindings.elements.length === 0 || !!names?.length))
        check(node.moduleSpecifier.text, runtime, names)
      }
      else if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
        const names = node.exportClause && ts.isNamedExports(node.exportClause)
          ? node.exportClause.elements.filter(entry => !entry.isTypeOnly).map(entry => (entry.propertyName ?? entry.name).text)
          : undefined
        check(node.moduleSpecifier.text, !node.isTypeOnly && (!names || names.length > 0 || !!(node.exportClause && ts.isNamedExports(node.exportClause) && node.exportClause.elements.length === 0)), names)
      }
      else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments[0] && ts.isStringLiteralLike(node.arguments[0])) {
        check(node.arguments[0].text, true)
      }
      ts.forEachChild(node, visit)
    }
    visit(ast)
  }
  return issues
}

export function checkWorkspaceReferences(file: string, source: string, workspaceNames: ReadonlySet<string>): ArchitectureIssue[] {
  const issues: ArchitectureIssue[] = []
  // Match Bun/Turbo filters and reusable workflow package inputs, not dependency names.
  for (const match of source.matchAll(/(?:--filter(?:=|\s+)|\bpackage:\s*)["']?(@edaya\/[\w-]+)/g)) {
    if (!workspaceNames.has(match[1]!))
      issues.push({ file, message: `Unknown workspace application: ${match[1]}` })
  }
  return issues
}
