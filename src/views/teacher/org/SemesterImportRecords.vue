<script setup lang="ts">
/**
 * SemesterImportRecords - 学期导入历史（系统设置 → 学期设置页「导入记录」弹窗）
 *
 * 对接 GET /admin/semesters/import-records：按批次展示导入人、时间与成功/失败统计，
 * 并可查看该批次的失败明细。此前页面只能看到「本次会话最近一次导入结果」。
 */
import type { SemesterImportRecord } from '@/shared/types/teacher'
import { RefreshCw } from 'lucide-vue-next'
import { ref, watch } from 'vue'
import { listSemesterImportRecords } from '@/shared/api/teacher-api'
import { useTeacherMe } from '@/shared/composables/useTeacherMe'
import { formatDateTime } from '@/shared/utils/time'

const visible = defineModel<boolean>({ required: true })

const { me } = useTeacherMe()

const loading = ref(false)
const list = ref<SemesterImportRecord[]>([])
const total = ref(0)
const page = ref(1)
const perPage = ref(10)

const detailVisible = ref(false)
const detailRow = ref<SemesterImportRecord | null>(null)

async function load() {
  loading.value = true
  try {
    const res = await listSemesterImportRecords({
      schoolId: me.value?.schoolId ?? undefined,
      page: page.value,
      per_page: perPage.value,
    })
    list.value = res.list
    total.value = res.total
  } catch {
    list.value = []
    total.value = 0
  } finally {
    loading.value = false
  }
}

function handlePageChange(next: number) {
  page.value = next
  void load()
}

function openDetail(row: SemesterImportRecord) {
  detailRow.value = row
  detailVisible.value = true
}

watch(visible, (open) => {
  if (!open) return
  page.value = 1
  void load()
})
</script>

<template>
  <el-dialog v-model="visible" title="学期导入记录" width="880px">
    <div class="semester-import-records__toolbar">
      <span class="semester-import-records__total">共 {{ total }} 条导入记录</span>
      <el-button :icon="RefreshCw" :loading="loading" size="small" @click="load">刷新</el-button>
    </div>

    <el-table v-loading="loading" class="u-w-full" :data="list" stripe max-height="440">
      <el-table-column label="导入时间" width="170">
        <template #default="{ row }">
          {{ row.createdAt ? formatDateTime(row.createdAt) : '-' }}
        </template>
      </el-table-column>
      <el-table-column prop="operatorName" label="操作人" width="110">
        <template #default="{ row }">{{ row.operatorName || '-' }}</template>
      </el-table-column>
      <el-table-column prop="totalCount" label="总记录" width="80" align="center" />
      <el-table-column prop="successCount" label="成功" width="70" align="center" />
      <el-table-column prop="failCount" label="失败" width="70" align="center" />
      <el-table-column label="操作" width="100" align="center" fixed="right">
        <template #default="{ row }">
          <el-button
            text
            type="primary"
            size="small"
            :disabled="!row.failures?.length"
            @click="openDetail(row as SemesterImportRecord)"
          >
            失败明细
          </el-button>
        </template>
      </el-table-column>
      <template #empty>
        <el-empty description="暂无学期导入记录" :image-size="72" />
      </template>
    </el-table>

    <div class="semester-import-records__pagination">
      <el-pagination
        :current-page="page"
        :page-size="perPage"
        :total="total"
        layout="total, prev, pager, next"
        @current-change="handlePageChange"
      />
    </div>

    <el-dialog v-model="detailVisible" title="导入失败明细" width="620px" append-to-body>
      <el-table
        v-if="detailRow?.failures?.length"
        class="u-w-full"
        :data="detailRow.failures"
        stripe
        max-height="360"
      >
        <el-table-column prop="row" label="行号" width="90" align="center" />
        <el-table-column prop="name" label="学期名称" min-width="150" show-overflow-tooltip />
        <el-table-column prop="reason" label="失败原因" min-width="240" show-overflow-tooltip />
      </el-table>
      <el-empty v-else description="无失败明细" :image-size="72" />
    </el-dialog>
  </el-dialog>
</template>

<style scoped lang="scss">
.semester-import-records {
  &__toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: $spacing-sm;
  }

  &__total {
    font-size: 13px;
    color: var(--el-text-color-secondary);
  }

  &__pagination {
    margin-top: $spacing-md;
    display: flex;
    justify-content: flex-end;
  }
}
</style>
