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

test('OpenAPI contract contains all T2.10 CMS operations', () => {
  const spec = yaml.load(
    fs.readFileSync(
      path.join(__dirname, '../docs/openapi.yaml'),
      'utf8',
    ),
  )

  const operations = [
    ['/admin/articles', 'get', 200],
    ['/admin/articles', 'post', 201],
    ['/admin/articles/{id}', 'get', 200],
    ['/admin/articles/{id}', 'patch', 200],
    ['/admin/articles/{id}', 'delete', 204],
    ['/admin/articles/{id}/publish', 'post', 200],
    ['/admin/articles/{id}/unpublish', 'post', 200],
  ]

  for (const [route, method, status] of operations) {
    const operation = spec.paths[route][method]

    expect(operation).toBeDefined()
    expect(operation.responses[String(status)]).toBeDefined()
    expect(operation.security).toEqual([{ accessCookie: [] }])

    const adminOnly =
      method === 'delete' || route.endsWith('/unpublish')

    expect(operation['x-allowed-roles']).toEqual(
      adminOnly ? ['admin'] : ['admin', 'editor'],
    )
  }
})

test('OpenAPI contract contains all live update operations (T3.01)', () => {
  const spec = yaml.load(fs.readFileSync(path.join(__dirname, '../docs/openapi.yaml'), 'utf8'))

  for (const [route, method, status, roles] of [
    ['/live-stories', 'get', 200],
    ['/live-stories/{id}', 'get', 200],
    ['/live-stories/{id}/updates', 'get', 200],
    ['/admin/live-stories', 'post', 201, ['admin', 'editor']],
    ['/admin/live-stories/{id}', 'patch', 200, ['admin', 'editor']],
    ['/admin/live-stories/{id}/updates', 'post', 201, ['admin', 'editor']],
  ]) {
    const operation = spec.paths[route][method]
    expect(operation.responses[status]).toBeDefined()
    expect(operation['x-allowed-roles']).toEqual(roles)
    expect(operation.security).toEqual(roles && [{ accessCookie: [] }])
  }
})
