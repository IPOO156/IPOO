<script setup lang="ts">
/**
 * UserImportPanel - 学生账号批量导入（账号与角色 → 批量导入页签）
 *
 * 对接 POST /admin/users/import 与 GET /admin/users/import-template：
 *   1. 下载 .xlsx 模板；2. 上传文件换取 fileId（/common/upload）；
 *   3. 提交导入并按行展示失败明细与初始口令。
 * 初始口令仅在本次响应下发一次，页面提供「复制全部」并提示及时保存。
 */
import type { UploadFile, UploadInstance } from 'element-plus'
import type { UserImportResult } from '@/shared/types/teacher'
import { ElMessage } from 'element-plus'
import { Copy, Download, FileUp, Upload } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { downloadUserImportTemplate, importUsers, uploadFile } from '@/shared/api/teacher-api'
import { useTeacherMe } from '@/shared/composables/useTeacherMe'

const props = defineProps<{ embed?: boolean }>()

const { me } = useTeacherMe()

const MAX_SIZE_MB = 10
const file = ref<File | null>(null)
const uploading = ref(false)
const result = ref<UserImportResult | null>(null)
const uploadRef = ref<UploadInstance>()

const credentialsText = computed(() =>
  (result.value?.credentials ?? [])
    .map((item) => `${item.userNo}\t${item.initialPassword}`)
    .join('\n'),
)

async function handleTemplateDownload() {
  try {
    await downloadUserImportTemplate()
  } catch {
    ElMessage.error('模板下载失败')
  }
}

function handleFileChange(uploadFileItem: UploadFile) {
  const raw = uploadFileItem.raw
  if (!raw) {
    file.value = null
    return
  }
  if (!/\.xlsx$/i.test(raw.name)) {
    ElMessage.warning('仅支持 .xlsx 格式的导入文件')
    uploadRef.value?.clearFiles()
    file.value = null
    return
  }
  if (raw.size > MAX_SIZE_MB * 1024 * 1024) {
    ElMessage.warning(`文件不能超过 ${MAX_SIZE_MB}MB`)
    uploadRef.value?.clearFiles()
    file.value = null
    return
  }
  file.value = raw
}

function handleFileRemove() {
  file.value = null
}

async function handleImport() {
  if (!file.value) {
    ElMessage.warning('请先选择要导入的学生账号文件')
    return
  }
  const schoolId = me.value?.schoolId
  if (!schoolId) {
    ElMessage.warning('未获取到学校信息，请重新登录')
    return
  }
  uploading.value = true
  result.value = null
  try {
    const uploaded = await uploadFile(file.value, 'excel', 'user_import')
    const res = await importUsers({ schoolId, fileId: uploaded.fileId })
    result.value = res
    ElMessage.success(`导入完成：成功 ${res.successCount} 条，失败 ${res.failCount} 条`)
    uploadRef.value?.clearFiles()
    file.value = null
  } catch {
    /* 拦截器已提示 */
  } finally {
    uploading.value = false
  }
}

async function handleCopyCredentials() {
  if (!credentialsText.value) return
  try {
    await navigator.clipboard.writeText(credentialsText.value)
    ElMessage.success('初始口令已复制，请妥善保存')
  } catch {
    ElMessage.error('复制失败，请手动选择文本复制')
  }
}
</script>

