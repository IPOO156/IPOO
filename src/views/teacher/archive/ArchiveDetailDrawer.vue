<script setup lang="ts">
import type { ArchiveAdminDetail } from '@/shared/types/teacher'
import { ElMessage } from 'element-plus'
import { Download, ExternalLink, FileText, ImageIcon } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { downloadFile, getFilePreview } from '@/shared/api/teacher-api'
import { buildArchiveDetailEntries, formatArchiveValue } from '@/shared/utils/archiveDetailDisplay'
import { formatDateTime } from '@/shared/utils/time'
import { statusLabel, statusTagType } from './archiveStatus'

interface Props {
  modelValue: boolean
  loading: boolean
  detail: ArchiveAdminDetail | null
}

const props = defineProps<Props>()

const emit = defineEmits<{
  (e: 'update:modelValue', v: boolean): void
  (e: 'closed'): void
}>()

const visible = computed({
  get: () => props.modelValue,
  set: (v: boolean) => emit('update:modelValue', v),
})

const detailEntries = computed(() =>
  // 佐证材料单独渲染为可预览/下载的文件卡片，不再混在扩展字段里显示文件名文本
  buildArchiveDetailEntries(props.detail?.details, ['proofFiles']),
)

interface ProofFileItem {
  fileId: number
  fileName: string
  fileUrl: string | null
}

const proofFiles = computed<ProofFileItem[]>(() => {
  const raw = props.detail?.details?.proofFiles
  if (!Array.isArray(raw)) return []
  return raw
    .map((item) => {
      const file = (item ?? {}) as Record<string, unknown>
      return {
        fileId: Number(file.fileId ?? 0),
        fileName: String(file.fileName ?? '佐证材料'),
        fileUrl: file.fileUrl == null ? null : String(file.fileUrl),
      }
    })
    .filter((file) => file.fileId > 0)
})

/** 预览弹窗 */
const previewVisible = ref(false)
const previewName = ref('')
const previewUrl = ref('')
const previewLoading = ref(false)

function isImage(name: string): boolean {
  return /\.(?:jpg|jpeg|png|gif|webp|svg|bmp)$/i.test(name)
}

async function previewFile(file: ProofFileItem) {
  previewVisible.value = true
  previewName.value = file.fileName
  previewUrl.value = file.fileUrl ?? ''
  if (previewUrl.value) return
  previewLoading.value = true
  try {
    const res = await getFilePreview(file.fileId)
    previewUrl.value = res.previewUrl ?? res.fileUrl
  } catch {
    previewUrl.value = ''
  } finally {
    previewLoading.value = false
  }
}

async function downloadProofFile(file: ProofFileItem) {
  try {
    await downloadFile(file.fileId, file.fileName)
  } catch {
    ElMessage.error('文件下载失败，请稍后重试')
  }
}
</script>

