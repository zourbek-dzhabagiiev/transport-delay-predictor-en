import { mockApi } from './mockApi'

describe('mockApi.getStatus', () => {
  it('reports the offline evaluation in the same shape as the backend', async () => {
    expect(await mockApi.getStatus()).toMatchObject({ maeS: 56.94, baselineMaeS: 98.94, maeScope: 'offline', maeSplit: 'test' })
  })
})
