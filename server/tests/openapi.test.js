const fs = require('node:fs')
const path = require('node:path')
const yaml = require('js-yaml')

test('OpenAPI contract parses and contains all music operations', () => {
  const spec = yaml.load(fs.readFileSync(path.join(__dirname, '../docs/openapi.yaml'), 'utf8'))
  expect(spec.openapi).toMatch(/^3\./)
  for (const resource of ['tracks', 'playlists']) {
    for (const method of ['get', 'post']) {
      expect(spec.paths['/' + resource][method]).toBeDefined()
    }
    for (const method of ['get', 'patch', 'delete']) {
      expect(spec.paths['/' + resource + '/{id}'][method]).toBeDefined()
    }
  }
  const unresolved = []
  function checkRefs(value) {
    if (!value || typeof value !== 'object') return
    if (typeof value.$ref === 'string' && value.$ref.startsWith('#/')) {
      const target = value.$ref.slice(2).split('/').reduce((node, key) => node?.[key], spec)
      if (target === undefined) unresolved.push(value.$ref)
    }
    Object.values(value).forEach(checkRefs)
  }
  checkRefs(spec)
  expect(unresolved).toEqual([])
})