<template>
  <!-- 详情抽屉 -->
  <el-drawer
    v-model="visible"
    title="档案详情"
    size="56%"
    :destroy-on-close="true"
    class="archive-view__drawer"
    @closed="emit('closed')"
  >
    <div v-loading="loading" class="archive-view__drawer-body">
      <template v-if="detail">
        <!-- 顶部摘要 -->
        <div class="archive-view__drawer-hero">
          <div class="archive-view__drawer-hero-meta">
            <span class="archive-view__drawer-type">{{ detail.archiveTypeName }}</span>
            <el-tag :type="statusTagType(detail.status)" size="small" effect="light">
              {{ detail.statusLabel ?? statusLabel(detail.status) }}
            </el-tag>
          </div>
          <h3 class="archive-view__drawer-title">{{ detail.title }}</h3>
          <div class="archive-view__drawer-hero-line">
            <span>{{ detail.student?.name ?? '-' }}</span>
            <span class="archive-view__drawer-dot">·</span>
            <span class="mc-num">{{ detail.student?.studentNo ?? '-' }}</span>
            <span
              v-if="
                detail.student?.collegeName ||
                detail.student?.majorName ||
                detail.student?.className
              "
              class="archive-view__drawer-dot"
              >·</span
            >
            <span
              v-if="
                detail.student?.collegeName ||
                detail.student?.majorName ||
                detail.student?.className
              "
            >
              {{
                [detail.student?.collegeName, detail.student?.majorName, detail.student?.className]
                  .filter(Boolean)
                  .join(' / ')
              }}
            </span>
          </div>
        </div>

        <!-- 基本信息 -->
        <section class="archive-view__drawer-section">
          <p class="archive-view__drawer-section-title">基本信息</p>
          <el-descriptions :column="2" border size="small" class="archive-view__drawer-desc">
            <el-descriptions-item label="学期">{{
              detail.semesterName ?? '-'
            }}</el-descriptions-item>
            <el-descriptions-item label="获得时间">{{
              detail.obtainedAt ? formatDateTime(detail.obtainedAt) : '-'
            }}</el-descriptions-item>
            <el-descriptions-item label="提交时间">{{
              detail.submittedAt ? formatDateTime(detail.submittedAt) : '-'
            }}</el-descriptions-item>
            <el-descriptions-item label="审核人">{{
              detail.auditorName ?? '-'
            }}</el-descriptions-item>
            <el-descriptions-item v-if="detail.rejectedReason" label="退回原因" :span="2">
              <span class="archive-view__rejected">{{ detail.rejectedReason }}</span>
            </el-descriptions-item>
          </el-descriptions>
        </section>

        <!-- 扩展字段 -->
        <section v-if="detailEntries.length" class="archive-view__drawer-section">
          <p class="archive-view__drawer-section-title">
            扩展字段
            <span class="archive-view__drawer-section-count">{{ detailEntries.length }} 项</span>
          </p>
          <ul class="archive-view__kv">
            <li v-for="item in detailEntries" :key="item.key" class="archive-view__kv-item">
              <span class="archive-view__kv-key">{{ item.label }}</span>
              <span class="archive-view__kv-value">{{
                formatArchiveValue(item.key, item.value)
              }}</span>
            </li>
          </ul>
        </section>

        <!-- 佐证材料：可在线预览 / 下载 -->
        <section v-if="proofFiles.length" class="archive-view__drawer-section">
          <p class="archive-view__drawer-section-title">
            佐证材料
            <span class="archive-view__drawer-section-count">{{ proofFiles.length }} 份</span>
          </p>
          <div class="archive-view__files">
            <div v-for="file in proofFiles" :key="file.fileId" class="archive-view__file">
              <component
                :is="isImage(file.fileName) ? ImageIcon : FileText"
                :size="20"
                class="archive-view__file-icon"
              />
              <span class="archive-view__file-name" :title="file.fileName">{{
                file.fileName
              }}</span>
              <el-button
                text
                type="primary"
                size="small"
                :icon="ExternalLink"
                @click="previewFile(file)"
              >
                预览
              </el-button>
              <el-button text size="small" :icon="Download" @click="downloadProofFile(file)">
                下载
              </el-button>
            </div>
          </div>
        </section>

        <el-empty
          v-if="!detailEntries.length && !proofFiles.length"
          description="暂无扩展字段"
          :image-size="72"
        />
      </template>
      <el-empty v-else-if="!loading" description="暂无详情数据" :image-size="72" />
    </div>

    <el-dialog v-model="previewVisible" :title="previewName" width="720px" top="6vh" append-to-body>
      <div v-loading="previewLoading" class="archive-view__preview">
        <img v-if="previewUrl && isImage(previewName)" :src="previewUrl" :alt="previewName" />
        <iframe v-else-if="previewUrl" :src="previewUrl" :title="previewName" />
        <el-empty v-else description="该文件暂不支持在线预览，请下载后查看" :image-size="72" />
      </div>
      <template #footer>
        <el-button @click="previewVisible = false">关闭</el-button>
      </template>
    </el-dialog>
  </el-drawer>
