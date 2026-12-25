<template>
  <section class="va-panel va-onboard">
    <div class="va-tools">
      <div>
        <h2 class="va-title">{{ tr(first ? '接入视频分析服务' : '服务接入配置') }}</h2>
        <div class="va-muted">{{ tr('由 JetLinks 连接 AIStation，摄像机和通道继续在视频接入中维护。') }}</div>
      </div>
      <a-button
        v-if="!first"
        @click="emit('cancel')"
      >
        {{ tr('返回服务概况') }}
      </a-button>
    </div>
    <a-spin :spinning="busy === 'load'">
      <div class="va-setup-content">
        <a-steps
          size="small"
          :current="step"
          :items="steps"
        />
        <a-alert
          v-if="failure"
          type="error"
          show-icon
          :message="failure"
          class="va-gap"
        />
        <div
          v-if="!settings && !busy"
          class="va-empty"
        >
          <a-button @click="load(space)">{{ tr('重试') }}</a-button>
        </div>
        <template v-else-if="settings">
          <div v-if="step === 0">
            <div class="va-tools">
              <a-radio-group
                :value="space"
                button-style="solid"
                :disabled="!!busy"
                @change="(e) => load(e.target.value)"
              >
                <a-radio-button value="test">{{ tr('测试空间') }}</a-radio-button>
                <a-radio-button value="live">{{ tr('生产空间') }}</a-radio-button>
              </a-radio-group>
              <a-button
                :disabled="!!busy"
                :loading="busy === 'discover'"
                @click="discover"
              >
                <SearchOutlined />
                {{ tr('查找服务') }}
              </a-button>
            </div>
            <p class="va-muted">{{ tr('从 JetLinks 服务器查找本机服务和受信地址。查找时不发送密钥。') }}</p>
            <div
              class="va-endpoints"
              role="radiogroup"
              :aria-label="tr('选择服务')"
            >
              <button
                v-for="c of candidates"
                :key="c.endpoint"
                class="va-service"
                role="radio"
                type="button"
                :aria-checked="address === c.endpoint"
                :disabled="!!busy || locked(c.endpoint)"
                @click="choose(c.endpoint)"
              >
                <span class="marker"></span>
                <div>
                  <strong>{{ c.endpoint }}</strong>
                  <small>{{ c.version ? 'AIStation V' + c.version : tr('分析控制服务') }}</small>
                </div>
                <a-tag
                  v-if="settings.active && c.endpoint === settings.endpoint"
                  color="blue"
                >
                  {{ tr('当前接入') }}
                </a-tag>
                <a-tag
                  v-if="c.online && c.compatible"
                  color="success"
                >
                  {{ tr('可连接') }}
                </a-tag>
                <a-tag
                  v-else-if="c.online"
                  color="warning"
                >
                  {{ tr('版本不兼容') }}
                </a-tag>
                <a-tag v-else>{{ busy === 'discover' ? tr('检测中') : tr('未发现服务') }}</a-tag>
              </button>
            </div>
            <div
              class="manual-endpoint"
              v-if="!settings.configured.length && settings.privateHttps"
            >
              <label for="va-address">
                <strong>{{ tr('手动指定服务地址') }}</strong>
              </label>
              <div class="va-row">
                <a-input
                  id="va-address"
                  v-model:value="manual"
                  autocomplete="off"
                  :maxlength="128"
                  :disabled="!!busy"
                  placeholder="https://192.168.1.100:8443"
                  @press-enter="probe"
                />
                <a-button
                  :loading="busy === 'probe'"
                  :disabled="!manual.trim() || !!busy"
                  @click="probe"
                >
                  {{ tr('检测地址') }}
                </a-button>
              </div>
              <div class="va-muted">
                {{ tr('仅接受内网 IPv4 地址和 HTTPS 端口 443 或 8443。证书必须受 JetLinks 信任，并与地址匹配。') }}
              </div>
            </div>
            <a-alert
              v-if="settings.configured.length"
              type="info"
              show-icon
              :message="tr('两个空间共用同一控制服务。切换服务地址前，请先解除已接入的空间。')"
            />
            <div class="va-help">
              <details>
                <summary>{{ tr('没有找到服务或需要跨主机接入？') }}</summary>
                <p>{{ tr('在 GPU 服务器启动 V4。默认控制端只监听本机，远程服务需通过受信的 HTTPS 入口接入。') }}</p>
                <code>./station start --port 18942</code>
                <p>{{ tr('其他地址由站端管理员加入受信列表。修改外部配置并重启 JetLinks 后，重新查找服务。') }}</p>
                <code>media.analytics.trusted-endpoints[0]=https://v4.site.internal</code>
              </details>
            </div>
          </div>
          <div v-else-if="step === 1">
            <div class="va-summary">
              <a-tag :color="space === 'test' ? 'blue' : 'orange'">
                {{ tr(space === 'test' ? '测试空间' : '生产空间') }}
              </a-tag>
              <strong>{{ address }}</strong>
            </div>
            <div class="va-tools">
              <label for="va-access-key">
                <strong>{{ tr('接入密钥') }}</strong>
              </label>
              <label class="va-file">
                {{ tr('读取 .token 文件') }}
                <input
                  type="file"
                  accept=".token,text/plain"
                  :disabled="!!busy"
                  @change="readKey"
                />
              </label>
            </div>
            <a-input-password
              id="va-access-key"
              v-model:value="token"
              autocomplete="new-password"
              :maxlength="200"
              :disabled="!!busy"
              :placeholder="tr(settings.active ? '留空沿用当前密钥，填写新密钥可轮换' : '请输入 V4 颁发的接入密钥')"
            />
            <p class="va-muted">
              {{
                tr(
                  settings.credential === 'FILE'
                    ? '已引用站端凭据文件。'
                    : settings.credential === 'STORED'
                    ? '已加密保存密钥。'
                    : '测试与生产空间使用各自的密钥。'
                )
              }}
              {{ tr('密钥仅提交给站端，保存后无法从页面读回。') }}
            </p>
            <a-alert
              v-if="!secure"
              type="warning"
              show-icon
              :message="tr('当前浏览器连接未使用 HTTPS，请优先使用站端凭据文件或通过 HTTPS 输入密钥。')"
            />
            <div class="va-help">
              <strong>{{ tr('如何取得接入密钥？') }}</strong>
              <p>
                {{ tr('已有管理员身份时，使用对应的 .token 文件。首次接入可在 GPU 主机的 V4 工程目录创建专用身份。') }}
              </p>
              <code>{{ issueCommand }}</code>
              <p>{{ tr('从运行服务的 AIS_HOME 目录安全取得文件，租户名应与部署使用的租户一致。') }}</p>
              <code>$AIS_HOME/access/{{ handle }}.token</code>
              <details>
                <summary>{{ tr('启用通道自动登记和受控重启') }}</summary>
                <p>
                  {{
                    tr(
                      '在计划维护时为 V4 启动器指定上述身份，并将示例地址替换为 GPU 主机可达的 ZLMediaKit 中继根地址。'
                    )
                  }}
                </p>
                <code>
                  ./station start --port {{ port }} --jetlinks-admin {{ handle }} --jetlinks-relay
                  rtsp://zlm.site.internal:554 --allow-restart
                </code>
                <p>{{ tr('重启权限可选。只需通道登记时，省略 --allow-restart。') }}</p>
              </details>
            </div>
          </div>
          <div v-else-if="checked">
            <a-alert
              type="success"
              show-icon
              :message="tr('连接验证通过，确认信息后即可保存。')"
              class="va-gap"
            />
            <div class="va-kv va-gap">
              <span>{{ tr('服务地址') }}</span>
              <span>{{ address }}</span>
              <span>{{ tr('身份与空间') }}</span>
              <span>{{ checked.tenant }} · {{ tr(space === 'test' ? '测试空间' : '生产空间') }}</span>
              <span>{{ tr('运行环境') }}</span>
              <span>V{{ checked.version }} · {{ checked.sdk }}</span>
              <span>{{ tr('计算设备') }}</span>
              <span>{{ checked.gpu.join(' / ') }}</span>
              <span>{{ tr('运维能力') }}</span>
              <span>
                {{ tr(checked.resources ? '资源监测可用' : '节点未提供资源监测') }} ·
                {{ tr(checked.restart ? '已允许受控重启' : '未启用重启') }}
              </span>
            </div>
            <div class="va-section">{{ tr('视频通道映射') }}</div>
            <template v-if="checked.origins.length">
              <p class="va-muted">
                {{ tr('选择每个媒体服务对应的中继。任务预检时，站端会将所选通道登记到分析节点。') }}
              </p>
              <div
                class="relay"
                v-for="r in checked.servers"
                :key="r.id"
              >
                <span>{{ r.name }}</span>
                <ArrowRightOutlined />
                <a-select
                  class="va-flex"
                  v-model:value="links[r.id]"
                  :aria-label="tr('媒体中继')"
                  :disabled="!!busy"
                  :placeholder="tr('请选择中继')"
                  :options="checked.origins.map((value) => ({ value, label: value }))"
                />
              </div>
              <p v-if="!checked.servers.length">
                {{ tr('目前没有启用的视频通道。完成视频绑定后，可在服务运维中确认映射。') }}
              </p>
              <a-alert
                v-if="checked.origins.length === 1"
                type="info"
                show-icon
                :message="tr('当前节点批准的中继') + ' · ' + checked.origins[0]"
              />
            </template>
            <a-alert
              v-else-if="settings.mounted || settings.manual"
              show-icon
              type="info"
              :message="tr('使用站端已配置的挂载目录或固定通道引用，请在视频通道中核对可用性。')"
            />
            <a-alert
              v-else
              show-icon
              type="warning"
              :message="tr('可以接入服务，但尚无可用的实时通道映射。')"
              :description="tr('请在 GPU 主机为此身份授权媒体中继，或由管理员配置共享目录和媒体中继或固定通道引用。')"
            />
          </div>
          <div class="va-setup-footer">
            <span>
              <a-button
                type="link"
                danger
                v-if="step === 0 && settings.active"
                :disabled="!!busy"
                @click="askRemove = true"
              >
                {{ tr('解除接入') }}
              </a-button>
            </span>
            <a-space>
              <a-button
                v-if="step > 0"
                :disabled="!!busy"
                @click="back"
              >
                {{ tr('上一步') }}
              </a-button>
              <a-button
                v-if="step === 0"
                type="primary"
                :disabled="!address || !!busy || !available || !!manual.trim()"
                @click="step = 1"
              >
                {{ tr('下一步') }}
                <RightOutlined />
              </a-button>
              <a-button
                v-else-if="step === 1"
                type="primary"
                :disabled="!settings.active && !token.trim()"
                :loading="busy === 'check'"
                @click="verify"
              >
                {{ tr('验证连接') }}
              </a-button>
              <a-button
                v-else
                type="primary"
                :disabled="incomplete"
                :loading="busy === 'save'"
                @click="save"
              >
                {{ tr(settings.active ? '保存配置' : '注册服务') }}
              </a-button>
            </a-space>
          </div>
        </template>
      </div>
    </a-spin>
    <a-modal
      :open="askRemove"
      :title="tr('解除接入')"
      :confirm-loading="busy === 'remove'"
      :ok-text="tr('确认解除')"
      :ok-button-props="{ danger: true }"
      :cancel-text="tr('取消')"
      @cancel="cancelRemoval"
      @ok="remove"
    >
      <p>{{ tr('当前空间将停止接收分析结果和续约视频流。分析节点上的任务及模型会保留。') }}</p>
      <p>
        <strong>{{ tr(space === 'test' ? '测试空间' : '生产空间') }} · {{ address }}</strong>
      </p>
      <a-checkbox
        v-if="!available || state.status.state !== 'READY'"
        v-model:checked="force"
      >
        {{ tr('节点离线时仍解除本地接入，我会另行核对远端任务。') }}
      </a-checkbox>
    </a-modal>
  </section>
