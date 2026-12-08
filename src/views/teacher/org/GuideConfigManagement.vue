<script setup lang="ts">
/**
 * GuideConfigManagement - 评选说明配置（系统设置 → 评选说明页签）
 *
 * 对接 /admin/guide-configs（按档案类型 / 奖项类型维护评选说明）。
 * 列表会补齐枚举中尚未配置的类型（id 为 null），保存时后端按 kind + type 自动新增。
 * 局部更新语义：内容 / 申报说明传空串、要求 / 注意事项传空数组表示清空。
 */
import type {
  GuideConfigItem,
  GuideConfigUpdatePayload,
  GuideRequirementItem,
} from '@/shared/types/teacher'
import { ElMessage } from 'element-plus'
import { Plus, RefreshCw, Search, Trash2 } from 'lucide-vue-next'
import { computed, onMounted, reactive, ref } from 'vue'
import { listGuideConfigs, updateGuideConfig } from '@/shared/api/teacher-api'
import { useFirstLoadStagger } from '@/shared/composables/useFirstLoadStagger'
import { formatDateTime } from '@/shared/utils/time'

type GuideKind = 'archive' | 'award'

const kind = ref<GuideKind>('archive')
const keyword = ref('')
const statusFilter = ref<number | undefined>(undefined)
const loading = ref(false)
const list = ref<GuideConfigItem[]>([])
const staggerActive = useFirstLoadStagger(() => list.value.length)

const drawerVisible = ref(false)
const saving = ref(false)
const editing = ref<GuideConfigItem | null>(null)
const form = reactive({
  typeName: '',
  content: '',
  applyDesc: '',
  icon: '',
  sort: 0,
  status: 1,
  requirements: [] as GuideRequirementItem[],
  notes: [] as string[],
})

const kindLabel = computed(() => (kind.value === 'archive' ? '档案类型' : '奖项类型'))
const filteredList = computed(() =>
  list.value.filter((row) => {
    if (statusFilter.value != null && row.status !== statusFilter.value) return false
    if (!keyword.value.trim()) return true
    const word = keyword.value.trim().toLowerCase()
    return (
      row.type.toLowerCase().includes(word) || (row.typeLabel ?? '').toLowerCase().includes(word)
    )
  }),
)

async function load() {
  loading.value = true
  try {
    const res = await listGuideConfigs({ kind: kind.value })
    list.value = res.list
  } catch {
    list.value = []
  } finally {
    loading.value = false
  }
}

function handleKindChange() {
  keyword.value = ''
  statusFilter.value = undefined
  void load()
}

function openEdit(row: GuideConfigItem) {
  editing.value = row
  form.typeName = row.typeLabel ?? ''
  form.content = row.content ?? ''
  form.applyDesc = row.applyDesc ?? ''
  form.icon = row.icon ?? ''
  form.sort = row.sort ?? 0
  form.status = row.status ?? 1
  form.requirements = (row.requirements ?? []).map((item) => ({ ...item }))
  form.notes = [...(row.notes ?? [])]
  drawerVisible.value = true
}

function addRequirement() {
  form.requirements.push({ field: '', label: '', required: true, description: '' })
}

function removeRequirement(index: number) {
  form.requirements.splice(index, 1)
}

function addNote() {
  form.notes.push('')
}

function removeNote(index: number) {
  form.notes.splice(index, 1)
}

async function handleSave() {
  const row = editing.value
  if (!row) return
  if (!form.typeName.trim()) {
    ElMessage.warning('请填写类型中文名')
    return
  }
  for (const item of form.requirements) {
    if (!item.field.trim() || !item.label.trim()) {
      ElMessage.warning('评选要求需填写字段名与中文名')
      return
    }
  }
  const payload: GuideConfigUpdatePayload = {
    typeName: form.typeName.trim(),
    content: form.content,
    applyDesc: form.applyDesc,
    icon: form.icon.trim() || undefined,
    sort: Number(form.sort) || 0,
    status: form.status,
    requirements: form.requirements.map((item) => ({
      field: item.field.trim(),
      label: item.label.trim(),
      required: Boolean(item.required),
      description: item.description?.trim() || undefined,
    })),
    notes: form.notes.map((note) => note.trim()).filter(Boolean),
  }
  saving.value = true
  try {
    await updateGuideConfig(kind.value, row.type, payload)
    ElMessage.success('保存成功')
    drawerVisible.value = false
    void load()
  } catch {
    /* 拦截器已提示 */
  } finally {
    saving.value = false
  }
}

function statusTagType(status: number | null): 'success' | 'info' {
  return status === 1 ? 'success' : 'info'
}

onMounted(() => void load())
</script>

