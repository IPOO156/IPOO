<script setup lang="ts">
import type { ChatAttachment, ChatSettings, ExportFormat } from './ai-chat.types'
import { ElMessage, ElMessageBox } from 'element-plus'
/**
 * AIChat - AI 智能助手独立页（编排者）
 *
 * 参照 archive-assistant.html 的布局与功能，沿用项目浅色主题（深海蓝 + 琥珀金）。
 * fullBleed 路由：根高度 calc(100vh - $header-height)，侧栏与消息区各自独立滚动。
 *
 * 结构：grid 280px 侧栏 + 1fr 主区
 *  - 左：ChatSidebar（品牌 / 新建 / 历史 / 用户 / 设置入口）
 *  - 右：ChatHeader + ChatMessages + QuickQuestions + ChatInput
 *  - 浮层：SettingsPanel（右滑入）/ ClearConfirmModal（居中）
 *
 * 子组件均为纯展示/交互组件，状态由本文件通过 useAIChat / useChatSettings / useChatExport 协调。
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useUserStore } from '@/stores/stores'
import ChatHeader from './components/ChatHeader.vue'
import ChatInput from './components/ChatInput.vue'
import ChatMessages from './components/ChatMessages.vue'
import ChatSidebar from './components/ChatSidebar.vue'
import ClearConfirmModal from './components/ClearConfirmModal.vue'
import QuickQuestions from './components/QuickQuestions.vue'
import SettingsPanel from './components/SettingsPanel.vue'
import { useAIChat } from './composables/useAIChat'
import { useAIFaqs } from './composables/useAIFaqs'
import { useChatExport } from './composables/useChatExport'
import { useChatSettings } from './composables/useChatSettings'

defineOptions({ name: 'AIChat' })

const userStore = useUserStore()
const {
  messages,
  loading,
  isStreaming,
  stopGeneration,
  error,
  offlineMode,
  retry,
  sendMessage,
  clearMessages,
  conversations,
  currentConversationId,
  loadConversations,
  createConversation,
  switchConversation,
  deleteConversation,
  renameConversation,
  setFeedback,
} = useAIChat()
const { settings, update: updateSetting } = useChatSettings()
const { exportConversation } = useChatExport()
// 常见问题来自管理员配置（GET /ai/faqs）；失败/为空时快捷区自然隐藏
const { questions: aiFaqs, load: loadAIFaqs } = useAIFaqs()

/** 聊天页最多展示 6 条，超出部分不渲染（管理端建议维持 6 条以内） */
const MAX_QUICK_QUESTIONS = 6

const showSettings = ref(false)
const showClearModal = ref(false)
/** 快捷问题对话状态可见性：首次提问后隐藏，新建/清空后按 settings.quick 恢复 */
const quickVisible = ref(settings.value.quick)

const userName = computed(() => userStore.userName || '同学')
const userAvatar = computed(() => userStore.avatar || '')
const messageCount = computed(() => messages.value.length)
/** 顶栏当前会话标题：未绑定会话时为「新的对话」，空标题兜底 */
const currentTitle = computed(() => {
  const id = currentConversationId.value
  if (id == null) return '新的对话'
  const conv = conversations.value.find((c) => c.id === id)
  return conv?.title?.trim() || '未命名对话'
})
/** 快捷问题有效可见 = 设置开关 && 对话状态 */
const quickEffectiveVisible = computed(() => settings.value.quick && quickVisible.value)
/** 展示层截断，composable 保留全量供抽屉按自身宽度取前 4 条 */
const quickQuestionList = computed(() => aiFaqs.value.slice(0, MAX_QUICK_QUESTIONS))

/** 发送消息（thinking 开启时 800ms 思考，关闭时 150ms 快速回复） */
function handleSend(text: string, attachments: ChatAttachment[]) {
  sendMessage(text, { delay: settings.value.thinking ? 800 : 150, attachments })
  quickVisible.value = false
}

/** 快捷问题点击 → 直接发送 */
function handleQuickAsk(question: string) {
  sendMessage(question, { delay: settings.value.thinking ? 800 : 150 })
  quickVisible.value = false
}

/** AI 回复失败后重新生成 */
function handleRetry() {
  void retry()
}

/** 停止流式生成：保留已收到的片段并标注「已停止生成」 */
function handleStop() {
  stopGeneration()
}

/** 清空对话 → 弹确认 */
function handleClear() {
  showClearModal.value = true
}

/**
 * 确认清空：删除当前会话（已落库时）并恢复欢迎语，避免旧会话消息在切回时“复活”。
 * 尚未绑定会话（离线模式/尚未发送消息）时只重置视图。
 */
async function confirmClear() {
  const id = currentConversationId.value
  showClearModal.value = false
  if (id != null) {
    const deleted = await deleteConversation(id)
    if (!deleted) {
      ElMessage.error('清空失败，当前对话已保留，请稍后重试')
      return
    }
  }
  // 会话不在本地列表（列表加载失败）时 deleteConversation 不会重置视图，这里兜底
  if (currentConversationId.value === id) {
    clearMessages()
  }
  quickVisible.value = settings.value.quick
}

