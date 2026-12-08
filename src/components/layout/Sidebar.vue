<script setup lang="ts">
import type { MenuInstance } from 'element-plus'
import type { Component } from 'vue'
import type { TeacherMenuItem } from '@/shared/config/teacherModuleRegistry'
import { ElMessage } from 'element-plus'
import {
  Bell,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  House,
  Settings,
  Users,
} from 'lucide-vue-next'
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import logoIconDark from '@/assets/logo/logo-icon-dark.png'
import logoIcon from '@/assets/logo/logo-icon.png'
import { useTeacherAuthz } from '@/shared/composables/useTeacherAuthz'
import { findMenuItemByRoute, menuItems } from '@/shared/constants/menu'
import { useAppStore, useTeacherTodoStore, useThemeStore, useUserStore } from '@/stores/stores'

const route = useRoute()
const router = useRouter()
const appStore = useAppStore()
const userStore = useUserStore()
const themeStore = useThemeStore()
// 教师端菜单按 /auth/me 的权限码过滤（见 teacherModuleRegistry）
const { menuGroups, baselineFallback, canAccessModule, isAdmin } = useTeacherAuthz()
const todoStore = useTeacherTodoStore()

/**
 * 授权数据未就绪时的非阻断提示（每次进入应用至多一次）。
 *
 * 菜单此时是「按角色基线」降级展示的，用户看到的功能集可能比应有权限少；
 * 不提示的话会误判成「系统坏了/我的功能被删了」。用 watch 而非 onMounted：
 * /auth/me 可能在侧边栏挂载之后才拿到（登录后拉取、或守卫补拉），
 * immediate 保证刷新后直接用缓存渲染的场景也能提示到。
 */
let hasWarnedFallback = false
watch(
  baselineFallback,
  (fallback) => {
    if (!fallback || hasWarnedFallback) return
    hasWarnedFallback = true
    ElMessage.warning({
      message: '暂未同步到你的权限信息，菜单已按你的角色展示默认项；如缺少需要的功能，请联系管理员',
      duration: 6000,
    })
  },
  { immediate: true },
)

// 是否为教师端
const isTeacher = computed(() => userStore.isTeacher)

// 当前菜单：学生端保持原平铺菜单；教师端为 5 组折叠菜单
const currentMenuItems = computed(() => menuItems)

// 当前路由所属的菜单路径，用于 el-menu 的 default-active
const activeMenu = computed(() => {
  const path = route.path
  if (isTeacher.value) {
    // 档案详情从「学生档案」进入，侧栏保持该入口高亮
    if (path.startsWith('/teacher/student-detail')) return '/teacher/archive-view'
    return path
  }
  // 学生端菜单入口未必与路由一一对应（入口可能指向模块内其它页面），
  // 按模块 routePrefix 兜底解析成真实菜单项索引，避免高亮整块丢失。
  return findMenuItemByRoute(path)?.path ?? path
})

/** 当前路由所在分组（用于自动展开） */
const activeGroupKey = computed(() => {
  const current = activeMenu.value
  const group = menuGroups.value.find((entry) => entry.items.some((item) => item.path === current))
  return group ? `group:${group.group.key}` : ''
})

const menuRef = ref<MenuInstance | null>(null)

// 路由变化后展开当前分组：Element Plus 的 default-openeds 只在初始化时读取，
// 命令面板跳转 / 深链进入时需要主动 open，否则高亮项藏在折叠分组里看不见。
watch(
  activeGroupKey,
  (key) => {
    if (!key || appStore.isSidebarCollapsed) return
    void nextTick(() => menuRef.value?.open(key))
  },
  { immediate: true, flush: 'post' },
)

// 从折叠态展开时补开当前分组
watch(
  () => appStore.isSidebarCollapsed,
  (collapsed) => {
    if (collapsed || !isTeacher.value || !activeGroupKey.value) return
    void nextTick(() => menuRef.value?.open(activeGroupKey.value))
  },
)

