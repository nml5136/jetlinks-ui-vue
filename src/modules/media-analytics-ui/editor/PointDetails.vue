<template>
  <template v-if="dial">
    <div class="va-tools">
      <b>{{ tr('表盘刻度') }}</b>
      <a-checkbox v-model:checked="dial.clockwise">{{ tr('顺时针递增') }}</a-checkbox>
      <a-checkbox v-model:checked="dial.dark_needle">{{ tr('深色指针') }}</a-checkbox>
    </div>
    <div class="va-form va-gap">
      <label class="va-field">
        {{ tr('中心横坐标') }}
        <a-input-number
          v-model:value="dial.center[0]"
          :min="0"
          :max="1"
          :step="0.001"
        />
      </label>
      <label class="va-field">
        {{ tr('中心纵坐标') }}
        <a-input-number
          v-model:value="dial.center[1]"
          :min="0"
          :max="1"
          :step="0.001"
        />
      </label>
      <label class="va-field">
        {{ tr('半径与短边比') }}
        <a-input-number
          v-model:value="dial.radius"
          :min="0.15"
          :max="0.5"
          :step="0.01"
        />
      </label>
    </div>
    <div class="va-row va-gap">
      <a-radio-group
        v-model:value="tick"
        option-type="button"
        size="small"
        :options="dialModes"
      />
      <span class="va-muted">{{ tr('向右为 0°，向下为 90°，按数值递增标定') }}</span>
    </div>
    <DrawPlane
      kind="point"
      :image="image"
      :model-value="marker"
      :overlays="rays"
      @update:model-value="selectDial"
    />
    <div
      v-for="(t, i) in dial.ticks"
      :key="i"
      class="va-row va-list-line"
    >
      <a-button
        size="small"
        :type="tick === i ? 'primary' : 'default'"
        @click="tick = i"
      >
        {{ tr('刻度') }} {{ i + 1 }}
      </a-button>
      <a-input-number
        v-model:value="t[0]"
        :min="0"
        :max="359.999"
        :step="0.1"
        addon-after="°"
        style="width: 146px"
        :aria-label="tr('角度')"
      />
      <a-input-number
        v-model:value="t[1]"
        :addon-after="point.unit || undefined"
        :step="0.1"
        :aria-label="tr('刻度值')"
        style="width: 168px"
      />
      <a-button
        v-if="dial.ticks.length > 2"
        danger
        type="text"
        :aria-label="tr('删除刻度')"
        @click="removeTick(i)"
      >
        <DeleteOutlined />
      </a-button>
    </div>
    <a-button
      :disabled="dial.ticks.length >= 64"
      size="small"
      @click="addTick"
    >
      {{ tr('添加刻度') }}
    </a-button>
  </template>
  <template v-if="digits">
    <div class="va-tools">
      <strong>{{ tr('字符识别') }}</strong>
      <a-checkbox v-model:checked="digits.light_on_dark">{{ tr('暗底亮字') }}</a-checkbox>
    </div>
    <div class="va-form va-gap">
      <label class="va-field">
        {{ tr('识别方式') }}
        <a-select
          v-model:value="digits.ocr"
          allow-clear
          :placeholder="tr('七段字符')"
          :options="ocr"
        />
      </label>
      <label
        v-if="digits.ocr"
        class="va-field"
      >
        {{ tr('固定字符数') }}
        <a-input-number
          v-model:value="digits.length"
          :min="1"
          :max="16"
          :precision="0"
        />
      </label>
      <label class="va-field">
        {{ tr('小数位数') }}
        <a-input-number
          v-model:value="digits.decimals"
          :min="0"
          :max="12"
          :precision="0"
        />
      </label>
      <label class="va-field">
        {{ tr('明暗阈值') }}
        <a-input-number
          v-model:value="digits.threshold"
          :min="1"
          :max="254"
          :precision="0"
        />
      </label>
    </div>
    <template v-if="!digits.ocr">
      <div class="va-row va-gap">
        <a-radio-group
          v-model:value="boxMode"
          size="small"
          option-type="button"
          :options="boxModes"
        />
        <a-button
          size="small"
          @click="clearBox"
        >
          {{ tr('清除当前框') }}
        </a-button>
      </div>
      <DrawPlane
        :key="boxMode + digits.digits.length"
        kind="box"
        :image="image"
        :model-value="activeBox"
        :overlays="boxes"
        @update:model-value="setBox"
      />
      <div class="va-muted">{{ tr('从左到右依次框选数字，有小数时需要标出小数点。') }}</div>
      <div
        class="va-row"
        style="margin: 10px 0"
      >
        <a-tag
          v-for="(b, i) in digits.digits"
          :key="i"
          color="blue"
          closable
          @close.prevent="removeDigit(i)"
        >
          <button
            class="va-link"
            @click="boxMode = String(i)"
          >
            {{ tr('第') }} {{ i + 1 }} {{ tr('位') }}
          </button>
        </a-tag>
        <a-tag
          v-if="digits.dot"
          color="green"
        >
          {{ tr('小数点') }}
        </a-tag>
        <a-tag
          v-if="digits.sign"
          color="green"
        >
          {{ tr('符号位') }}
        </a-tag>
      </div>
    </template>
  </template>
  <template v-if="device">
    <div class="va-section">{{ tr('设备判定区域') }}</div>
    <DrawPlane
      kind="box"
      :model-value="device.area"
      :image="image"
      @update:model-value="v=>{if(device)device.area=v as Box}"
    />
    <div
      class="va-form"
      style="margin-top: 14px"
    >
      <label class="va-field">
        {{ tr('判定阈值') }}
        <a-input-number
          v-model:value="device.threshold"
          :min="1"
          :max="254"
          :precision="0"
        />
      </label>
      <label
        v-if="point.kind !== 'lamp'"
        class="va-field"
      >
        {{ tr('参考值') }}
        <a-input-number
          v-model:value="device.reference"
          :step="0.1"
        />
      </label>
      <label
        v-if="point.kind !== 'lamp'"
        class="va-field"
      >
        {{ tr('变化阈值') }}
        <a-input-number
          v-model:value="device.change"
          :min="0"
          :max="1"
          :step="0.01"
        />
      </label>
      <label
        v-if="point.kind === 'lamp'"
        class="va-field"
      >
        {{ tr('闪烁判定') }}
        <a-switch
          :checked="!!device.blink"
          @change="toggleBlink"
        />
      </label>
    </div>
    <div
      v-if="device.blink"
      class="va-form"
      style="margin-top: 10px"
    >
      <label class="va-field">
        {{ tr('最短相位（ms）') }}
        <a-input-number
          v-model:value="device.blink.min_phase_ms"
          :min="50"
          :max="30000"
        />
      </label>
      <label class="va-field">
        {{ tr('最长相位（ms）') }}
        <a-input-number
          v-model:value="device.blink.max_phase_ms"
          :min="100"
          :max="60000"
        />
      </label>
      <label class="va-field">
        {{ tr('连续周期数') }}
        <a-input-number
          v-model:value="device.blink.cycles"
          :min="2"
          :max="8"
          :precision="0"
        />
      </label>
    </div>
  </template>
  <template v-if="point.extension">
    <h3 class="va-section">{{ refKey(point.extension.plugin) }}</h3>
    <FieldsForm
      v-model:values="point.extension.params"
      :definitions="plugin?.definition.parameters || {}"
      :image="image"
    />
  </template>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { DeleteOutlined } from '@ant-design/icons-vue'
