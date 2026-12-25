// Registered by Community's local module loader. Load the workbench on first navigation only.
export default {
  getAsyncRoutesMap: () => ({
    'video-analysis': () => import('./views/Analysis/index.vue')
  })
}