/** 新建对话：当前有内容时存入历史，重置欢迎语 */
function handleNewChat() {
  createConversation()
  quickVisible.value = settings.value.quick
}

/** 切换历史对话 */
function handleSwitch(id: number) {
  void switchConversation(id)
  quickVisible.value = false
}

/** 删除历史对话：删除不可恢复，先二次确认 */
async function handleDelete(id: number) {
  try {
    await ElMessageBox.confirm('删除后不可恢复，确定删除该对话吗？', '删除对话', {
      confirmButtonText: '删除',
      cancelButtonText: '取消',
      type: 'warning',
    })
  } catch {
    // 用户取消
    return
  }
  const deleted = await deleteConversation(id)
  if (!deleted) {
    ElMessage.error('删除失败，对话已保留，请稍后重试')
  }
}

/** 重命名历史对话 */
function handleRename(id: number, title: string) {
  void renameConversation(id, title)
}

/** 导出当前对话 */
function handleExport(format: ExportFormat) {
  exportConversation(messages.value, userName.value, format)
}

/** 消息反馈（有用/无用） */
function handleFeedback(msgId: string, type: 'useful' | 'useless') {
  setFeedback(msgId, type)
  ElMessage.success(type === 'useful' ? '感谢反馈，已记录为"有用"' : '感谢反馈，已记录为"无用"')
}

/** 复制消息内容（实际复制由 MessageBubble 完成，含 HTTP 降级；此处仅提示结果） */
function handleCopy(_msgId: string, success: boolean) {
  if (success) {
    ElMessage.success('已复制到剪贴板')
  } else {
    ElMessage.error('复制失败，请手动选择文本复制')
  }
}

/** 设置项更新（持久化由 useChatSettings 负责） */
function handleSettingUpdate(key: keyof ChatSettings, value: boolean) {
  updateSetting(key, value)
}

/** Esc 关闭浮层：优先关确认弹窗，其次关设置面板 */
function onKeydown(e: KeyboardEvent) {
  if (e.key !== 'Escape') return
  if (showClearModal.value) {
    showClearModal.value = false
  } else if (showSettings.value) {
    showSettings.value = false
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  loadConversations()
  void loadAIFaqs()
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <div class="ai-chat page-enter">
    <!-- 左侧：历史对话栏 -->
    <ChatSidebar
      :conversations="conversations"
      :current-id="currentConversationId"
      :user-name="userName"
      :user-avatar="userAvatar"
      @newchat="handleNewChat"
      @switch="handleSwitch"
      @delete="handleDelete"
      @rename="handleRename"
      @opensettings="showSettings = true"
    />

    <!-- 右侧：主聊天区 -->
    <section class="ai-chat__main">
      <ChatHeader
        :title="currentTitle"
        :online="!offlineMode"
        :message-count="messageCount"
        @clear="handleClear"
        @export="handleExport"
      />

      <ChatMessages
        :messages="messages"
        :loading="loading"
        :streaming="isStreaming"
        :error="error"
        :show-thinking="settings.thinking"
        :show-feedback="settings.feedback"
        :user-name="userName"
        @feedback="handleFeedback"
        @copy="handleCopy"
        @retry="handleRetry"
      />

      <QuickQuestions
        :questions="quickQuestionList"
        :visible="quickEffectiveVisible"
        @ask="handleQuickAsk"
      />

      <ChatInput
        :loading="loading"
        :streaming="isStreaming"
        @send="handleSend"
        @stop="handleStop"
      />
    </section>

    <!-- 浮层：设置面板（右侧滑入） -->
    <SettingsPanel
      :visible="showSettings"
      :settings="settings"
      @update="handleSettingUpdate"
      @close="showSettings = false"
    />

    <!-- 浮层：清空确认弹窗 -->
    <ClearConfirmModal
      :visible="showClearModal"
      @confirm="confirmClear"
      @cancel="showClearModal = false"
    />
  </div>
</template>

<style scoped lang="scss">
.page-enter {
  @include page-enter;
}

// fullBleed canonical 高度：HeaderBar 总占 $header-height(56px)，NavTabs 在其内部
// 根容器固定高度 + overflow hidden，侧栏/消息区各自独立滚动，避免双滚动条
.ai-chat {
  height: calc(100dvh - #{$header-height});
  display: grid;
  grid-template-columns: 280px 1fr;
  overflow: hidden;
  background: var(--el-bg-color-page);

  &__main {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    min-width: 0;
  }
}

// 平板/移动端：隐藏历史栏，主聊天区顶满
@media (max-width: 768px) {
  .ai-chat {
    grid-template-columns: 1fr;
  }

  // ChatSidebar 作为 grid 第一列被隐藏
  .ai-chat > :first-child {
    display: none;
  }
}
</style>