// 侧栏保留统一品牌名；管理员 / 教师身份由顶栏角色标签区分，避免出现不自然的拼接标题。
const sidebarTitle = '档鉴未来'

/* ── 管理员端侧栏：按工作台设计稿复刻的固定层级 ── */
interface AdminNavChild {
  key: string
  label: string
  path: string
}

interface AdminNavEntry {
  key: string
  label: string
  icon?: Component
  path?: string
  children?: AdminNavChild[]
}

/**
 * 管理员端侧栏以 teacherModuleRegistry 为唯一数据源，
 * 这里只保留管理端展示层：分组中文名、显示顺序与个别菜单文案。
 */
const ADMIN_GROUP_LABELS: Record<string, string> = {
  review: '审核中心',
  archive: '学生管理',
  data: '数据中心',
}
const ADMIN_GROUP_ORDER = ['overview', 'review', 'archive', 'data', 'notice', 'org', 'system']
const ADMIN_FLAT_ICONS: Record<string, Component> = {
  overview: House,
  notice: Bell,
  system: Settings,
}
const ADMIN_GROUP_ICONS: Record<string, Component> = { org: Users }
const ADMIN_ITEM_LABELS: Record<string, string> = { 'student-roster': '学生名册' }
const ADMIN_ITEM_ORDER: Record<string, string[]> = {
  data: ['heat-map', 'export-center', 'indicator-system'],
}

const adminNav = computed<AdminNavEntry[]>(() => {
  const orderOf = (key: string) => {
    const index = ADMIN_GROUP_ORDER.indexOf(key)
    return index === -1 ? Number.MAX_SAFE_INTEGER : index
  }
  return [...menuGroups.value]
    .sort((a, b) => orderOf(a.group.key) - orderOf(b.group.key))
    .map(({ group, items }) => {
      const preferred = ADMIN_ITEM_ORDER[group.key]
      const ordered = [...items].sort((a, b) => {
        if (!preferred) return 0
        const indexOf = (id?: string) => {
          const index = preferred.indexOf(id ?? '')
          return index === -1 ? preferred.length : index
        }
        return indexOf(a.moduleId) - indexOf(b.moduleId)
      })
      const children: AdminNavChild[] = ordered.flatMap((item) => {
        const path = item.path ?? ''
        // 审核记录与材料审核同页，按页签保留两个管理端入口
        if (item.moduleId === 'material-review') {
          return [
            { key: 'material', label: '材料审核', path },
            { key: 'history', label: '审核记录', path: `${path}?tab=history` },
          ]
        }
        return [
          {
            key: item.moduleId ?? path,
            label: ADMIN_ITEM_LABELS[item.moduleId ?? ''] ?? item.label,
            path,
          },
        ]
      })
      const label = ADMIN_GROUP_LABELS[group.key] ?? group.label
      if (children.length === 1) {
        return {
          key: ordered[0].moduleId ?? group.key,
          label,
          icon: ADMIN_FLAT_ICONS[group.key] ?? group.icon,
          path: children[0].path,
        }
      }
      return { key: group.key, label, icon: ADMIN_GROUP_ICONS[group.key], children }
    })
})

// 默认展开顺序与设计稿一致：审核中心 / 学生管理 / 数据中心
const adminOpenGroups = ref<Set<string>>(new Set(['review', 'archive', 'data']))

function toggleAdminGroup(key: string) {
  const next = new Set(adminOpenGroups.value)
  if (next.has(key)) next.delete(key)
  else next.add(key)
  adminOpenGroups.value = next
}

const adminActiveKey = computed(() => {
  // 档案详情从「学生档案」进入，侧栏保持该入口高亮
  const path = route.path.startsWith('/teacher/student-detail')
    ? '/teacher/archive-view'
    : route.path
  const tab = typeof route.query.tab === 'string' ? route.query.tab : ''

  for (const entry of adminNav.value) {
    if (entry.path === path) return entry.key
    const children = entry.children ?? []
    // 优先匹配带 query 的子项（如审核记录 ?tab=history），再匹配默认入口
    const exact = children.find((child) => {
      const [childPath, childQuery] = child.path.split('?')
      if (childPath !== path || !childQuery) return false
      return new URLSearchParams(childQuery).get('tab') === tab
    })
    if (exact) return exact.key
    const plain = children.find((child) => !child.path.includes('?') && child.path === path)
    if (plain) return plain.key
  }
  return ''
})

