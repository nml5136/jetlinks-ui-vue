<template>
    <a-modal
        :maskClosable="false"
        width="650px"
        destroyOnClose
        open
        :title="props.data?.id ? $t('Save.index.020451-0') : $t('Save.index.020451-1')"
        @ok="handleSave"
        @cancel="handleCancel"
        :okText="$t('Save.index.020451-2')"
        :cancelText="$t('Save.index.020451-3')"
        :confirmLoading="loading"
    >
        <div style="margin-top: 10px">
            <a-form
                :layout="'vertical'"
                ref="formRef"
                :rules="rules"
                :model="modelRef"
            >
                <a-form-item :label="$t('Save.index.020451-4')" name="name">
                    <a-input
                        v-model:value="modelRef.name"
                        :placeholder="$t('Save.index.020451-5')"
                    />
                </a-form-item>
                <a-form-item :label="$t('Save.index.020451-6')" name="description">
                    <a-textarea
                        v-model:value="modelRef.description"
                        :placeholder="$t('Save.index.020451-7')"
                        showCount
                        :maxlength="200"
                        :rows="4"
                    />
                </a-form-item>
            </a-form>
        </div>
    </a-modal>
</template>

<script lang="ts" setup>
import { saveRule, modify } from '../../../api/instance';
import { onlyMessage } from '@jetlinks-web/utils';
import { useI18n } from 'vue-i18n'

import type { FormInstance } from 'ant-design-vue'
import type { FlowRow, Metadata } from '../../../api/instance'

const { t: $t } = useI18n()
const emit = defineEmits(['success', 'closeSave'])
const props = defineProps<{ data?: FlowRow }>()
const loading = ref(false)
const formRef = ref<FormInstance>()
const modelRef = reactive<Metadata>({
    name: props.data?.name || '',
    description: props.data?.description || ''
})
const rules = {
    name: [
        { required: true, whitespace: true, message: $t('Save.index.020451-5') },
        { max: 64, message: $t('Save.index.020451-8') }
    ]
}
const handleCancel = () => emit('closeSave')
const handleSave = async () => {
    if (loading.value || !formRef.value) return
    const valid = await formRef.value.validate().then(() => true, () => false)
    if (!valid) return
    loading.value = true
    try {
        const row = props.data
        const response = row
            ? await modify(row.id, { ...modelRef, controlRev: row.controlRev })
            : await saveRule({ ...modelRef })
        if (response.status === 200) {
            onlyMessage($t('Save.index.020451-9'))
            emit('closeSave')
            emit('success')
        }
    } finally {
        loading.value = false
    }
}
</script>
