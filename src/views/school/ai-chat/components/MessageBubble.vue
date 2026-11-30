<script setup lang="ts">
import type { ChatAttachment, ChatMessage } from '../ai-chat.types'
/**
 * MessageBubble - 单条消息气泡
 *
 * - ai 消息：左侧头像（Sparkles 图标），有 richContent 时渲染 RichContentRenderer，否则纯文本
 * - user 消息：右侧头像（取姓名首字），气泡右对齐
 * - hover 显示操作：复制 / 有用 / 无用（由 showFeedback 控制后三项）
 *
 * 附件预览：不能用上传响应里缓存的临时 URL —— 发送消息时后端会把文件从 temp 迁移到正式
 * 目录并删除 temp 对象，旧 URL 指向已删除对象（OSS NoSuchKey，打开是 XML 乱码）。
 * 故点击时按 fileId 现取预览地址（GET /common/files/{fileId}/preview）。
 */
import { ElImageViewer, ElMessage } from 'element-plus'
import { Copy, Paperclip, Sparkles, ThumbsDown, ThumbsUp } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { previewFile } from '@/shared/api/common'
import { richToPlain } from '../utils/richText'
import RichContentRenderer from './RichContentRenderer.vue'
import ThinkingDots from './ThinkingDots.vue'

const props = defineProps<{
  message: ChatMessage
  /** 用户姓名（取首字作头像） */
  userName: string
  /** 是否显示反馈操作（有用/无用/复制） */
  showFeedback: boolean
  /** 是否显示思考动画（设置项） */
  showThinking: boolean
}>()

const emit = defineEmits<{
  feedback: [type: 'useful' | 'useless']
  copy: [success: boolean]
}>()

const isAi = computed(() => props.message.role === 'ai')

/**
 * 流式占位阶段（已插入 AI 气泡但尚未收到任何内容）且开启思考动画：
 * 用三点跳动替代空气泡里的闪动光标，避免只看到一条竖线。
 */
const isThinking = computed(
  () =>
    isAi.value && props.message.streaming === true && !props.message.content && props.showThinking,
)

/** 用户头像首字 */
const userInitial = computed(() => {
  const name = props.userName || '我'
  return name.trim().charAt(0).toUpperCase()
})

// 流式生成中、用户停止或生成失败时不展示反馈/复制（避免对不完整内容表态）
const showActions = computed(
  () =>
    isAi.value &&
    props.showFeedback &&
    !props.message.streaming &&
    !props.message.stopped &&
    !props.message.failed,
)

/**
 * 复制到剪贴板（含 HTTP 环境降级方案）：
 * 1. 优先 navigator.clipboard（需 HTTPS / localhost 安全上下文）
 * 2. 降级 document.execCommand('copy') + 临时 textarea（HTTP 环境可用）
 */
function copyToClipboard(text: string): boolean {
  // 优先现代 API
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text).catch(() => fallbackCopy(text))
    return true
  }
  return fallbackCopy(text)
}

/** execCommand 降级复制：创建临时 textarea 选中后执行 copy */
function fallbackCopy(text: string): boolean {
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.style.position = 'fixed'
  textarea.style.opacity = '0'
  textarea.style.top = '0'
  textarea.style.left = '0'
  document.body.appendChild(textarea)
  textarea.focus()
  textarea.select()
  try {
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    document.body.removeChild(textarea)
  }
}

async function handleCopy() {
  // 富文本消息转纯文本（剥离 ** / ## 等 markdown 标记），普通消息直接用 content
  const text = props.message.richContent
    ? richToPlain(props.message.richContent)
    : props.message.content
  const success = copyToClipboard(text)
  emit('copy', success)
}

/** 正在获取预览地址的附件 ID（避免连点重复请求） */
const previewingId = ref<number | null>(null)
/** 图片附件在页面内查看（与 ProofUpload 一致：图片不走新窗口，避免被弹窗拦截） */
const imageViewerVisible = ref(false)
const imageViewerUrl = ref('')

const IMAGE_EXTS = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp']

/** 是否图片：按扩展名 / MIME 判断（文件名可能没有扩展名，故两种都看） */
function isImageFile(fileName?: string, fileType?: string): boolean {
  const name = (fileName ?? '').toLowerCase()
  const ext = name.slice(name.lastIndexOf('.') + 1)
  const type = (fileType ?? '').toLowerCase()
  return IMAGE_EXTS.includes(ext) || IMAGE_EXTS.includes(type) || type.startsWith('image/')
}