function goAdminPath(path: string) {
  if (route.fullPath === path) return
  void router.push(path)
}

/* ── 待办角标：材料审核显示待处理总数 ── */
const pendingBadge = computed(() => {
  const count = todoStore.pendingCount
  if (count <= 0) return ''
  return count > 99 ? '99+' : String(count)
})

function itemBadge(item: TeacherMenuItem): string {
  return item.moduleId === 'material-review' ? pendingBadge.value : ''
}

let todoTimer: ReturnType<typeof setInterval> | null = null

function syncTodoBadge(force = false) {
  if (!isTeacher.value || !canAccessModule('material-review')) return
  void todoStore.refresh(force)
}

// 权限信息（/auth/me）可能晚于侧栏挂载，这里等「材料审核」可见后再拉取
watch(
  () => canAccessModule('material-review'),
  (allowed) => {
    if (allowed) syncTodoBadge(true)
  },
  { immediate: true },
)

// 审批/退回后通常伴随路由变化，进入列表即刷新（store 内已做节流）
watch(
  () => route.path,
  () => syncTodoBadge(),
)

onMounted(() => {
  // 页面长时间停留时靠轮询兜底，避免角标长期停在旧值
  todoTimer = setInterval(() => syncTodoBadge(true), 60_000)
})

onUnmounted(() => {
  if (todoTimer) clearInterval(todoTimer)
})

function handleMenuSelect(index: string) {
  // 聚合页点击当前入口时保留页内 ?tab=；仅在不同页面间跳转
  if (index === route.path) return
  router.push(index)
}
</script>

