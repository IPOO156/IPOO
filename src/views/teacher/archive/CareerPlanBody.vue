<script setup lang="ts">
import { ElMessage } from 'element-plus'
import { CheckCircle2, CircleDashed, Download, Flag } from 'lucide-vue-next'
import { computed } from 'vue'

import { downloadFile } from '@/shared/api/teacher-api'
import { asArray, asNumber, asRecord, asText } from '@/shared/utils/unknown'

/**
 * CareerPlanBody - 职业规划主体（目标 → 行动 → 里程碑 / 阶段反思）
 *
 * 同时服务两个入口：
 * - 教师端职业规划详情弹窗（强类型 TeacherCareerPlanDetail.goals）；
 * - 教师端审核详情（后端 ActivityService 返回的 detail.goals 原始 Map）。
 * 因此入参按 unknown 处理，在组件内统一收窄，避免两套渲染逻辑。
 */
const props = withDefaults(
  defineProps<{
    goals?: unknown[] | null
    reflections?: unknown[] | null
  }>(),
  { goals: () => [], reflections: () => [] },
)

interface NormalizedFile {
  fileId: number
  fileName: string
}

interface NormalizedMilestone {
  id: number
  title: string
  date: string
  achieved: boolean
  proofFileId: number
  proofFileName: string
}

interface NormalizedAction {
  id: number
  title: string
  desc: string
  statusLabel: string
  status: number
  dateRange: string
  completionRate: number
  files: NormalizedFile[]
  milestones: NormalizedMilestone[]
}

interface NormalizedGoal {
  id: number
  title: string
  desc: string
  targetDate: string
  status: number
  statusLabel: string
  actions: NormalizedAction[]
}

interface NormalizedReflection {
  id: number
  content: string
  createdAt: string
}

function statusOf(value: unknown): number {
  return asNumber(value, 0)
}

function statusTagType(status: number): 'info' | 'warning' | 'success' {
  if (status === 2) return 'success'
  if (status === 1) return 'warning'
  return 'info'
}

function statusLabelOf(raw: Record<string, unknown>, status: number): string {
  const label = asText(raw.statusLabel)
  if (label) return label
  return status === 2 ? '已完成' : status === 1 ? '进行中' : '未开始'
}

function normalizeGoals(value: unknown): NormalizedGoal[] {
  return asArray(value).map((item) => {
    const raw = asRecord(item)
    const status = statusOf(raw.status)
    return {
      id: asNumber(raw.id),
      title: asText(raw.goalTitle) || '未命名目标',
      desc: asText(raw.goalDesc),
      targetDate: asText(raw.targetDate),
      status,
      statusLabel: statusLabelOf(raw, status),
      actions: asArray(raw.actions).map((action) => {
        const actionRaw = asRecord(action)
        const actionStatus = statusOf(actionRaw.status)
        const start = asText(actionRaw.startDate)
        const end = asText(actionRaw.endDate)
        return {
          id: asNumber(actionRaw.id),
          title: asText(actionRaw.actionTitle) || '未命名行动',
          desc: asText(actionRaw.actionDesc),
          status: actionStatus,
          statusLabel: statusLabelOf(actionRaw, actionStatus),
          dateRange: [start, end].filter(Boolean).join(' ~ '),
          completionRate: Math.max(0, Math.min(100, asNumber(actionRaw.completionRate))),
          files: asArray(actionRaw.files).map((file) => {
            const fileRaw = asRecord(file)
            return {
              fileId: asNumber(fileRaw.fileId),
              fileName: asText(fileRaw.fileName, '附件'),
            }
          }),
          milestones: asArray(actionRaw.milestones).map((milestone) => {
            const milestoneRaw = asRecord(milestone)
            return {
              id: asNumber(milestoneRaw.id),
              title: asText(milestoneRaw.milestoneTitle) || '未命名里程碑',
              date: asText(milestoneRaw.milestoneDate),
              achieved: asNumber(milestoneRaw.isAchieved) === 1,
              proofFileId: asNumber(milestoneRaw.proofFileId),
              proofFileName: asText(milestoneRaw.proofFileName, '成果证明'),
            }
          }),
        }
      }),
    }
  })
}

function normalizeReflections(value: unknown): NormalizedReflection[] {
  return asArray(value).map((item) => {
    const raw = asRecord(item)
    return {
      id: asNumber(raw.id),
      content: asText(raw.reflectionContent),
      createdAt: asText(raw.createdAt),
    }
  })
}

const goals = computed(() => normalizeGoals(props.goals))
const reflections = computed(() => normalizeReflections(props.reflections))

async function handleDownload(fileId: number, fileName: string) {
  if (!fileId) {
    ElMessage.warning('该附件缺少文件信息，无法下载')
    return
  }
  try {
    await downloadFile(fileId, fileName)
  } catch {
    ElMessage.error('文件下载失败，请稍后重试')
  }
}
</script>

