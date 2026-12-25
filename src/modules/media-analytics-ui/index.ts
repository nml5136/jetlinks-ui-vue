import { pageName, sections } from './routing'
import type { Section } from './api/types'

const page = () => import('./views/Analysis/index.vue')
export default {
  getAsyncRoutesMap: () => ({
    ...Object.fromEntries((Object.keys(sections) as Section[]).map((section) => [pageName(section), page])),
    VideoWorkbench: page
  }),
  getDefaultRoutes: () => [
    {
      name: 'video-analysis-legacy',
      path: '/iot/device/video-analysis',
      component: () => import('./LegacyEntry.vue')
    }
  ]
}