<template>
  <aside class="sidebar" :class="{ 'sidebar--collapsed': appStore.isSidebarCollapsed }">
    <!-- Logo -->
    <div class="sidebar__logo" :class="{ 'sidebar__logo--admin': isAdmin }">
      <span v-if="isAdmin" class="sidebar__brand" @click="goAdminPath('/teacher/dashboard')">
        档案未来
      </span>
      <template v-else>
        <div class="sidebar__logo-icon">
          <img
            :src="themeStore.isDark ? logoIconDark : logoIcon"
            alt="档鉴未来"
            class="sidebar__logo-img"
          />
        </div>
        <transition name="fade">
          <span v-show="!appStore.isSidebarCollapsed" class="sidebar__logo-text">{{
            sidebarTitle
          }}</span>
        </transition>
      </template>
    </div>

    <!-- 管理员端菜单：设计稿的固定层级 -->
    <el-scrollbar v-if="isAdmin" class="sidebar__menu sidebar__menu--admin">
      <nav class="admin-nav" aria-label="管理员导航">
        <template v-for="entry in adminNav" :key="entry.key">
          <button
            v-if="!entry.children"
            type="button"
            class="admin-nav__item"
            :class="{ 'admin-nav__item--active': adminActiveKey === entry.key }"
            @click="goAdminPath(entry.path!)"
          >
            <component :is="entry.icon" :size="17" class="admin-nav__icon" />
            <span class="admin-nav__label">{{ entry.label }}</span>
          </button>

          <div v-else class="admin-nav__group">
            <button
              type="button"
              class="admin-nav__item admin-nav__item--group"
              :aria-expanded="adminOpenGroups.has(entry.key)"
              @click="toggleAdminGroup(entry.key)"
            >
              <component :is="entry.icon" v-if="entry.icon" :size="17" class="admin-nav__icon" />
              <span class="admin-nav__label">{{ entry.label }}</span>
              <ChevronDown :size="15" class="admin-nav__chevron" />
            </button>
            <div v-show="adminOpenGroups.has(entry.key)" class="admin-nav__children">
              <button
                v-for="child in entry.children"
                :key="child.key"
                type="button"
                class="admin-nav__child"
                :class="{ 'admin-nav__child--active': adminActiveKey === child.key }"
                @click="goAdminPath(child.path)"
              >
                {{ child.label }}
              </button>
            </div>
          </div>
        </template>
      </nav>
    </el-scrollbar>

    <!-- 教师端 / 学生端菜单：使用 el-menu + router 模式 -->
    <el-scrollbar v-else class="sidebar__menu">
      <!-- 教师端：5 组折叠菜单 -->
      <el-menu
        v-if="isTeacher"
        ref="menuRef"
        :default-active="activeMenu"
        :collapse="appStore.isSidebarCollapsed"
        :collapse-transition="false"
        :unique-opened="true"
        class="sidebar__el-menu sidebar__el-menu--grouped"
        @select="handleMenuSelect"
      >
        <el-sub-menu
          v-for="entry in menuGroups"
          :key="entry.group.key"
          :index="`group:${entry.group.key}`"
          class="sidebar__group"
        >
          <template #title>
            <component :is="entry.group.icon" :size="16" />
            <span>{{ entry.group.label }}</span>
          </template>
          <el-menu-item v-for="item in entry.items" :key="item.path" :index="item.path!">
            <template #title>
              <span class="sidebar__item-title">
                <span class="sidebar__item-label">{{ item.label }}</span>
                <span v-if="itemBadge(item)" class="sidebar__badge">{{ itemBadge(item) }}</span>
              </span>
            </template>
          </el-menu-item>
        </el-sub-menu>
      </el-menu>

      <!-- 学生端：保持原平铺菜单 -->
      <el-menu
        v-else
        :default-active="activeMenu"
        :collapse="appStore.isSidebarCollapsed"
        :collapse-transition="false"
        :unique-opened="true"
        class="sidebar__el-menu"
        @select="handleMenuSelect"
      >
        <template v-for="item in currentMenuItems" :key="item.label">
          <!-- 无子菜单 -->
          <el-menu-item v-if="!item.children && item.path" :index="item.path">
            <component :is="item.icon" v-if="item.icon" :size="18" />
            <template #title>
              <span>{{ item.label }}</span>
            </template>
          </el-menu-item>

          <!-- 有子菜单 -->
          <el-sub-menu v-else :index="item.label">
            <template #title>
              <component :is="item.icon" v-if="item.icon" :size="18" />
              <span>{{ item.label }}</span>
            </template>
            <el-menu-item
              v-for="child in item.children"
              :key="child.label + (child.path || '')"
              :index="child.path!"
            >
              <component :is="child.icon" v-if="child.icon" :size="16" />
              <template #title>
                <span>{{ child.label }}</span>
              </template>
            </el-menu-item>
          </el-sub-menu>
        </template>
      </el-menu>
    </el-scrollbar>

    <!-- 折叠（管理员端同样需要：移动端抽屉关闭 + 桌面端收起侧栏） -->
    <div class="sidebar__footer">
      <el-button
        text
        class="sidebar__collapse-btn"
        :aria-label="appStore.isSidebarCollapsed ? '展开侧边栏' : '收起侧边栏'"
        @click="appStore.toggleSidebar()"
      >
        <component :is="appStore.isSidebarCollapsed ? ChevronRight : ChevronLeft" :size="16" />
        <span v-show="!appStore.isSidebarCollapsed">收起</span>
      </el-button>
    </div>
  </aside>
</template>

