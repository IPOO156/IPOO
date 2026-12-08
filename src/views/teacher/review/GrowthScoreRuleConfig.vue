<script setup lang="ts">
/**
 * GrowthScoreRuleConfig - 成长事件计分规则（指标体系 → 成长计分规则页签）
 *
 * 对接 /admin/growth-source-score-rules（列表 / 新增 / 更新 / 删除）。
 * 每种来源记录类型仅一条规则；abilities 为该类事件对各能力维度的得分贡献（0-100），
 * 维度编码必须来自已启用的能力维度（后端校验）。
 */
import type {
  AbilityDimensionItem,
  GrowthScoreRule,
  GrowthScoreRuleAbility,
} from '@/shared/types/teacher'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus, RefreshCw, Trash2 } from 'lucide-vue-next'
import { computed, onMounted, reactive, ref } from 'vue'
import {
  createGrowthScoreRule,
  deleteGrowthScoreRule,
  listAbilityDimensions,
  listGrowthScoreRules,
  updateGrowthScoreRule,
} from '@/shared/api/teacher-api'
import { useFirstLoadStagger } from '@/shared/composables/useFirstLoadStagger'
import { formatDateTime } from '@/shared/utils/time'

/** 来源记录类型（与后端 GrowthSourceTypeEnum 的 code / label 一致） */
const SOURCE_TYPE_OPTIONS = [
  { value: 'archives', label: '学生档案' },
  { value: 'award_applications', label: '奖项申报' },
  { value: 'award_competition_stars', label: '竞赛星级' },
  { value: 'semester_gpa_summaries', label: '学期GPA汇总' },
  { value: 'gpa_records', label: 'GPA记录' },
  { value: 'career_plans', label: '职业规划' },
  { value: 'career_plan_feedbacks', label: '职业规划反馈' },
  { value: 'weakness_analyses', label: '短板分析' },
  { value: 'improvement_suggestions', label: '改进建议' },
  { value: 'portrait_evaluation_scores', label: '画像评分' },
  { value: 'archive_competitions', label: '竞赛经历' },
  { value: 'archive_social_practices', label: '社会实践' },
  { value: 'archive_internships', label: '实习经历' },
  { value: 'archive_organizations', label: '组织任职' },
]

const loading = ref(false)
const list = ref<GrowthScoreRule[]>([])
const staggerActive = useFirstLoadStagger(() => list.value.length)

const dimensions = ref<AbilityDimensionItem[]>([])
const saving = ref(false)
const deletingId = ref<number | null>(null)

const dialogVisible = ref(false)
const isEdit = ref(false)
const editingId = ref<number | null>(null)
const form = reactive({
  sourceType: '',
  abilities: [] as GrowthScoreRuleAbility[],
  remark: '',
})

/** 已被其他规则占用的来源类型：创建时不可再选（后端一类型一条），编辑时排除自身 */
const usedSourceTypes = computed(() =>
  list.value.filter((row) => row.id !== editingId.value).map((row) => row.sourceType),
)

/** 启用中的能力维度才可作为新得分项；已禁用维度仅用于回显历史规则 */
const enabledDimensions = computed(() => dimensions.value.filter((d) => d.status === 1))

function dimensionName(code: string): string {
  return dimensions.value.find((d) => d.dimensionCode === code)?.dimensionName ?? code
}

async function load() {
  loading.value = true
  try {
    list.value = await listGrowthScoreRules()
  } catch {
    list.value = []
  } finally {
    loading.value = false
  }
}

async function loadDimensions() {
  try {
    dimensions.value = await listAbilityDimensions()
  } catch {
    dimensions.value = []
  }
}

function resetForm() {
  form.sourceType = ''
  form.abilities = []
  form.remark = ''
}

function openCreate() {
  isEdit.value = false
  editingId.value = null
  resetForm()
  dialogVisible.value = true
}

function openEdit(row: GrowthScoreRule) {
  isEdit.value = true
  editingId.value = row.id
  form.sourceType = row.sourceType
  form.abilities = row.abilities.map((item) => ({
    dimensionCode: item.dimensionCode,
    score: Number(item.score),
  }))
  form.remark = row.remark ?? ''
  dialogVisible.value = true
}

function addAbility() {
  form.abilities.push({ dimensionCode: '', score: 0 })
}

function removeAbility(index: number) {
  form.abilities.splice(index, 1)
}

async function handleSave() {
  if (!form.sourceType) {
    ElMessage.warning('请选择来源记录类型')
    return
  }
  if (!form.abilities.length) {
    ElMessage.warning('请至少添加一个能力维度得分项')
    return
  }
  const seen = new Set<string>()
  for (const item of form.abilities) {
    if (!item.dimensionCode) {
      ElMessage.warning('请为每个得分项选择能力维度')
      return
    }
    if (seen.has(item.dimensionCode)) {
      ElMessage.warning(`能力维度「${dimensionName(item.dimensionCode)}」重复，请合并后再保存`)
      return
    }
    seen.add(item.dimensionCode)
    if (item.score == null || item.score < 0 || item.score > 100) {
      ElMessage.warning('能力得分需在 0-100 之间')
      return
    }
  }
  const payload = {
    sourceType: form.sourceType,
    abilities: form.abilities.map((item) => ({
      dimensionCode: item.dimensionCode,
      score: Number(item.score),
    })),
    remark: form.remark.trim() || undefined,
  }
  saving.value = true
  try {
    if (isEdit.value && editingId.value != null) {
      await updateGrowthScoreRule(editingId.value, payload)
      ElMessage.success('更新成功')
    } else {
      await createGrowthScoreRule(payload)
      ElMessage.success('创建成功')
    }
    dialogVisible.value = false
    void load()
  } catch {
    /* 拦截器已提示 */
  } finally {
    saving.value = false
  }
}

