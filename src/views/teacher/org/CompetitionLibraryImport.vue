<script setup lang="ts">
/**
 * CompetitionLibraryImport - 竞赛联想词库导入（系统设置 → 联想词库页签）
 *
 * 对接 POST /admin/suggestions/competitions/import：上传 .xlsx / .csv，
 * 仅识别「竞赛名称」一列（无表头时取第一列），按归一化文本去重后写入本校词条，
 * 学生填报竞赛名称时作为输入联想候选。
 */
import type { UploadFile, UploadInstance } from 'element-plus'
import type { CompetitionImportResult } from '@/shared/types/teacher'
import { ElMessage } from 'element-plus'
import { FileUp, Upload } from 'lucide-vue-next'
import { ref } from 'vue'
import { importCompetitionLibrary } from '@/shared/api/teacher-api'

const MAX_SIZE_MB = 10
const file = ref<File | null>(null)
const uploading = ref(false)
const result = ref<CompetitionImportResult | null>(null)
const uploadRef = ref<UploadInstance>()

function handleFileChange(uploadFileItem: UploadFile) {
  const raw = uploadFileItem.raw
  if (!raw) {
    file.value = null
    return
  }
  if (!/\.(?:xlsx|csv)$/i.test(raw.name)) {
    ElMessage.warning('仅支持 .xlsx / .csv 格式的竞赛库文件')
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
    ElMessage.warning('请先选择竞赛库文件')
    return
  }
  uploading.value = true
  result.value = null
  try {
    result.value = await importCompetitionLibrary(file.value)
    ElMessage.success(
      `导入完成：识别 ${result.value.totalCount} 条，新增 ${result.value.insertCount} 条，更新 ${result.value.updateCount} 条`,
    )
    uploadRef.value?.clearFiles()
    file.value = null
  } catch {
    /* 拦截器已提示 */
  } finally {
    uploading.value = false
  }
}
</script>

<template>
  <div class="mc-page competition-library">
    <div class="mc-page-head">
      <div class="mc-page-head__left">
        <h2 class="mc-page-head__title">竞赛联想词库</h2>
        <p class="mc-page-head__desc">
          上传本校竞赛库文件，系统读取「竞赛名称」列并写入输入联想词条，
          学生填报竞赛名称时可自动匹配候选。重复名称会更新而非重复新增。
        </p>
      </div>
    </div>

    <div class="mc-card">
      <div class="mc-card__body">
        <el-upload
          ref="uploadRef"
          class="u-w-full"
          drag
          :auto-upload="false"
          :limit="1"
          :on-change="handleFileChange"
          :on-remove="handleFileRemove"
          accept=".xlsx,.csv"
        >
          <div class="competition-library__upload">
            <Upload :size="32" class="competition-library__upload-icon" />
            <p class="competition-library__upload-title">拖拽竞赛库文件到此处，或点击选择</p>
            <p class="competition-library__upload-desc">
              仅支持 .xlsx / .csv；表头需包含「竞赛名称」列，无表头时取第一列
            </p>
          </div>
        </el-upload>

        <div class="competition-library__actions">
          <el-button
            type="primary"
            :icon="FileUp"
            :loading="uploading"
            :disabled="!file || uploading"
            @click="handleImport"
          >
            开始导入
          </el-button>
        </div>

        <el-descriptions v-if="result" :column="3" border class="competition-library__result">
          <el-descriptions-item label="识别条数">{{ result.totalCount }}</el-descriptions-item>
          <el-descriptions-item label="新增">{{ result.insertCount }}</el-descriptions-item>
          <el-descriptions-item label="更新">{{ result.updateCount }}</el-descriptions-item>
        </el-descriptions>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.competition-library {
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
  }

  &__result {
    margin-top: $spacing-md;
  }
}
</style>