import type { Area, Box, Point, Calibration, Placement } from '../api/types'
import { useWorkspace } from '../workspace'
import { tr, refKey } from '../format'
import { unit, corners } from './geometry'
import { labelOptions } from './graph'
import DrawPlane from './DrawPlane.vue'
import FieldsForm from './FieldsForm.vue'
const props = defineProps<{ point: Calibration; image?: string; models?: Placement[] }>()
const { state } = useWorkspace()
const tick = ref(-1)
const boxMode = ref('new')
const plugin = computed(() =>
  state.assets.find((a) => a.kind === 'plugin' && refKey(a) === refKey(props.point.extension?.plugin))
)
const dial = computed(() => props.point.analog)
const digits = computed(() => props.point.digital)
const device = computed(() => props.point.device)
const dialModes = computed(() => [
  { label: tr('指针中心'), value: -1 },
  ...(dial.value?.ticks || []).map((a, i) => ({ label: tr('刻度') + ' ' + (i + 1), value: i }))
])
const ocr = computed(() => labelOptions(props.models?.filter((m) => m.mode === 'field') || []))
const boxModes = computed(() => [
  { label: tr('新增字符'), value: 'new' },
  { label: tr('小数点'), value: 'dot' },
  { label: tr('符号位'), value: 'sign' }
])
const rays = computed<Area[]>(() => {
  const a = dial.value,
    { width, height } = props.point
  if (!a || !width || !height) return []
  const len = a.radius * Math.min(width, height)
  return a.ticks.map(([angle]) => {
    const x = (angle * Math.PI) / 180
    return [
      a.center,
      [unit(a.center[0] + (len * Math.cos(x)) / width), unit(a.center[1] + (len * Math.sin(x)) / height)]
    ]
  })
})
const marker = computed(() => (tick.value < 0 ? dial.value?.center : rays.value[tick.value]?.[1]))
function selectDial(v: Area | Point | Box) {
  const a = dial.value
  if (!a || v.length !== 2) return
  const [x, y] = v as Point
  if (tick.value < 0) {
    a.center = [x, y]
    return
  }
  const angle = Math.atan2((y - a.center[1]) * props.point.height, (x - a.center[0]) * props.point.width)
  a.ticks[tick.value][0] = Number((((angle * 180) / Math.PI + 360) % 360).toFixed(3)) % 360
}
function removeTick(index: number) {
  dial.value?.ticks.splice(index, 1)
  tick.value = -1
}

