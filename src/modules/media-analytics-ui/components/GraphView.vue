<template>
  <div
    v-if="nodes.length"
    class="va-graph"
    tabindex="0"
    :aria-label="tr('处理流程')"
  >
    <div :style="{ position: 'relative', width: layout.w + 'px', height: layout.h + 'px' }">
      <svg
        :width="layout.w"
        :height="layout.h"
        aria-hidden="true"
      >
        <g
          v-for="edge in layout.edges"
          :key="edge.key"
          fill="none"
          stroke-width="1.5"
          :stroke="edge.hot ? '#315efb' : '#9bacc1'"
        >
          <path :d="edge.path" />
          <path :d="edge.arrow" />
        </g>
      </svg>
      <button
        v-for="node in layout.rows"
        :key="node.id"
        type="button"
        class="vertex"
        :class="{ active: node.id === selected, output: node.end, linked: node.hot }"
        :title="node.id + ' · ' + node.text"
        :disabled="node.end || !editable"
        :style="{ left: node.x + 'px', top: node.y + 'px' }"
        @click="emit('select', node.id)"
      >
        <strong>{{ node.text }}</strong>
        <small>{{ node.id }}</small>
      </button>
    </div>
  </div>
  <a-empty
    v-else
    :description="tr('添加节点开始编排')"
  />
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { term, tr } from '../format'
import type { Operator, Binding } from '../api/types'
const props = defineProps<{ nodes: Operator[]; bindings?: Binding[]; selected?: string; editable?: boolean }>()
const emit = defineEmits<{ select: [id: string] }>()
const layout = computed(() => {
  const items = [
    ...props.nodes.map((n) => ({
      id: n.id,
      text: term(n.op),
      end: false,
      deps: n.op === 'behavior' ? Object.values(n.inputs || {}) : n.deps || []
    })),
    ...(props.bindings || []).map((b) => ({ id: '→ ' + b.id, text: b.code, end: true, deps: [b.root] }))
  ]
  const byId = new Map(items.map((n) => [n.id, n]))
  const depth = new Map<string, number>()
  const visiting = new Set<string>()
  function layer(id: string): number {
    if (depth.has(id)) return depth.get(id)!
    const node = byId.get(id)
    if (!node || visiting.has(id)) return -1
    visiting.add(id)
    const level = 1 + Math.max(-1, ...node.deps.map(layer))
    depth.set(id, level)
    visiting.delete(id)
    return level
  }
  const counts: number[] = []
  const rows = items.map((n) => {
    const level = layer(n.id)
    const lane = counts[level] || 0
    counts[level] = lane + 1
    const hot = n.deps.includes(props.selected || '') || !!byId.get(props.selected || '')?.deps.includes(n.id)
    return { ...n, x: 14 + level * 188, y: 14 + lane * 78, level, hot }
  })
  const max = Math.max(1, ...counts.map((n) => n || 0))
  for (const r of rows) r.y += (max - counts[r.level]) * 39
  const points = new Map(rows.map((r) => [r.id, r]))
  const edges = rows.flatMap((r) =>
    r.deps.flatMap((id, i) => {
      const from = points.get(id)
      if (!from) return []
      const x = from.x + 146,
        y = from.y + 27,
        dx = r.x - 1,
        dy = r.y + 27
      const path = 'M' + x + ' ' + y + ' C' + (x + 30) + ' ' + y + ' ' + (dx - 30) + ' ' + dy + ' ' + dx + ' ' + dy
      return [
        {
          path,
          arrow: 'M' + (dx - 5) + ' ' + (dy - 4) + ' l5 4 -5 4',
          hot: r.id === props.selected || from.id === props.selected,
          key: r.id + '#' + i
        }
      ]
    })
  )
  return { rows, edges, w: Math.max(1, counts.length) * 188 - 10, h: max * 78 + 4 }
})
</script>
<style scoped>
.va-graph {
  max-height: 410px;
  overflow: auto;
  background: radial-gradient(#dfe6f1 1px, transparent 1px) 0 0 / 15px 15px, var(--va-tint);
  border: 1px solid var(--va-line);
  border-radius: 6px;
}
.vertex {
  position: absolute;
  width: 146px;
  height: 54px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: stretch;
  box-sizing: border-box;
  border: 1px solid #cdd9eb;
  background: #fff;
  border-left: 3px solid #769dee;
  border-radius: 5px;
  padding: 5px 10px;
  text-align: left;
  cursor: pointer;
  color: var(--va-ink);
}
.vertex strong,
.vertex small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.vertex:disabled {
  cursor: default;
}
.vertex small {
  color: var(--va-sub);
  font-size: 12px;
}
.vertex.output {
  border-left-color: #119b78;
}
.vertex.linked {
  border-color: #91b3f2;
}
.vertex.active,
.vertex:not(:disabled):hover {
  border-color: var(--va-accent);
  background: #f2f6ff;
}
</style>
