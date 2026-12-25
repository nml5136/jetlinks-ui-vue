<template>
  <a-drawer
    open
    :title="tr('事件详情') + ' · ' + item.code"
    root-class-name="va-dialog"
    width="min(760px,100vw)"
    @close="emit('close')"
  >
    <div class="va-tools">
      <a-space wrap>
        <StatusTag :value="item.transition" />
        <b>{{ term(item.kind) }}</b>
        <span>{{ when(item.frame.utc_ms) }}</span>
      </a-space>
      <a-button
        type="link"
        @click="reload"
      >
        <ReloadOutlined />
        {{ tr('刷新') }}
      </a-button>
    </div>
    <div class="va-kv va-gap">
      <span>{{ tr('任务') }}</span>
      <span>{{ item.graph }} · r{{ item.revision }}</span>
      <span>{{ tr('通道 / 绑定') }}</span>
      <span>{{ item.frame.source }} / {{ item.binding }}</span>
      <span>{{ tr('对象') }}</span>
      <span>{{ item.subject || item.body.point || '—' }}</span>
      <span v-if="item.body.valid != null">{{ tr('识别结果') }}</span>
      <span v-if="item.body.valid != null">{{ reading(item.body) }} · {{ term(item.body.quality) }}</span>
      <span>{{ tr('事件编号') }}</span>
      <span>{{ item.id }}</span>
    </div>
    <a-alert
      v-if="error || failure"
      type="error"
      show-icon
      class="va-gap"
      :message="error || failure"
    />
    <a-alert
      v-if="mediaError"
      type="warning"
      show-icon
      class="va-gap"
      :message="mediaError"
    />
    <div class="va-row va-gap">
      <template v-if="can('evidence')">
        <a-button
          v-if="item.evidence"
          :loading="loading && mediaType === 'image'"
          @click="openMedia(false)"
        >
          <CameraOutlined />
          {{ tr('事件截图') }}
        </a-button>
        <a-button
          v-if="item.clip"
          :loading="loading && mediaType === 'video'"
          @click="openMedia(true)"
        >
          <PlaySquareOutlined />
          {{ tr('查看录像') }}
        </a-button>
        <span
          v-else-if="item.clip_status && item.clip_status !== 'NONE'"
          class="va-muted"
        >
          {{ tr('录像') }} · {{ term(item.clip_status) }}
        </span>
        <span
          v-else-if="!item.evidence"
          class="va-muted"
        >
          {{ tr('本条记录没有截图或录像') }}
        </span>
      </template>
      <span
        v-else
        class="va-muted"
      >
        {{ tr('没有证据查看权限') }}
      </span>
      <a-button
        v-if="mediaUrl"
        type="link"
        @click="clear"
      >
        {{ tr('收起媒体') }}
      </a-button>
    </div>
    <video
      v-if="mediaUrl && mediaType === 'video'"
      :src="mediaUrl"
      class="proof"
      controls
      playsinline
      preload="metadata"
    />
    <a-image
      v-else-if="mediaUrl"
      :src="mediaUrl"
      :alt="tr('事件截图')"
      :width="'100%'"
    />
    <RecordView
      :title="tr('原始分析结果')"
      :value="item.body"
    />
    <RecordView
      v-if="proof"
      :title="tr('模型、标定及算法来源')"
      :value="proof"
    />
    <hr class="va-divider" />
    <div class="va-tools">
      <b>VLM {{ tr('复核') }}</b>
      <a-popconfirm
        v-if="can('review') && item.evidence && !pending"
        :title="tr('确认将本条证据提交至已配置的复核服务？')"
        @confirm="request"
      >
        <a-button
          size="small"
          :loading="saving"
        >
          {{ tr('提交 VLM 复核') }}
        </a-button>
      </a-popconfirm>
    </div>
    <div
      v-for="r in reviews"
      :key="r.id"
      class="va-list-line"
    >
      <StatusTag :value="r.status" />
      {{ when(r.updated_ms) }} · {{ tr('尝试次数') }} {{ r.attempts }}
      <div
        v-if="r.error"
        class="va-error"
      >
        {{ r.error }}
      </div>
      <RecordView
        v-if="r.result"
        open
        :title="tr('复核结果')"
        :value="r.result"
      />
    </div>
    <p
      v-if="!reviews.length"
      class="va-muted"
    >
      {{ item.evidence ? tr('暂无模型复核记录') : tr('VLM 复核需要事件截图') }}
    </p>
    <hr class="va-divider" />
    <div class="va-title">{{ tr('人工复核') }}</div>
    <template v-if="can('review')">
      <a-radio-group
        v-model:value="verdict"
        class="va-gap"
        :options="verdicts"
      />
      <a-textarea
        v-model:value="note"
        :maxlength="512"
        :rows="3"
        :placeholder="tr('填写复核依据（必填）')"
      />
      <div
        class="va-tools"
        style="margin-top: 12px"
      >
        <span class="va-muted">{{ tr('结论追加保存，保留原始分析和历次复核记录。') }}</span>
        <a-button
          type="primary"
          :loading="saving"
          :disabled="!note.trim() || !verdict"
          @click="save"
        >
          {{ tr('保存复核结论') }}
        </a-button>
      </div>
    </template>
    <div
      v-for="row in decisions"
      :key="row.id"
      class="va-list-line"
    >
      <div class="va-row">
        <StatusTag :value="row.verdict" />
        <span>{{ row.reviewer }}</span>
        <small class="va-muted">{{ when(row.createdAt) }}</small>
      </div>
      <div class="va-mono">{{ row.note }}</div>
    </div>
    <span
      v-if="!decisions.length"
      class="va-muted"
    >
      {{ tr('暂无人工复核记录') }}
    </span>
  </a-drawer>