/** 打开预览地址：图片用页面内查看器，其他文件走新窗口 */
function openPreviewUrl(url: string, file: ChatAttachment) {
  if (isImageFile(file.fileName, file.fileType)) {
    imageViewerUrl.value = url
    imageViewerVisible.value = true
  } else {
    window.open(url, '_blank', 'noopener')
  }
}

/**
 * 打开附件：点击时按 fileId 现取预览地址。
 * 不能用消息状态里缓存的 fileUrl —— 上传接口返回的是 temp 目录的临时签名 URL，
 * 发消息时后端已把文件迁到正式目录并删除 temp 对象，旧地址会返回 NoSuchKey。
 * 历史消息的附件也走同一入口，保证新旧消息行为一致。
 */
async function handlePreview(file: ChatAttachment) {
  if (previewingId.value != null) return
  if (!(file.fileId > 0)) {
    if (file.fileUrl) openPreviewUrl(file.fileUrl, file)
    else ElMessage.warning('该文件暂不支持预览')
    return
  }
  previewingId.value = file.fileId
  try {
    const info = await previewFile(file.fileId)
    const url = info.previewUrl || info.fileUrl
    if (!url) {
      ElMessage.warning('该文件暂不支持预览')
      return
    }
    openPreviewUrl(url, file)
  } catch {
    ElMessage.error('预览失败，请稍后重试')
  } finally {
    previewingId.value = null
  }
}
</script>

<template>
  <div class="mb" :class="{ 'mb--ai': isAi, 'mb--user': !isAi }">
    <!-- 头像 -->
    <div class="mb__avatar" :class="isAi ? 'mb__avatar--ai' : 'mb__avatar--user'">
      <Sparkles v-if="isAi" :size="20" />
      <span v-else>{{ userInitial }}</span>
    </div>

    <!-- 气泡 + meta + actions -->
    <div class="mb__col">
      <div class="mb__bubble" :class="isAi ? 'mb__bubble--ai' : 'mb__bubble--user'">
        <div v-if="isThinking" class="mb__thinking">
          <ThinkingDots />
          <span class="mb__thinking-text">正在思考</span>
        </div>
        <template v-else>
          <!-- 离线回退回复明确标注，避免与在线回复混淆 -->
          <div v-if="message.offline" class="mb__offline">离线模式</div>
          <!-- 消息附件：后端回传 attachments 时渲染；点击按 fileId 现取预览地址（不缓存临时 URL） -->
          <div v-if="message.attachments?.length" class="mb__attach-list">
            <button
              v-for="file in message.attachments"
              :key="file.fileId"
              type="button"
              class="mb__attach"
              :title="file.fileName"
              :disabled="previewingId === file.fileId"
              @click="handlePreview(file)"
            >
              <Paperclip :size="14" />
              <span class="mb__attach-name">{{ file.fileName }}</span>
            </button>
          </div>
          <RichContentRenderer v-if="isAi && message.richContent" :content="message.richContent" />
          <p v-else class="mb__text">
            {{ message.content
            }}<span v-if="message.streaming" class="mb__caret" aria-hidden="true" />
          </p>
        </template>
      </div>

      <!-- 用户主动停止：后端未落库该条回复，明确标注避免误以为回答已完整 -->
      <div v-if="message.stopped" class="mb__stopped">已停止生成</div>

      <!-- 欢迎语是固定文案，不重复展示 AI 内容免责声明；流式生成中暂不展示 -->
      <div v-if="isAi && message.id !== 'welcome' && !message.streaming" class="mb__disclaimer">
        AI 生成内容仅供参考
      </div>

      <div class="mb__footer">
        <span class="mb__time">{{ message.time }}</span>

        <!-- 操作区（仅 ai 消息且开启反馈时显示） -->
        <div v-if="showActions" class="mb__actions">
          <button
            class="mb__action"
            :class="{ 'is-active': message.feedback === 'useful' }"
            title="有用"
            aria-label="标记为有用"
            @click="emit('feedback', 'useful')"
          >
            <ThumbsUp :size="16" />
          </button>
          <button
            class="mb__action"
            :class="{ 'is-active': message.feedback === 'useless' }"
            title="无用"
            aria-label="标记为无用"
            @click="emit('feedback', 'useless')"
          >
            <ThumbsDown :size="16" />
          </button>
          <button class="mb__action" title="复制" aria-label="复制回复内容" @click="handleCopy">
            <Copy :size="16" />
          </button>
        </div>
      </div>
    </div>

    <!-- 图片附件在页面内查看，避免新窗口被弹窗拦截或落到 OSS 错误页 -->
    <ElImageViewer
      v-if="imageViewerVisible"
      :url-list="[imageViewerUrl]"
      @close="imageViewerVisible = false"
    />
  </div>
