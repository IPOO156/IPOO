<script setup lang="ts">
/**
 * AutoAuditConfig - 自动审核配置（管理端）
 *
 * 接口：GET / PUT /admin/auto-audit-config（文档 6.11 / 6.12）
 * - 总开关 enabled + 勾选免审的申报类型，保存为全量覆盖
 * - 学校未保存过配置时后端返回 enabled=0、items=[]，options 仍是全量可选项
 */
import type {
  AutoAuditBusinessType,
  AutoAuditConfig,
  AutoAuditTypeItem,
} from '@/shared/api/teacher-auto-audit'
import { ElMessage } from 'element-plus'
import { computed, onMounted, ref } from 'vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import { getAutoAuditConfig, saveAutoAuditConfig } from '@/shared/api/teacher-auto-audit'

const loading = ref(false)
const saving = ref(false)
const enabled = ref(false)
const options = ref<AutoAuditTypeItem[]>([])
/** 勾选值：businessType:businessSubType（CareerPlan 无子类型，后半段为空） */
const selectedKeys = ref<string[]>([])

/** 申报类型唯一键：同一 businessType 下 businessSubType 唯一，CareerPlan 为 null */
function typeKey(item: Pick<AutoAuditTypeItem, 'businessType' | 'businessSubType'>): string {
  return `${item.businessType}:${item.businessSubType ?? ''}`
}

/** 按 businessType 聚合展示，标题用后端给的 businessTypeLabel */
const groups = computed(() => {
  const map = new Map<AutoAuditBusinessType, { label: string; items: AutoAuditTypeItem[] }>()
  for (const opt of options.value) {
    const group = map.get(opt.businessType)
    if (group) group.items.push(opt)
    else map.set(opt.businessType, { label: opt.businessTypeLabel, items: [opt] })
  }
  return [...map.values()]
})

function applyConfig(cfg: AutoAuditConfig | undefined) {
  const list = Array.isArray(cfg?.options) ? cfg.options : []
  options.value = list
  // options.selected 已由后端标注，直接据此回显，避免 items 与 options 两份数据不一致
  selectedKeys.value = list.filter((o) => o.selected).map(typeKey)
  enabled.value = cfg?.enabled === 1
}

async function load() {
  loading.value = true
  try {
    applyConfig(await getAutoAuditConfig())
  } catch {
    options.value = []
    selectedKeys.value = []
  } finally {
    loading.value = false
  }
}

async function handleSave() {
  // 与后端 10002 同口径：开启自动审核时至少选择一个申报类型
  if (enabled.value && selectedKeys.value.length === 0) {
    ElMessage.warning('开启自动审核时至少选择一个申报类型')
    return
  }
  const byKey = new Map(options.value.map((o) => [typeKey(o), o]))
  const items = selectedKeys.value
    .map((key) => byKey.get(key))
    .filter((o): o is AutoAuditTypeItem => !!o)
    .map((o) => ({ businessType: o.businessType, businessSubType: o.businessSubType }))

  saving.value = true
  try {
    // 保存返回同结构，直接用后端结果回显，保证与落库结果一致
    applyConfig(await saveAutoAuditConfig({ enabled: enabled.value ? 1 : 0, items }))
    ElMessage.success('自动审核配置已保存，对后续提交即时生效')
  } catch {
    /* 业务错误已由响应拦截器提示 */
  } finally {
    saving.value = false
  }
}

onMounted(load)
</script>

<template>
  <div class="mc-card">
    <div class="mc-card__head">
      <span class="mc-card__title">自动审核</span>
    </div>
    <div v-loading="loading" class="mc-card__body">
      <div class="auto-audit__switch">
        <div class="auto-audit__switch-info">
          <p class="auto-audit__switch-name">自动审核总开关</p>
          <p class="auto-audit__switch-desc">
            开启后，下方勾选的申报类型在学生提交时自动通过，不再进入待审核列表。只影响开启后新提交的记录，已生成的待办不会回溯。
          </p>
        </div>
        <el-switch v-model="enabled" :disabled="saving" />
      </div>

      <el-divider />

      <div class="auto-audit__types">
        <p class="auto-audit__types-title">免审申报类型</p>
        <p class="auto-audit__types-desc">
          勾选的类型提交后免审核，未勾选的仍走人工审核；关闭总开关不会清空已勾选项。
        </p>

        <div v-for="group in groups" :key="group.label" class="auto-audit__group">
          <p class="auto-audit__group-label">{{ group.label }}</p>
          <el-checkbox-group v-model="selectedKeys" :disabled="!enabled || saving">
            <el-checkbox
              v-for="item in group.items"
              :key="typeKey(item)"
              :value="typeKey(item)"
              class="auto-audit__option"
            >
              {{ item.typeLabel }}
            </el-checkbox>
          </el-checkbox-group>
        </div>

        <EmptyState v-if="!loading && !groups.length" text="暂无可配置的申报类型" compact />
      </div>

      <div class="auto-audit__actions">
        <el-button type="primary" :loading="saving" @click="handleSave">保存配置</el-button>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.auto-audit {
  &__switch {
    display: flex;
    align-items: flex-start;
    gap: $spacing-lg;
    justify-content: space-between;
  }

  &__switch-info {
    min-width: 0;
  }

  &__switch-name {
    margin: 0 0 $spacing-xs;
    font-size: $font-size-base;
    font-weight: 600;
    color: var(--el-text-color-primary);
  }

  &__switch-desc,
  &__types-desc {
    margin: 0;
    font-size: $font-size-sm;
    line-height: 1.6;
    color: var(--el-text-color-secondary);
  }

  &__types-title {
    margin: 0 0 $spacing-xs;
    font-size: $font-size-base;
    font-weight: 600;
    color: var(--el-text-color-primary);
  }

  &__group {
    margin-top: $spacing-lg;
  }

  &__group-label {
    margin: 0 0 $spacing-sm;
    font-size: $font-size-sm;
    font-weight: 600;
    color: var(--el-text-color-regular);
  }

  &__option {
    margin-right: $spacing-lg;
  }

  &__actions {
    display: flex;
    justify-content: flex-end;
    margin-top: $spacing-xl;
  }
}

@media (max-width: 768px) {
  .auto-audit {
    &__switch {
      align-items: center;
    }

    &__option {
      margin-right: $spacing-md;
    }
  }
}
</style>