</template>

<style scoped lang="scss">
@use '@/assets/styles/variables.scss' as *;

.archive-view {
  /* ── 详情抽屉 ── */
  &__drawer-body {
    padding: 4px 24px 24px;
    display: flex;
    flex-direction: column;
    gap: $spacing-xl;
  }
  &__drawer-hero {
    padding: 24px 24px;
    border-radius: $radius-large;
    background: linear-gradient(
      135deg,
      var(--el-color-primary-light-9) 0%,
      var(--el-bg-color) 100%
    );
    border: 1px solid var(--el-color-primary-light-8);
    position: relative;
    overflow: hidden;

    &::after {
      content: '';
      position: absolute;
      right: -40px;
      top: -40px;
      width: 140px;
      height: 140px;
      border-radius: 50%;
      background: radial-gradient(circle, rgba($color-accent, 0.16), transparent 70%);
    }
  }
  &__drawer-hero-meta {
    display: flex;
    align-items: center;
    gap: $spacing-sm;
    margin-bottom: 8px;
  }
  &__drawer-type {
    font-size: 12px;
    color: var(--el-text-color-secondary);
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  &__drawer-title {
    margin: 0;
    font-size: 20px;
    font-weight: 600;
    color: var(--el-text-color-primary);
    letter-spacing: -0.01em;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  &__drawer-hero-line {
    margin-top: 8px;
    font-size: 13px;
    color: var(--el-text-color-secondary);
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  &__drawer-dot {
    color: var(--el-text-color-placeholder);
  }
  &__drawer-section-title {
    margin: 0 0 $spacing-sm;
    font-size: 13px;
    font-weight: 600;
    color: var(--el-text-color-primary);
    display: flex;
    align-items: center;
    gap: $spacing-sm;

    &::before {
      content: '';
      display: inline-block;
      width: 3px;
      height: 12px;
      border-radius: 0 6px 6px 0;
      background: var(--el-color-primary);
    }
  }
  &__drawer-section-count {
    font-size: 12px;
    font-weight: 400;
    color: var(--el-text-color-secondary);
  }
  &__files {
    display: flex;
    flex-direction: column;
    gap: $spacing-sm;
  }
  &__file {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 12px;
    border: 1px solid var(--el-border-color-light);
    border-radius: $radius-base;
    background: var(--el-fill-color-lighter);

    &-icon {
      flex-shrink: 0;
      color: $color-primary-lighter;
    }

    &-name {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: 13px;
      color: var(--el-text-color-primary);
    }
  }
  &__preview {
    min-height: 320px;
    display: flex;
    align-items: center;
    justify-content: center;

    img {
      max-width: 100%;
      max-height: 70vh;
      object-fit: contain;
    }

    iframe {
      width: 100%;
      height: 70vh;
      border: 0;
    }
  }
  &__drawer-desc {
    :deep(.el-descriptions__label) {
      color: var(--el-text-color-secondary);
      font-weight: 500;
    }
  }
  &__rejected {
    color: $color-danger-text;
  }

  /* 扩展字段：定义列表样式 */
  &__kv {
    list-style: none;
    padding: 0;
    margin: 0;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: $radius-card;
    overflow: hidden;
    background: var(--el-bg-color);
  }
  &__kv-item {
    display: grid;
    grid-template-columns: 200px 1fr;
    gap: $spacing-lg;
    padding: 12px 16px;
    border-bottom: 1px solid var(--el-border-color-lighter);

    &:last-child {
      border-bottom: none;
    }

    &:nth-child(odd) {
      background: var(--el-fill-color-light);
    }
  }
  &__kv-key {
    font-size: 13px;
    color: var(--el-text-color-secondary);
    font-weight: 500;
    word-break: break-all;
  }
  &__kv-value {
    font-size: 13px;
    color: var(--el-text-color-primary);
    word-break: break-word;
    line-height: 1.6;
  }
}
</style>