<style scoped lang="scss">
.sidebar {
  position: fixed;
  top: 0;
  left: 0;
  width: $sidebar-width;
  height: 100dvh;
  background: var(--el-bg-color);
  border-right: 1px solid var(--el-border-color-light);
  display: flex;
  flex-direction: column;
  z-index: 100;
  transition:
    width 0.28s $ease-standard,
    transform 0.28s $ease-standard;
  overflow: hidden;

  &--collapsed {
    width: $sidebar-collapsed-width;
  }

  &__logo {
    height: 56px;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 0 16px;
    border-bottom: 1px solid var(--el-border-color-light);
    flex-shrink: 0;

    &--admin {
      height: 64px;
      padding: 0 20px;
      border-bottom: none;
    }

    &-icon {
      color: var(--el-color-primary);
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      width: 32px;
      height: 32px;
      overflow: hidden;
    }

    &-img {
      width: 100%;
      height: 100%;
      object-fit: contain;
    }

    &-text {
      font-size: 15px;
      font-weight: 600;
      color: var(--el-text-color-primary);
      white-space: nowrap;
    }
  }

  &__brand {
    font-size: 18px;
    font-weight: 700;
    letter-spacing: 0.5px;
    color: #1b2a45;
    cursor: pointer;
    white-space: nowrap;
  }

  &__menu {
    flex: 1;
    overflow-y: auto;
    overflow-x: hidden;
  }

  &__menu--admin {
    padding-top: 4px;
  }

  // === Element Plus el-menu 自定义样式 ===
  // Element Plus 未暴露这些内部样式的 props，需通过 :deep() 覆盖以统一侧边栏视觉风格。
  // 移除 el-menu 默认背景和边框
  :deep(.sidebar__el-menu) {
    border-right: none !important;
    background: transparent !important;
  }

  // 菜单项：Element Plus 未提供对应样式 props，需覆盖内部类名以统一侧边栏尺寸与交互色。
  :deep(.el-menu-item) {
    height: 42px;
    line-height: 42px;
    padding: 0 16px !important;
    display: flex;
    align-items: center;
    gap: 10px;
    color: var(--el-text-color-secondary);
    font-size: 14px;
    border-radius: 0;
    background: transparent !important;

    &:hover {
      background-color: var(--el-fill-color-light) !important;
      color: var(--el-text-color-primary) !important;
    }

    &.is-active {
      color: var(--el-color-primary) !important;
      background-color: var(--el-color-primary-light-9) !important;
      font-weight: 500;
      position: relative;

      &::after {
        content: '';
        position: absolute;
        right: 0;
        top: 6px;
        bottom: 6px;
        width: 3px;
        background: var(--el-color-primary);
        border-radius: 2px;
      }
    }

    // 折叠时居中
    .el-menu--collapse & {
      justify-content: center;
      padding: 0 !important;
    }
  }

  // 子菜单标题：Element Plus 未提供对应样式 props，需覆盖内部类名以统一侧边栏尺寸与交互色。
  :deep(.el-sub-menu__title) {
    height: 42px;
    line-height: 42px;
    padding: 0 16px !important;
    display: flex;
    align-items: center;
    gap: 10px;
    color: var(--el-text-color-secondary);
    font-size: 14px;
    border-radius: 0;
    background: transparent !important;

    &:hover {
      background-color: var(--el-fill-color-light) !important;
      color: var(--el-text-color-primary) !important;
    }
  }

  // 子菜单弹出层：折叠状态下 Element Plus 内部标题仍使用默认 padding，需覆盖以保持居中。
  :deep(.el-menu--collapse .el-sub-menu__title) {
    justify-content: center;
    padding: 0 !important;
  }

  // 子菜单面板背景：Element Plus 默认背景色与侧边栏主题不符，需覆盖内部类名。
  :deep(.el-sub-menu .el-menu) {
    background: transparent !important;
  }

  // 子菜单项缩进：Element Plus 默认缩进尺寸与侧边栏设计规范不一致，需覆盖内部类名。
  :deep(.el-sub-menu .el-menu .el-menu-item) {
    padding: 0 16px 0 44px !important;
    font-size: 13px;
    min-width: auto;
  }

  // ── 教师端分组菜单：较小的行高、无右侧高亮条，子项以圆点引导 ──
  :deep(.sidebar__el-menu--grouped) {
    padding: 8px 0;

    .el-sub-menu {
      margin-bottom: 4px;
    }

    .el-sub-menu__title {
      height: 40px;
      line-height: 1.5;
      margin: 0 8px;
      padding: 0 8px !important;
      border-radius: 6px;
      font-size: 13px;
      font-weight: 500;
      color: var(--el-text-color-primary);

      .el-sub-menu__icon-arrow {
        color: var(--el-text-color-placeholder);
      }
    }

    .el-menu-item {
      height: 40px;
      line-height: 1.5;
      margin: 0 8px;
      padding: 0 8px 0 24px !important;
      border-radius: 6px;
      font-size: 13px;
      gap: 0;

      &.is-active {
        font-weight: 500;
        background-color: var(--el-color-primary-light-9) !important;

        &::after {
          display: none;
        }
      }
    }

    .el-menu--collapse & {
      .el-sub-menu__title {
        margin: 0;
      }

      .el-menu-item {
        margin: 1px 8px;
        padding: 0 8px !important;
      }
    }
  }

  &__item-title {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    width: 100%;
  }

  &__item-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* 待办数字角标：只用于「材料审核」，数量为 0 时不渲染 */
  &__badge {
    flex-shrink: 0;
    min-width: 18px;
    height: 18px;
    padding: 0 5px;
    border-radius: 9px;
    background: var(--el-color-danger);
    color: #fff;
    font-size: 11px;
    font-weight: 600;
    line-height: 18px;
    text-align: center;
  }

  &__footer {
    flex-shrink: 0;
    border-top: 1px solid var(--el-border-color-light);
    padding: 8px;
  }

  &__collapse-btn {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    color: var(--el-text-color-secondary);
    font-size: 13px;
  }
}