<template>
  <div v-if="goals.length || reflections.length" class="cpb">
    <div v-if="goals.length" class="cpb__section">
      <p class="cpb__section-title">目标与行动</p>
      <div v-for="goal in goals" :key="goal.id || goal.title" class="cpb__goal">
        <div class="cpb__goal-head">
          <span class="cpb__goal-title">{{ goal.title }}</span>
          <el-tag :type="statusTagType(goal.status)" size="small" effect="light">
            {{ goal.statusLabel }}
          </el-tag>
          <span v-if="goal.targetDate" class="cpb__meta">目标日期：{{ goal.targetDate }}</span>
        </div>
        <p v-if="goal.desc" class="cpb__desc">{{ goal.desc }}</p>

        <div v-if="goal.actions.length" class="cpb__actions">
          <div v-for="action in goal.actions" :key="action.id || action.title" class="cpb__action">
            <div class="cpb__action-head">
              <span class="cpb__action-title">{{ action.title }}</span>
              <el-tag :type="statusTagType(action.status)" size="small" effect="plain">
                {{ action.statusLabel }}
              </el-tag>
              <span v-if="action.dateRange" class="cpb__meta">{{ action.dateRange }}</span>
            </div>
            <p v-if="action.desc" class="cpb__desc">{{ action.desc }}</p>
            <div class="cpb__progress">
              <span class="cpb__progress-label">完成度</span>
              <el-progress :percentage="action.completionRate" :stroke-width="6" />
            </div>

            <div v-if="action.files.length" class="cpb__files">
              <span class="cpb__files-label">行动成果</span>
              <el-button
                v-for="file in action.files"
                :key="file.fileId"
                text
                type="primary"
                size="small"
                :icon="Download"
                @click="handleDownload(file.fileId, file.fileName)"
              >
                {{ file.fileName }}
              </el-button>
            </div>

            <div v-if="action.milestones.length" class="cpb__milestones">
              <div
                v-for="milestone in action.milestones"
                :key="milestone.id || milestone.title"
                class="cpb__milestone"
              >
                <component
                  :is="milestone.achieved ? CheckCircle2 : CircleDashed"
                  :size="14"
                  class="cpb__milestone-icon"
                  :class="{ 'is-achieved': milestone.achieved }"
                />
                <span class="cpb__milestone-title">{{ milestone.title }}</span>
                <span v-if="milestone.date" class="cpb__meta">{{ milestone.date }}</span>
                <el-tag :type="milestone.achieved ? 'success' : 'info'" size="small" effect="plain">
                  {{ milestone.achieved ? '已达成' : '未达成' }}
                </el-tag>
                <el-button
                  v-if="milestone.proofFileId"
                  text
                  type="primary"
                  size="small"
                  :icon="Flag"
                  @click="handleDownload(milestone.proofFileId, milestone.proofFileName)"
                >
                  成果证明
                </el-button>
              </div>
            </div>
          </div>
        </div>
        <p v-else class="cpb__empty-line">暂未添加行动</p>
      </div>
    </div>

    <div v-if="reflections.length" class="cpb__section">
      <p class="cpb__section-title">阶段反思</p>
      <div v-for="item in reflections" :key="item.id || item.createdAt" class="cpb__reflection">
        <p class="cpb__desc">{{ item.content }}</p>
        <span v-if="item.createdAt" class="cpb__meta">{{ item.createdAt }}</span>
      </div>
    </div>
  </div>
  <el-empty v-else description="这份职业规划暂未填写目标与行动" :image-size="72" />
</template>

<style scoped lang="scss">
.cpb {
  &__section + &__section {
    margin-top: $spacing-lg;
  }

  &__section-title {
    margin: 0 0 $spacing-sm;
    font-size: 13px;
    font-weight: 600;
    color: var(--el-text-color-secondary);
  }

  &__goal {
    padding: $spacing-md;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: $radius-base;

    & + & {
      margin-top: $spacing-sm;
    }
  }

  &__goal-head,
  &__action-head {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }

  &__goal-title {
    font-size: 14px;
    font-weight: 600;
    color: var(--el-text-color-primary);
  }

  &__action {
    padding: $spacing-sm $spacing-md;
    margin-top: $spacing-sm;
    background: var(--el-fill-color-lighter);
    border-radius: $radius-base;

    & + & {
      margin-top: $spacing-sm;
    }
  }

  &__action-title {
    font-size: 13px;
    font-weight: 600;
    color: var(--el-text-color-primary);
  }

  &__meta {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  &__desc {
    margin: 8px 0 0;
    font-size: 13px;
    line-height: 1.6;
    color: var(--el-text-color-regular);
    white-space: pre-wrap;
  }

  &__progress {
    display: flex;
    align-items: center;
    gap: $spacing-md;
    margin-top: $spacing-sm;
  }

  &__progress-label {
    flex-shrink: 0;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  &__files,
  &__milestones {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-top: $spacing-sm;
  }

  &__files-label {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  &__milestone {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 8px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 6px;
  }

  &__milestone-icon {
    color: var(--el-text-color-placeholder);

    &.is-achieved {
      color: var(--el-color-success);
    }
  }

  &__milestone-title {
    font-size: 12px;
    color: var(--el-text-color-regular);
  }

  &__reflection {
    padding: $spacing-sm $spacing-md;
    background: var(--el-fill-color-lighter);
    border-radius: $radius-base;

    & + & {
      margin-top: $spacing-sm;
    }
  }

  &__empty-line {
    margin: $spacing-sm 0 0;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }
}
</style>
