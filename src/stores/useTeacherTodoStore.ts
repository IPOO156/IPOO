import { defineStore } from 'pinia'
import { ref } from 'vue'
import { getTeacherDashboardOverview } from '@/shared/api/teacher-statistics'

/**
 * 教师端待办角标：侧栏「材料审核」展示待处理总数。
 *
 * 单独抽 store 的原因：侧栏是全局组件，不能依赖某个页面加载完成；
 * 同时需要节流，避免每次路由切换都重复请求 /teacher/dashboard。
 */
const REFRESH_THROTTLE_MS = 15_000

export const useTeacherTodoStore = defineStore('teacherTodo', () => {
  const pendingCount = ref(0)
  const loading = ref(false)

  let lastFetchedAt = 0
  let inflight: Promise<void> | null = null

  async function refresh(force = false) {
    if (inflight) return inflight
    if (!force && lastFetchedAt > 0 && Date.now() - lastFetchedAt < REFRESH_THROTTLE_MS) return

    loading.value = true
    inflight = (async () => {
      try {
        const overview = await getTeacherDashboardOverview()
        pendingCount.value = overview.pendingStats?.totalPending ?? 0
        lastFetchedAt = Date.now()
      } catch {
        // 角标是辅助信息：失败静默，不打断导航
      } finally {
        loading.value = false
        inflight = null
      }
    })()
    return inflight
  }

  function reset() {
    pendingCount.value = 0
    loading.value = false
    lastFetchedAt = 0
    inflight = null
  }

  return { pendingCount, loading, refresh, reset }
})
