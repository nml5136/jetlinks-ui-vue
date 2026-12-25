import type { Section } from './api/types'

export const sections: Record<Section, string> = {
  overview: '分析总览',
  resources: '视频通道',
  live: '实时分析',
  tasks: '分析任务',
  algorithms: '算法管理',
  models: '模型管理',
  points: '点位监测',
  events: '分析事件',
  lab: '算法实验室',
  monitor: '服务运维'
}

export const pageName = (section: Section) =>
  section === 'overview' ? 'video-analysis' : 'video-analytics-' + (section === 'points' ? 'meters' : section)

export function sectionOf(name: unknown, section: unknown): Section {
  if (typeof section === 'string' && Object.hasOwn(sections, section)) return section as Section
  return (Object.keys(sections) as Section[]).find((page) => pageName(page) === name) || 'overview'
}