<template>
  <div class="mc-page" :class="{ 'is-stagger-armed': staggerActive }">
    <div class="mc-page-head">
      <div class="mc-page-head__left">
        <h2 class="mc-page-head__title">评选说明</h2>
        <p class="mc-page-head__desc">
          按档案类型与奖项类型维护评选说明正文、必填要求与注意事项，学生端申报弹窗按此展示；
          未配置的类型会以空白项列出，保存后自动生成配置。
        </p>
      </div>
      <div class="mc-page-head__actions">
        <el-button :icon="RefreshCw" :loading="loading" @click="load">刷新</el-button>
      </div>
    </div>

    <div class="mc-filter-bar">
      <el-form inline @submit.prevent>
        <el-form-item label="配置类别">
          <el-radio-group v-model="kind" @change="handleKindChange">
            <el-radio-button value="archive">档案类型</el-radio-button>
            <el-radio-button value="award">奖项类型</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="状态">
          <el-select v-model="statusFilter" class="u-w-140" placeholder="全部状态" clearable>
            <el-option label="启用" :value="1" />
            <el-option label="禁用" :value="0" />
          </el-select>
        </el-form-item>
        <el-form-item label="关键词">
          <el-input
            v-model="keyword"
            class="u-w-200"
            placeholder="类型名称 / 编码"
            :prefix-icon="Search"
            clearable
          />
        </el-form-item>
      </el-form>
    </div>

    <div class="mc-card">
      <div class="mc-card__head">
        <span class="mc-card__title">{{ kindLabel }}评选说明</span>
        <span class="guide-config__total">共 {{ filteredList.length }} 项</span>
      </div>
      <div class="mc-card__body">
        <el-table v-loading="loading" class="u-w-full" :data="filteredList" stripe>
          <el-table-column label="类型名称" min-width="140">
            <template #default="{ row }">{{ row.typeLabel || row.type }}</template>
          </el-table-column>
          <el-table-column label="类型编码" min-width="140">
            <template #default="{ row }">{{ row.type }}</template>
          </el-table-column>
          <el-table-column label="评选要求" width="110" align="center">
            <template #default="{ row }">{{ row.requirements?.length ?? 0 }} 项</template>
          </el-table-column>
          <el-table-column label="注意事项" width="110" align="center">
            <template #default="{ row }">{{ row.notes?.length ?? 0 }} 条</template>
          </el-table-column>
          <el-table-column label="状态" width="90" align="center">
            <template #default="{ row }">
              <el-tag v-if="row.id != null" :type="statusTagType(row.status)" size="small">
                {{ row.statusLabel ?? (row.status === 1 ? '启用' : '禁用') }}
              </el-tag>
              <span v-else class="guide-config__unset">未配置</span>
            </template>
          </el-table-column>
          <el-table-column label="更新时间" width="170">
            <template #default="{ row }">{{ formatDateTime(row.updatedAt) }}</template>
          </el-table-column>
          <el-table-column label="操作" width="100" align="center" fixed="right">
            <template #default="{ row }">
              <el-button text type="primary" size="small" @click="openEdit(row as GuideConfigItem)">
                {{ row.id == null ? '配置' : '编辑' }}
              </el-button>
            </template>
          </el-table-column>
          <template #empty>
            <el-empty description="暂无评选说明类型" :image-size="72" />
          </template>
        </el-table>
      </div>
    </div>

    <el-drawer
      v-model="drawerVisible"
      :title="editing ? `${editing.typeLabel} · 评选说明` : '评选说明'"
      size="640px"
    >
      <el-form label-width="96px" class="guide-config__form">
        <el-form-item label="类型名称" required>
          <el-input v-model="form.typeName" maxlength="50" show-word-limit />
        </el-form-item>
        <el-form-item label="评选说明">
          <el-input
            v-model="form.content"
            type="textarea"
            :rows="5"
            placeholder="评选说明正文，学生端评选说明弹窗展示"
          />
        </el-form-item>
        <el-form-item label="申报说明">
          <el-input
            v-model="form.applyDesc"
            type="textarea"
            :rows="2"
            placeholder="申报入口处的说明文字（可空）"
          />
        </el-form-item>

        <el-form-item label="评选要求">
          <div class="guide-config__editor">
            <div
              v-for="(item, index) in form.requirements"
              :key="index"
              class="guide-config__requirement"
            >
              <el-input v-model="item.field" class="guide-config__field" placeholder="字段名" />
              <el-input v-model="item.label" class="guide-config__field" placeholder="中文名" />
              <el-checkbox v-model="item.required">必填</el-checkbox>
              <el-button text type="danger" :icon="Trash2" @click="removeRequirement(index)" />
            </div>
            <el-button text type="primary" :icon="Plus" @click="addRequirement">
              添加要求项
            </el-button>
          </div>
        </el-form-item>

        <el-form-item label="注意事项">
          <div class="guide-config__editor">
            <div v-for="(_, index) in form.notes" :key="index" class="guide-config__note">
              <el-input v-model="form.notes[index]" maxlength="255" placeholder="一条注意事项" />
              <el-button text type="danger" :icon="Trash2" @click="removeNote(index)" />
            </div>
            <el-button text type="primary" :icon="Plus" @click="addNote">添加注意事项</el-button>
          </div>
        </el-form-item>

        <el-form-item label="图标类名">
          <el-input v-model="form.icon" placeholder="可选，如 el-icon-trophy" maxlength="100" />
        </el-form-item>
        <el-form-item label="排序">
          <el-input-number v-model="form.sort" :min="0" />
        </el-form-item>
        <el-form-item label="状态">
          <el-switch
            v-model="form.status"
            :active-value="1"
            :inactive-value="0"
            active-text="启用"
            inactive-text="禁用"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="saving" @click="drawerVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" :disabled="saving" @click="handleSave">
          保存
        </el-button>
      </template>
    </el-drawer>
  </div>
</template>

<style scoped lang="scss">
.is-stagger-armed {
  :deep(.el-table) {
    --mc-row-duration: 0.32s;
    --mc-row-delay: 0.04s;
    --mc-row-offset: 60px;
    --mc-row-easing: #{$ease-out-cubic};
  }

  @include table-row-staggered(20);
}

.guide-config {
  &__total {
    font-size: 13px;
    color: var(--el-text-color-secondary);
  }

  &__unset {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  &__form {
    padding-right: 8px;
  }

  &__editor {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  &__requirement {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  &__field {
    flex: 1;
    min-width: 0;
  }

  &__note {
    display: flex;
    align-items: center;
    gap: 8px;
  }
}
</style>
