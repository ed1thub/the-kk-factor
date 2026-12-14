const { coordinates } = require('../src/routes/weatherRoutes')
test('weather defaults to Melbourne and rounds opt-in coordinates', () => {
  expect(coordinates({})).toEqual([-37.81, 144.96])
  expect(coordinates({lat:'-33.876',lon:'151.234'})).toEqual([-33.9,151.2])
})
test('weather rejects invalid, duplicate and unknown parameters', () => {
  for (const query of [{lat:'91',lon:'0'},{lat:'0',lon:'181'},{lat:'0'},{lat:['1','2'],lon:'0'},{url:'https://example.com'},{lat:'NaN',lon:'0'}]) expect(coordinates(query)).toBeNull()
})
