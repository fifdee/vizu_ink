import { readFile } from 'node:fs/promises'
import { createContext, SourceTextModule, SyntheticModule } from 'node:vm'

// Evaluate the real ES modules with isolated browser state and mocked network boundaries.
export async function loadModule(url, globals = {}, stubs = {}) {
  const context = createContext({ console, File, atob, ...globals })
  const cache = new Map()
  async function create(url) {
    if (cache.has(url.href)) return cache.get(url.href)
    const module = new SourceTextModule(await readFile(url, 'utf8'), {
      context,
      identifier: url.href,
      initializeImportMeta(meta) { meta.env = {} }
    })
    cache.set(url.href, module)
    await module.link(async (specifier, importer) => {
      if (Object.hasOwn(stubs, specifier)) {
        const exports = stubs[specifier]
        return new SyntheticModule(Object.keys(exports), function () {
          for (const [name, value] of Object.entries(exports)) this.setExport(name, value)
        }, { context })
      }
      const resolved = new URL(specifier, importer.identifier)
      if (!resolved.pathname.endsWith('.js')) resolved.pathname += '.js'
      return create(resolved)
    })
    return module
  }
  const module = await create(url)
  await module.evaluate()
  return module.namespace
}

export function memoryStorage(initial = {}) {
  const items = new Map(Object.entries(initial))
  return {
    getItem: key => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, String(value)),
    removeItem: key => items.delete(key)
  }
}