/* ── 管理员端导航：扁平文字 + 浅蓝选中态 ── */
.admin-nav {
  padding: 6px 0 16px;

  &__item {
    display: flex;
    align-items: center;
    gap: 9px;
    width: 100%;
    height: 44px;
    padding: 0 18px;
    border: none;
    border-left: 3px solid transparent;
    background: transparent;
    color: #26354c;
    font-family: inherit;
    font-size: 15px;
    text-align: left;
    cursor: pointer;
    transition:
      background-color 0.15s ease,
      color 0.15s ease;

    &:hover {
      background: #eef4fd;
      color: #1f4fd8;
    }

    &--active {
      background: #edf4fe;
      border-left-color: #2f6bff;
      color: #2f6bff;
      font-weight: 600;
    }
  }

  &__icon {
    flex-shrink: 0;
  }

  &__label {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__chevron {
    flex-shrink: 0;
    color: #9aa7ba;
  }

  &__children {
    padding: 2px 0 4px;
  }

  &__child {
    display: flex;
    align-items: center;
    width: 100%;
    height: 38px;
    padding: 0 18px 0 34px;
    border: none;
    background: transparent;
    color: #5c6b80;
    font-family: inherit;
    font-size: 14px;
    text-align: left;
    cursor: pointer;
    transition:
      background-color 0.15s ease,
      color 0.15s ease;

    &:hover {
      background: #f3f7ff;
      color: #2f6bff;
    }

    &--active {
      color: #2f6bff;
      font-weight: 500;
    }
  }
}

// 移动端：抽屉式
@media (max-width: 991px) {
  .sidebar {
    transform: translateX(-100%);
    box-shadow: $shadow-lg;
  }
  .sidebar:not(.sidebar--collapsed) {
    transform: translateX(0);
  }

  // 触屏菜单项不低于 46px，避免抽屉展开后仍按桌面密度排列
  .sidebar :deep(.el-menu-item) {
    height: 46px;
    line-height: 46px;
  }
}

// 折叠动画
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>

<style lang="scss">
/* 夜间模式：logo 图标容器使用浅色背景 + 发光效果，避免 logo 看不清 */
html.dark .sidebar__logo-icon {
  background: rgba(255, 255, 255, 0.12);
  border-radius: 6px;
  box-shadow:
    0 0 12px rgba(148, 163, 184, 0.3),
    inset 0 0 0 1px rgba(148, 163, 184, 0.25);
}
</style>