</template>
<script setup lang="ts">
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref } from 'vue'
import { ArrowRightOutlined, RightOutlined, SearchOutlined } from '@ant-design/icons-vue'
import { message } from 'ant-design-vue'
import { useWorkspace } from '../../workspace'
import { api, errorText } from '../../api'
import { tr } from '../../format'
import type { Registration, StationCandidate, Handshake, Connection, Scope } from '../../api/types'
defineProps<{ first?: boolean }>()
const emit = defineEmits<{ cancel: []; complete: [scope: Scope] }>()
const { state } = useWorkspace()
const steps = ['查找服务', '验证身份', '确认接入'].map((k) => ({ title: tr(k) }))
const step = ref(0)
const space = ref<Scope>(state.scope)
const secure = window.isSecureContext
const token = ref('')
const candidates = ref<StationCandidate[]>([])
const address = ref('')
const manual = ref('')
const settings = ref<Registration>()
const checked = ref<Handshake>()
const links = ref<Record<string, string>>({})
const failure = ref('')
const busy = ref('')
const askRemove = ref(false)
const force = ref(false)
const locked = (endpoint: string) => !!settings.value?.configured.length && settings.value.endpoint !== endpoint
const available = computed(() => candidates.value.some((c) => c.endpoint === address.value && c.compatible && c.online))
const incomplete = computed(
  () => !!checked.value?.origins.length && checked.value.servers.some((r) => !links.value[r.id])
)
const handle = computed(() => (space.value === 'test' ? 'jetlinks-test' : 'jetlinks-live'))
const issueCommand = computed(() =>
  space.value === 'test'
    ? './station cli --tenant lab --credential jetlinks-test init --role admin'
    : './station cli --tenant site01 --credential jetlinks-live --live init --role admin'
)
const port = computed(() => {
  try {
    return new URL(address.value).port || '18942'
  } catch {
    return '18942'
  }
})
let active = new AbortController()
async function operation(name: string, fn: (client: ReturnType<typeof api>) => Promise<void>) {
  if (busy.value) return
  failure.value = ''
  busy.value = name
  const ctl = active
  try {
    await fn(api(space.value, ctl.signal))
  } catch (e) {
    if (!ctl.signal.aborted) failure.value = errorText(e)
  } finally {
    if (!ctl.signal.aborted) busy.value = ''
  }
}
async function load(value: Scope) {
  if (busy.value) return
  space.value = value
  step.value = 0
  token.value = ''
  checked.value = undefined
  settings.value = undefined
  manual.value = ''
  address.value = ''
  links.value = {}
  candidates.value = []
  await operation('load', async (client) => {
    const conf = await client.configuration()
    if (active.signal.aborted) return
    settings.value = conf
    address.value = conf.endpoint
    candidates.value = conf.candidates.map((endpoint) => ({ endpoint, online: false, compatible: false }))
  })
  if (settings.value && !active.signal.aborted) await discover()
}
function choose(endpoint: string) {
  manual.value = ''
  address.value = endpoint
}
async function discover() {
  await operation('discover', async (client) => {
    const found = await client.discover()
    if (active.signal.aborted) return
    candidates.value = found
    if (!available.value && !settings.value?.configured.length)
      address.value = found.find((c) => c.compatible && c.online)?.endpoint || ''
  })
}
async function probe() {
  const value = manual.value.trim()
  if (!value || busy.value) return
  await operation('probe', async (client) => {
    const found = await client.probe(value)
    if (active.signal.aborted) return
    candidates.value = [
      ...candidates.value.filter(
        (c) => c.endpoint !== found.endpoint && settings.value?.candidates.includes(c.endpoint)
      ),
      found
    ]
    address.value = found.endpoint
    manual.value = ''
  })
}
async function readKey(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  failure.value = ''
  const current = space.value
  try {
    if (file.size > 256) throw new Error(tr('接入密钥格式无效'))
    const value = (await file.text()).trim()
    if (!/^[a-zA-Z0-9_-]{24,200}$/.test(value)) throw new Error(tr('接入密钥格式无效'))
    if (!active.signal.aborted && current === space.value && step.value === 1 && !busy.value) token.value = value
  } catch {
    token.value = ''
    failure.value = tr('请选择有效的 .token 文件')
  }
}
function payload(): Connection {
  return {
    expected: settings.value!.revision,
    space: space.value,
    endpoint: address.value,
    token: token.value.trim() || undefined
  }
}
async function verify() {
  await operation('check', async (client) => {
    const result = await client.check(payload())
    if (active.signal.aborted) return
    checked.value = result
    links.value = Object.fromEntries(
      result.servers.filter((server) => server.origin).map((server) => [server.id, server.origin])
    )
    step.value = 2
  })
}
function back() {
  failure.value = ''
  checked.value = undefined
  if (step.value === 1) token.value = ''
  step.value--
}
async function save() {
  if (!checked.value || incomplete.value) return
  await operation('save', async (client) => {
    await client.registerStation({ ...payload(), links: links.value })
    if (active.signal.aborted) return
    token.value = ''
    message.success(tr('视频分析服务已接入'))
    emit('complete', space.value)
  })
}
async function remove() {
  await operation('remove', async (client) => {
    await client.disconnect(settings.value!.revision, force.value)
    if (active.signal.aborted) return
    token.value = ''
    message.success(tr('已解除当前空间的接入'))
    emit('complete', space.value)
  })
  askRemove.value = false
  force.value = false
}
function cancelRemoval() {
  askRemove.value = false
  force.value = false
}
function dispose() {
  active.abort()
  token.value = ''
  checked.value = undefined
  step.value = 0
  askRemove.value = false
  busy.value = ''
}
onBeforeUnmount(dispose)
onDeactivated(dispose)
onMounted(() => void load(state.scope))
onActivated(() => {
  if (active.signal.aborted) {
    active = new AbortController()
    void load(state.scope)
  }
})
</script>
<style scoped lang="less">
.manual-endpoint {
  display: grid;
  gap: 6px;
  margin: 16px 0;
}
.va-onboard {
  padding: 24px 30px;
  min-height: 540px;
}
.va-setup-content {
  max-width: 810px;
  margin: 32px auto 6px;
  min-height: 330px;
}
.va-setup-content :deep(.ant-steps) {
  margin: 0 auto 30px;
  max-width: 710px;
}
.va-setup-content p {
  margin: 10px 0;
  line-height: 1.7;
}
.va-endpoints {
  display: grid;
  gap: 12px;
  margin: 16px 0;
}
.va-service {
  font: inherit;
  color: inherit;
  cursor: pointer;
  display: flex;
  gap: 14px;
  align-items: center;
  text-align: left;
  padding: 16px;
  border-radius: 6px;
  border: 1px solid var(--va-line);
  background: transparent;
}
.va-service div {
  flex: 1;
  overflow-wrap: anywhere;
}
.va-service small {
  color: var(--va-sub);
  font-size: 13px;
  display: block;
  margin-top: 4px;
}
.va-service[aria-checked='true'] {
  border-color: var(--va-accent);
  background: #f4f9ff;
}
.va-service:disabled {
  cursor: not-allowed;
  opacity: 0.64;
}
.marker {
  display: inline-block;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  border: 1px solid #b7c2d3;
  background: white;
  flex-shrink: 0;
}
.va-service[aria-checked='true'] .marker {
  border: 5px solid var(--va-accent);
}
.va-setup-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-top: 1px solid var(--va-line);
  padding-top: 18px;
  margin-top: 25px;
}
.va-help {
  background: var(--va-tint);
  padding: 16px 18px;
  line-height: 1.8;
  margin-top: 18px;
  border-radius: 6px;
}
.va-help code {
  display: block;
  color: #234865;
  background: #e9f0f8;
  border-radius: 4px;
  overflow-wrap: anywhere;
  padding: 5px 10px;
}
.va-help summary,
.va-file {
  cursor: pointer;
  color: var(--va-accent);
}
.va-file {
  position: relative;
  overflow: hidden;
}
.va-file input {
  position: absolute;
  inset: 0;
  cursor: pointer;
  opacity: 0;
  width: 100%;
}
.va-file:focus-within {
  outline: 1px solid var(--va-accent);
}
.va-summary,
.relay {
  display: flex;
  gap: 12px;
  align-items: center;
  margin-bottom: 16px;
  flex-wrap: wrap;
  overflow-wrap: anywhere;
}
.va-summary {
  padding: 16px;
  background: var(--va-tint);
}
@media (max-width: 680px) {
  .va-onboard {
    padding: 16px;
  }
  .va-service {
    flex-wrap: wrap;
    gap: 8px;
  }
  .va-setup-content {
    margin-top: 18px;
  }
  .va-service div {
    min-width: 145px;
  }
}
</style>