async function handleDelete(row: GrowthScoreRule) {
  try {
    await ElMessageBox.confirm(
      `确定删除「${row.sourceTypeLabel || row.sourceType}」的计分规则吗？删除后该类事件不再产生能力得分。`,
      '提示',
      { type: 'warning' },
    )
  } catch {
    return
  }
  deletingId.value = row.id
  try {
    await deleteGrowthScoreRule(row.id)
    ElMessage.success('删除成功')
    void load()
  } catch {
    /* 拦截器已提示 */
  } finally {
    deletingId.value = null
  }
}

function abilitiesText(row: GrowthScoreRule): string {
  return row.abilities
    .map((item) => `${dimensionName(item.dimensionCode)} +${item.score}`)
    .join('，')
}

onMounted(() => {
  void loadDimensions()
  void load()
})
</script>

<template>
  <div class="mc-page" :class="{ 'is-stagger-armed': staggerActive }">
    <div class="mc-page-head">
      <div class="mc-page-head__left">
        <h2 class="mc-page-head__title">成长计分规则</h2>
        <p class="mc-page-head__desc">
          按来源记录类型配置能力维度得分：学生新增或修改成长事件时，系统按规则自动生成能力得分，
          学生无需自填分数。每种来源类型仅允许一条规则。
        </p>
      </div>
      <div class="mc-page-head__actions">
        <el-button :icon="RefreshCw" :loading="loading" @click="load">刷新</el-button>
        <el-button type="primary" :icon="Plus" @click="openCreate">新增规则</el-button>
      </div>
    </div>

    <div class="mc-card">
      <div class="mc-card__body">
        <el-table v-loading="loading" class="u-w-full" :data="list" stripe>
          <el-table-column label="来源记录类型" min-width="160">
            <template #default="{ row }">
              {{ row.sourceTypeLabel || row.sourceType }}
            </template>
          </el-table-column>
          <el-table-column label="维度得分" min-width="260" show-overflow-tooltip>
            <template #default="{ row }">
              {{ abilitiesText(row as GrowthScoreRule) || '-' }}
            </template>
          </el-table-column>
          <el-table-column label="备注" min-width="160" show-overflow-tooltip>
            <template #default="{ row }">{{ row.remark || '-' }}</template>
          </el-table-column>
          <el-table-column label="更新时间" width="150">
            <template #default="{ row }">{{ formatDateTime(row.updatedAt) }}</template>
          </el-table-column>
          <el-table-column label="操作" width="140" align="center" fixed="right">
            <template #default="{ row }">
              <el-button text type="primary" size="small" @click="openEdit(row as GrowthScoreRule)">
                编辑
              </el-button>
              <el-button
                text
                type="danger"
                size="small"
                :loading="deletingId === (row as GrowthScoreRule).id"
                :disabled="deletingId !== null"
                @click="handleDelete(row as GrowthScoreRule)"
              >
                删除
              </el-button>
            </template>
          </el-table-column>
          <template #empty>
            <el-empty
              description="暂无计分规则，新增后学生成长事件才会产生能力得分"
              :image-size="72"
            />
          </template>
        </el-table>
      </div>
    </div>

    <el-dialog
      v-model="dialogVisible"
      :title="isEdit ? '编辑计分规则' : '新增计分规则'"
      width="620px"
    >
      <el-form label-width="110px">
        <el-form-item label="来源记录类型" required>
          <el-select
            v-model="form.sourceType"
            class="u-w-full"
            :disabled="isEdit"
            placeholder="选择来源记录类型"
          >
            <el-option
              v-for="opt in SOURCE_TYPE_OPTIONS"
              :key="opt.value"
              :label="opt.label"
              :value="opt.value"
              :disabled="usedSourceTypes.includes(opt.value)"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="维度得分" required>
          <div class="growth-rule__abilities">
            <div
              v-for="(item, index) in form.abilities"
              :key="index"
              class="growth-rule__ability-row"
            >
              <el-select
                v-model="item.dimensionCode"
                class="growth-rule__dimension"
                placeholder="选择能力维度"
              >
                <el-option
                  v-for="dim in enabledDimensions"
                  :key="dim.dimensionCode"
                  :label="dim.dimensionName"
                  :value="dim.dimensionCode"
                />
              </el-select>
              <el-input-number
                v-model="item.score"
                class="growth-rule__score"
                :min="0"
                :max="100"
                :precision="2"
                controls-position="right"
              />
              <el-button
                text
                type="danger"
                :icon="Trash2"
                :disabled="form.abilities.length <= 1"
                @click="removeAbility(index)"
              />
            </div>
            <el-button text type="primary" :icon="Plus" @click="addAbility">添加维度</el-button>
          </div>
        </el-form-item>
        <el-form-item label="备注">
          <el-input
            v-model="form.remark"
            type="textarea"
            :rows="2"
            maxlength="255"
            show-word-limit
            placeholder="可选，如说明该规则的适用场景"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="saving" @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" :disabled="saving" @click="handleSave">
          保存
        </el-button>
      </template>
    </el-dialog>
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

.growth-rule {
  &__abilities {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  &__ability-row {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  &__dimension {
    flex: 1;
  }

  &__score {
    width: 130px;
  }
}
</style>