</template>

<style scoped lang="scss">
.mb {
  display: flex;
  gap: $spacing-sm;
  max-width: 78%;

  &--user {
    flex-direction: row-reverse;
    margin-left: auto;
  }

  &__avatar {
    flex-shrink: 0;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    color: #fff;
    font-size: $font-size-sm;
    font-weight: 600;

    &--ai {
      background: linear-gradient(135deg, var(--mc-primary), var(--mc-primary-light));
    }

    &--user {
      background: linear-gradient(135deg, var(--mc-accent), var(--mc-accent-light));
    }
  }

  &__col {
    display: flex;
    flex-direction: column;
    gap: $spacing-xs;
    min-width: 0;
  }

  &--user &__col {
    align-items: flex-end;
  }

  &__bubble {
    padding: $spacing-sm $spacing-md;
    border-radius: $radius-lg;
    word-break: break-word;

    &--ai {
      background: var(--el-bg-color);
      border: 1px solid var(--el-border-color-light);
      border-top-left-radius: $radius-sm;
      box-shadow: $shadow-sm;
    }

    &--user {
      background: linear-gradient(135deg, var(--mc-primary), var(--mc-primary-light));
      color: #fff;
      border-top-right-radius: $radius-sm;
    }
  }

  &__text {
    margin: 0;
    line-height: 1.6;
    // 流式输出保留 markdown 换行，避免逐字追加时整段挤成一行
    white-space: pre-wrap;
  }

  /* 消息附件：气泡内文件条，后端回传 fileUrl 时可点击预览 */
  &__attach-list {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-bottom: $spacing-xs;
  }

  &__attach {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    max-width: 220px;
    padding: 4px 8px;
    border: none;
    border-radius: $radius-sm;
    background: var(--el-fill-color-light);
    color: var(--el-text-color-regular);
    font-family: inherit;
    font-size: $font-size-xs;
    cursor: pointer;

    &:disabled {
      cursor: default;
      opacity: 0.7;
    }
  }

  &--user &__attach {
    background: rgba(255, 255, 255, 0.18);
    color: #fff;
  }

  &__attach-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__thinking {
    display: inline-flex;
    align-items: center;
    gap: $spacing-xs;
    min-height: 22px;
  }

  &__thinking-text {
    font-size: $font-size-sm;
    color: var(--el-text-color-secondary);
  }

  &__caret {
    display: inline-block;
    width: 2px;
    height: 1em;
    margin-left: 2px;
    vertical-align: text-bottom;
    background: var(--mc-primary);
    animation: caretBlink 1s step-end infinite;
  }

  &__stopped {
    font-size: $font-size-xs;
    color: var(--el-text-color-secondary);
  }

  &__disclaimer {
    font-size: $font-size-xs;
    color: var(--el-text-color-placeholder);
    line-height: 1.6;
  }

  &__offline {
    display: inline-block;
    margin: 0 0 $spacing-xs;
    padding: 0 8px;
    border-radius: 999px;
    background: rgba($color-warning, 0.12);
    color: $color-warning;
    font-size: $font-size-xs;
    font-weight: 600;
  }

  &__footer {
    display: flex;
    align-items: center;
    gap: $spacing-sm;
    min-height: 18px;
  }

  &__time {
    font-size: $font-size-xs;
    color: var(--el-text-color-placeholder);
  }

  &__actions {
    display: flex;
    gap: 4px;
    opacity: 0;
    transition: opacity $duration-fast $ease-standard;
  }

  // 键盘聚焦时同样显示操作区（仅 hover 对键盘/触屏用户不可达）
  &:hover &__actions,
  &:focus-within &__actions {
    opacity: 1;
  }

  // 触屏设备没有 hover，操作区常驻
  @media (hover: none) {
    &__actions {
      opacity: 1;
    }
  }

  &__action {
    width: 28px;
    height: 28px;
    border: none;
    background: transparent;
    border-radius: $radius-sm;
    color: var(--el-text-color-secondary);
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    @include transition-ui;

    &:hover {
      background: var(--el-fill-color-light);
      color: var(--mc-primary);
    }

    &.is-active {
      color: var(--mc-accent);
    }
  }
}

/* 流式输出光标（状态指示，非装饰发光） */
@keyframes caretBlink {
  0%,
  100% {
    opacity: 1;
  }

  50% {
    opacity: 0;
  }
}
</style>