function removeDigit(index: number) {
  digits.value?.digits.splice(index, 1)
  boxMode.value = 'new'
}

function addTick() {
  const a = dial.value
  if (!a) return
  const prev = a.ticks.at(-1)!
  a.ticks.push([(prev[0] + (a.clockwise ? 10 : 350)) % 360, prev[1] + 1])
  tick.value = a.ticks.length - 1
}
const activeBox = computed(() => {
  const k = boxMode.value,
    d = digits.value
  if (!d) return
  return k === 'dot' || k === 'sign' ? d[k] : d.digits[Number(k)]
})
const boxes = computed(() => {
  const d = digits.value
  return d ? [...d.digits, d.sign, d.dot].filter((b): b is Box => !!b && b !== activeBox.value).map(corners) : []
})
function clearBox() {
  const k = boxMode.value,
    d = digits.value
  if (!d) return
  if (k === 'dot' || k === 'sign') delete d[k]
  else if (k === 'new') d.digits.pop()
  else {
    d.digits.splice(Number(k), 1)
    boxMode.value = 'new'
  }
}
function setBox(box: Area | Box | Point) {
  const k = boxMode.value,
    d = digits.value
  if (!d) return
  if (box.length !== 4) {
    clearBox()
    return
  }
  if (k === 'dot' || k === 'sign') d[k] = box as Box
  else if (k === 'new') {
    if (d.digits.length < 16) d.digits.push(box as Box)
  } else d.digits[Number(k)] = box as Box
}
function toggleBlink(on: unknown) {
  if (device.value)
    device.value.blink = on ? { min_phase_ms: 300, max_phase_ms: 1500, cycles: 2, jitter: 0.35 } : undefined
}
</script>
