<script setup lang="ts">
/**
 * Announcements - 通知公告（教师端独立入口）
 *
 * 双页签：
 *   - 公告管理：复用 ./AnnouncementPanel.vue（GET/POST /admin/announcements），后端仅允许 admin，故仅管理员可见；
 *   - 学生通知：./StudentNotificationPanel.vue（/teacher/students/notification-classes + notifications/batch），
 *     按 role_scopes 授权范围向班级批量发送站内通知，所有可进入教师端的账号可见。
 */
import { computed, ref, watch } from 'vue'

import { useTeacherAuthz } from '@/shared/composables/useTeacherAuthz'
import AnnouncementPanel from './AnnouncementPanel.vue'
import StudentNotificationPanel from './StudentNotificationPanel.vue'

const { isAdmin } = useTeacherAuthz()

/** 公告管理仅管理员可用（后端 /admin/announcements 要求 admin 角色） */
const canManageAnnouncements = computed(() => isAdmin.value)
const activeTab = ref('student')

// /auth/me 可能异步就绪：管理员登录后自动落在「公告管理」，普通教师只用「学生通知」
watch(
  canManageAnnouncements,
  (allowed) => {
    activeTab.value = allowed ? 'announcement' : 'student'
  },
  { immediate: true },
)
</script>

<template>
  <div class="mc-page announcements page-enter">
    <div class="mc-page-head">
      <div class="mc-page-head__left">
        <h2 class="mc-page-head__title">通知公告</h2>
        <p class="mc-page-head__desc">
          管理员可发布与管理面向学生的公告；教师可向自己授权范围内的班级批量发送站内通知。
        </p>
      </div>
    </div>

    <el-tabs v-model="activeTab">
      <el-tab-pane v-if="canManageAnnouncements" label="公告管理" name="announcement">
        <AnnouncementPanel />
      </el-tab-pane>
      <el-tab-pane label="学生通知" name="student">
        <StudentNotificationPanel />
      </el-tab-pane>
    </el-tabs>
  </div>
</template>
