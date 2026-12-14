import { readFile } from 'node:fs/promises'
import { plugin } from 'bun'

/** Register once per Bun test process, before importing any rune-based state. */
export function installRunes(filter = /\.svelte\.ts$/) {
  // A standalone read such as 'void revision' subscribes an effect to that rune.
  // Preserve those reads until Svelte has compiled the dependency tracking.
  const ts = new Bun.Transpiler({ loader: 'ts', deadCodeElimination: false, treeShaking: false })
  plugin({
    name: 'edaya-store-runes',
    setup(builder) {
      builder.onLoad({ filter }, async ({ path }) => {
        const { compileModule } = await import('svelte/compiler')
        const source = ts.transformSync(await readFile(path, 'utf8'))
        return { loader: 'js', contents: compileModule(source, { filename: path, generate: 'client' }).js.code }
      })
    },
  })
}
