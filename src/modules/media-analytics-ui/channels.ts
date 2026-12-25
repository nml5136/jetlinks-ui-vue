import { tr } from './format'
import type { Channel, SourceMapping } from './api/types'

export function channelRows(channels: Channel[], mappings: SourceMapping[]) {
  const byId = new Map(mappings.map((m) => [m.deviceId, m]))
  return channels.map((c) => {
    const current = byId.get(c.deviceId)
    const stale = !!current && current.version !== c.version
    const mapping = stale ? { ...current, reason: 'REBIND', ref: undefined } : current
    const usable = !!(c.enabled && mapping?.ref)
    let hint = '请配置分析服务的中继或通道引用'
    if (!c.enabled) hint = '请在视频接入启用通道'
    else if (mapping?.reason === 'REBIND') hint = '通道已改绑，请重新确认映射'
    else if (mapping?.reason === 'NO_RELAY') hint = '请核对媒体中继和通道路由'
    else if (usable)
      hint = mapping?.mode === 'PINNED' ? '固定引用' : mapping?.mode === 'MOUNTED' ? '共享目录登记' : '自动登记'
    return {
      ...c,
      mapping,
      usable,
      hint: tr(hint),
      search: [c.deviceName, c.deviceId, c.channelId, c.parentId].join(' ').toLowerCase()
    }
  })
}