<template>
  <div class="mc-page user-import">
    <div v-if="!props.embed" class="mc-page-head">
      <div class="mc-page-head__left">
        <h2 class="mc-page-head__title">学生账号批量导入</h2>
        <p class="mc-page-head__desc">按模板整理学生信息后一次性创建账号，导入结果按行反馈。</p>
      </div>
    </div>

    <div class="mc-card">
      <div class="mc-card__head">
        <span class="mc-card__title">导入文件</span>
        <el-button :icon="Download" plain size="small" @click="handleTemplateDownload">
          下载模板
        </el-button>
      </div>
      <div class="mc-card__body">
        <el-upload
          ref="uploadRef"
          class="u-w-full"
          drag
          :auto-upload="false"
          :limit="1"
          :on-change="handleFileChange"
          :on-remove="handleFileRemove"
          accept=".xlsx"
        >
          <div class="user-import__upload">
            <Upload :size="32" class="user-import__upload-icon" />
            <p class="user-import__upload-title">拖拽文件到此处，或点击选择</p>
            <p class="user-import__upload-desc">
              仅支持 .xlsx，单次不超过 1 个文件（{{ MAX_SIZE_MB }}MB 内）
            </p>
          </div>
        </el-upload>
        <div class="user-import__actions">
          <el-button
            type="primary"
            :icon="FileUp"
            :loading="uploading"
            :disabled="!file || uploading"
            @click="handleImport"
          >
            开始导入
          </el-button>
          <span class="user-import__hint">
            导入成功后将下发一次性初始口令，仅在本次结果中展示。
          </span>
        </div>
      </div>
    </div>

    <template v-if="result">
      <div class="mc-card user-import__result">
        <div class="mc-card__head">
          <span class="mc-card__title">导入结果</span>
          <el-button
            v-if="result.credentials.length"
            :icon="Copy"
            plain
            size="small"
            @click="handleCopyCredentials"
          >
            复制初始口令
          </el-button>
        </div>
        <div class="mc-card__body">
          <el-descriptions :column="3" border>
            <el-descriptions-item label="总记录">{{ result.totalCount }}</el-descriptions-item>
            <el-descriptions-item label="成功">{{ result.successCount }}</el-descriptions-item>
            <el-descriptions-item label="失败">{{ result.failCount }}</el-descriptions-item>
          </el-descriptions>

          <div class="user-import__section">
            <p class="user-import__section-title">
              新建账号初始口令（{{ result.credentials.length }} 条，仅本次展示）
            </p>
            <el-table
              v-if="result.credentials.length"
              class="u-w-full"
              :data="result.credentials"
              stripe
              max-height="320"
            >
              <el-table-column prop="userNo" label="学号 / 账号" min-width="140" />
              <el-table-column prop="initialPassword" label="初始口令" min-width="140" />
              <el-table-column label="首次登录改密" width="130" align="center">
                <template #default="{ row }">
                  <el-tag :type="row.mustChangePassword ? 'warning' : 'info'" size="small">
                    {{ row.mustChangePassword ? '需改密' : '否' }}
                  </el-tag>
                </template>
              </el-table-column>
            </el-table>
            <el-empty v-else description="本次无新建账号" :image-size="64" />
          </div>

          <div class="user-import__section">
            <p class="user-import__section-title">失败明细（{{ result.failures.length }} 条）</p>
            <el-table
              v-if="result.failures.length"
              class="u-w-full"
              :data="result.failures"
              stripe
              max-height="320"
            >
              <el-table-column prop="row" label="行号" width="90" align="center" />
              <el-table-column prop="userNo" label="学号" min-width="140">
                <template #default="{ row }">{{ row.userNo || '-' }}</template>
              </el-table-column>
              <el-table-column
                prop="reason"
                label="失败原因"
                min-width="260"
                show-overflow-tooltip
              />
            </el-table>
            <el-empty v-else description="无失败明细" :image-size="64" />
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped lang="scss">
.user-import {
  &__upload {
    padding: $spacing-lg;
    text-align: center;

    &-icon {
      color: var(--el-color-primary);
      margin-bottom: 8px;
    }

    &-title {
      font-size: 14px;
      color: var(--el-text-color-primary);
      margin-bottom: 4px;
    }

    &-desc {
      font-size: 12px;
      color: var(--el-text-color-secondary);
    }
  }

  &__actions {
    margin-top: $spacing-md;
    display: flex;
    align-items: center;
    gap: $spacing-sm;
  }

  &__hint {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  &__result {
    margin-top: $spacing-lg;
  }

  &__section {
    margin-top: $spacing-md;
  }

  &__section-title {
    margin: 0 0 $spacing-sm;
    font-size: 14px;
    font-weight: 600;
    color: var(--el-text-color-primary);
  }
}
</style>