</template>
<script setup lang="ts">
import { ref, computed, shallowRef, onBeforeUnmount, watch } from 'vue'
import { ReloadOutlined, CameraOutlined, PlaySquareOutlined } from '@ant-design/icons-vue'
import { api, errorText } from '../api'
import type { Fields, Review, Decision, AnalysisEvent } from '../api/types'
import { useWorkspace, useAction } from '../workspace'
import { tr, term, reading, when } from '../format'
import StatusTag from './StatusTag.vue'
import RecordView from './RecordView.vue'
const props = defineProps<{ item: AnalysisEvent }>()
const emit = defineEmits<{ close: [] }>()
const { state, can } = useWorkspace()
const { run, saving, failure } = useAction()
const reviews = shallowRef<Review[]>([]),
  decisions = shallowRef<Decision[]>([]),
  proof = shallowRef<Fields>()
const verdicts = computed(() =>
  ['CONFIRMED', 'FALSE_ALARM', 'UNCERTAIN'].map((value) => ({ label: term(value), value }))
)
const pending = computed(() => reviews.value.some((r) => ['READY', 'RUNNING', 'DONE', 'RETRY'].includes(r.status)))
const mediaType = ref<'image' | 'video'>('image')
const mediaUrl = ref(''),
  mediaError = ref(''),
  loading = ref(false)
const verdict = ref(''),
  note = ref(''),
  error = ref('')
const service = api(state.scope)
const refresh = ref(0)
function reload() {
  refresh.value++
}
let mediaRequest: AbortController | undefined
function clear() {
  mediaRequest?.abort()
  if (mediaUrl.value) URL.revokeObjectURL(mediaUrl.value)
  mediaUrl.value = ''
  mediaError.value = ''
  loading.value = false
}
async function openMedia(clip: boolean) {
  clear()
  const ctl = new AbortController()
  mediaRequest = ctl
  mediaType.value = clip ? 'video' : 'image'
  loading.value = true
  try {
    const blob = await service.evidence(props.item, clip, ctl.signal)
    if (!ctl.signal.aborted) mediaUrl.value = URL.createObjectURL(blob)
  } catch (e) {
    if (!ctl.signal.aborted) mediaError.value = errorText(e)
  } finally {
    if (!ctl.signal.aborted) loading.value = false
  }
}
onBeforeUnmount(clear)
watch(
  () => [state.isActive, refresh.value],
  (_, __, cleanup) => {
    if (!state.isActive) {
      clear()
      return
    }
    const ctl = new AbortController()
    const client = api(state.scope, ctl.signal)
    let timer: ReturnType<typeof setTimeout>
    cleanup(() => {
      ctl.abort()
      clearTimeout(timer)
    })
    error.value = ''
    function problem(e: unknown) {
      if (!ctl.signal.aborted) error.value = errorText(e)
    }
    async function loadReviews() {
      try {
        const list = await client.reviews(props.item)
        if (ctl.signal.aborted) return
        reviews.value = list
        if (list.some((r) => ['READY', 'RUNNING', 'RETRY'].includes(r.status))) timer = setTimeout(loadReviews, 6000)
      } catch (e) {
        problem(e)
      }
    }
    void loadReviews()
    void client
      .proof(props.item)
      .then((v) => {
        if (!ctl.signal.aborted) proof.value = v
      })
      .catch(problem)
    void client
      .decisions(props.item)
      .then((rows) => {
        if (!ctl.signal.aborted) decisions.value = rows
      })
      .catch(problem)
  },
  { immediate: true }
)
function request() {
  void run(async () => {
    await service.review(props.item)
    reload()
  }, '已提交 VLM 复核')
}
function save() {
  void run(async () => {
    await service.decide(props.item, verdict.value, note.value.trim())
    note.value = ''
    verdict.value = ''
    reload()
  }, '已保存复核结论')
}
</script>
<style scoped>
.proof {
  display: block;
  max-height: 420px;
  width: 100%;
  background: #101828;
}
</style>
