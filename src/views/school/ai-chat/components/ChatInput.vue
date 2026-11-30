<script setup lang="ts">
/**
 * ChatInput - 输入区
 *
 * - textarea 自适应高度（max 120px）
 * - 附件上传（10MB 限制，预览/删除）
 * - 语音输入（useVoiceInput，实时回显 transcript，权限/不支持降级提示）
 * - Enter 发送 / Shift+Enter 换行
 */
import type { ChatAttachment } from '../ai-chat.types'
import { ElMessage } from 'element-plus'
import { Mic, Paperclip, Send, Square, X } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { uploadFile } from '@/shared/api/common'
import { useVoiceInput } from '../composables/useVoiceInput'

const props = defineProps<{
  loading: boolean
  /** 助手正在流式输出：发送键切换为「停止生成」 */
  streaming?: boolean
}>()

const emit = defineEmits<{
  /** attachments 为已上传成功的附件（fileId 来自 POST /common/upload） */
  send: [text: string, attachments: ChatAttachment[]]
  stop: []
  voiceToggle: []
}>()

const MAX_FILE_SIZE = 10 * 1024 * 1024 // 10MB

/** 待发送附件：选择后立即上传，fileId 有值才算可发送 */
interface PendingAttachment extends ChatAttachment {
  uploading: boolean
  failed?: boolean
}

const inputValue = ref('')
const attachments = ref<PendingAttachment[]>([])
const textareaRef = ref<HTMLTextAreaElement | null>(null)
const fileInputRef = ref<HTMLInputElement | null>(null)

const {
  isRecording,
  transcript,
  isSupported: voiceSupported,
  unsupportedHint: voiceUnsupportedHint,
  toggle: toggleVoice,
} = useVoiceInput({
  onFinal: (text) => {
    if (!text) return
    inputValue.value = inputValue.value ? `${inputValue.value} ${text}`.trim() : text
  },
  onError: (msg) => ElMessage.warning(msg),
})

const displayText = computed(() => (isRecording.value ? transcript.value : inputValue.value))

function onInput(e: Event) {
  const target = e.target as HTMLTextAreaElement
  inputValue.value = target.value
  autoResize()
}

/** 附件上传中不允许发送，避免带着未拿到 fileId 的文件发出 */
const isUploading = computed(() => attachments.value.some((a) => a.uploading))

const canSend = computed(
  () => inputValue.value.trim().length > 0 && !props.loading && !isUploading.value,
)

/** textarea 自适应高度 */
function autoResize() {
  const el = textareaRef.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${Math.min(el.scrollHeight, 120)}px`
}

function handleKeydown(e: KeyboardEvent) {
  // Enter 发送，Shift+Enter 换行
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    handleSend()
  }
}

function handleSend() {
  const text = inputValue.value.trim()
  if (!text || props.loading || isUploading.value) return
  // 只发上传成功的附件；失败项已被用户移除或忽略
  const ready = attachments.value.filter((a) => a.fileId > 0)
  emit('send', text, ready)
  // 清空
  inputValue.value = ''
  attachments.value = []
  nextTickReset()
}

function nextTickReset() {
  // 重置 textarea 高度
  requestAnimationFrame(() => {
    const el = textareaRef.value
    if (el) el.style.height = 'auto'
  })
}

/** 附件选择：立即上传拿 fileId，发送时只提交 ID */
async function handleFileChange(e: Event) {
  const input = e.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  // 重置 input 以便重复选择同一文件
  input.value = ''
  // 文件选择器关闭后焦点会落到 body，主动还给输入框，上传期间也能继续输入
  textareaRef.value?.focus()
  for (const file of files) {
    if (file.size > MAX_FILE_SIZE) {
      ElMessage.error(`文件「${file.name}」超过 10MB 限制`)
      continue
    }
    const idx =
      attachments.value.push({
        fileId: 0,
        fileName: file.name,
        fileType: file.type,
        fileSize: file.size,
        uploading: true,
      }) - 1
    try {
      const res = await uploadFile({ file, type: 'other', module: 'ai_chat' })
      const item = attachments.value[idx]
      if (!item) continue
      item.fileId = res.fileId
      item.fileUrl = res.fileUrl
      item.uploading = false
    } catch {
      // 响应拦截器已提示业务错误，这里只标记该文件，避免把未上传成功的附件发出去
      const item = attachments.value[idx]
      if (!item) continue
      item.uploading = false
      item.failed = true
    }
  }
}

/** 附件状态文案：上传中 / 上传失败 / 文件大小 */
function attachmentStatus(item: PendingAttachment): string {
  if (item.failed) return '上传失败'
  if (item.uploading) return '上传中…'
  return formatSize(item.fileSize ?? 0)
}

function removeAttachment(idx: number) {
  attachments.value.splice(idx, 1)
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function handleVoiceClick() {
  if (!voiceSupported.value) {
    ElMessage.warning(voiceUnsupportedHint.value)
    return
  }
  toggleVoice()
  emit('voiceToggle')
}
</script>

<template>
  <div class="ci">
    <div class="ci__inner">
      <!-- 语音录制状态条 -->
      <Transition name="voice">
        <div v-if="isRecording" class="ci__voice-status">
          <span class="ci__voice-dot" />
          正在聆听…{{ transcript ? `「${transcript}」` : '' }}
        </div>
      </Transition>

      <!-- 附件预览条 -->
      <Transition name="attach">
        <div v-if="attachments.length" class="ci__attach">
          <div v-for="(file, i) in attachments" :key="i" class="ci__attach-item">
            <Paperclip :size="16" />
            <span class="ci__attach-name" :title="file.fileName">{{ file.fileName }}</span>
            <span
              class="ci__attach-size"
              :class="{ 'is-failed': file.failed, 'is-uploading': file.uploading }"
            >
              {{ attachmentStatus(file) }}
            </span>
            <button class="ci__attach-remove" title="移除" @click="removeAttachment(i)">
              <X :size="16" />
            </button>
          </div>
        </div>
      </Transition>

      <!-- 输入栏 -->
      <div class="ci__bar" :class="{ 'is-recording': isRecording }">
        <!-- 附件按钮 -->
        <button
          class="ci__btn"
          title="添加附件"
          aria-label="添加附件"
          @click="fileInputRef?.click()"
        >
          <Paperclip :size="20" />
        </button>
        <input
          ref="fileInputRef"
          type="file"
          multiple
          class="ci__file-input"
          @change="handleFileChange"
        />

        <!-- 语音按钮 -->
        <button
          class="ci__btn"
          :class="{ 'is-recording': isRecording }"
          :title="voiceSupported ? '语音输入' : voiceUnsupportedHint"
          :aria-label="voiceSupported ? '语音输入' : voiceUnsupportedHint"
          @click="handleVoiceClick"
        >
          <Mic :size="20" />
        </button>

        <!-- textarea -->
        <textarea
          ref="textareaRef"
          :value="displayText"
          class="ci__textarea"
          rows="1"
          placeholder="输入你的问题…（Enter 发送，Shift+Enter 换行）"
          @input="onInput"
          @keydown="handleKeydown"
        />

        <!-- 流式生成中：发送键切换为停止，避免用户误以为无法中断 -->
        <button
          v-if="props.streaming"
          class="ci__send ci__send--stop"
          title="停止生成"
          aria-label="停止生成"
          @click="emit('stop')"
        >
          <Square :size="16" />
        </button>
        <!-- 发送按钮 -->
        <button
          v-else
          class="ci__send"
          :disabled="!canSend"
          title="发送"
          aria-label="发送"
          @click="handleSend"
        >
          <Send :size="20" />
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.ci {
  flex-shrink: 0;
  padding: $spacing-md $spacing-xl $spacing-lg;
  background: var(--el-bg-color);
  border-top: 1px solid var(--el-border-color-lighter);

  // 与消息列共用同一左边界
  &__inner {
    width: 100%;
  }

  &__voice-status {
    display: flex;
    align-items: center;
    gap: $spacing-sm;
    padding: $spacing-xs $spacing-md;
    margin-bottom: $spacing-sm;
    background: rgba($color-danger, 0.08);
    border-radius: $radius-base;
    font-size: $font-size-sm;
    color: $color-danger-text;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__voice-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: $color-danger;
    flex-shrink: 0;
    animation: voicePulse 1s $ease-standard infinite;
  }

  &__attach {
    display: flex;
    flex-wrap: wrap;
    gap: $spacing-xs;
    margin-bottom: $spacing-sm;
  }

  &__attach-item {
    display: inline-flex;
    align-items: center;
    gap: $spacing-xs;
    padding: $spacing-xs $spacing-sm;
    background: var(--el-fill-color-light);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: $radius-base;
    font-size: $font-size-xs;
    color: var(--el-text-color-regular);
    max-width: 240px;
  }

  &__attach-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__attach-size {
    color: var(--el-text-color-secondary);
    flex-shrink: 0;

    &.is-failed {
      color: $color-danger-text;
    }

    &.is-uploading {
      color: var(--mc-primary);
    }
  }

  &__attach-remove {
    border: none;
    background: transparent;
    color: var(--el-text-color-secondary);
    cursor: pointer;
    display: flex;
    padding: 0;

    &:hover {
      color: $color-danger-text;
    }
  }

  &__bar {
    display: flex;
    align-items: flex-end;
    gap: $spacing-sm;
    padding: 6px $spacing-sm;
    background: var(--el-bg-color-page);
    border: 1px solid var(--el-border-color);
    border-radius: $radius-xl;
    transition:
      border-color $duration-fast $ease-standard,
      box-shadow $duration-fast $ease-standard;

    &:hover {
      border-color: var(--el-border-color-hover);
    }

    &:focus-within {
      border-color: var(--mc-primary);
      box-shadow: 0 0 0 3px var(--el-color-primary-light-9);
    }

    &.is-recording {
      border-color: $color-danger;
    }
  }

  &__file-input {
    display: none;
  }

  &__btn {
    flex-shrink: 0;
    width: 36px;
    height: 36px;
    border: none;
    background: transparent;
    border-radius: $radius-base;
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

    &.is-recording {
      color: $color-danger-text;
      background: rgba($color-danger, 0.1);
    }
  }

  &__textarea {
    flex: 1;
    display: block;
    box-sizing: border-box;
    border: none;
    outline: none;
    background: transparent;
    resize: none;
    font-family: inherit;
    font-size: 14px;
    line-height: 24px;
    color: var(--el-text-color-primary);
    min-height: 40px;
    max-height: 120px;
    padding: $spacing-sm $spacing-xs;
    min-width: 0;

    &::placeholder {
      color: var(--el-text-color-placeholder);
      font-size: 14px;
    }
  }

  &__send {
    flex-shrink: 0;
    width: 36px;
    height: 36px;
    border: none;
    border-radius: 50%;
    background: linear-gradient(135deg, var(--mc-accent), var(--mc-accent-light));
    color: #fff;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    @include transition-ui;

    &:hover:not(:disabled) {
      transform: scale(1.05);
    }

    &:disabled {
      background: var(--el-fill-color);
      color: var(--el-text-color-placeholder);
      cursor: not-allowed;
    }

    &--stop {
      background: var(--el-fill-color-dark);
      color: var(--el-text-color-primary);

      &:hover {
        transform: none;
      }
    }
  }
}

/* 语音录制状态脉冲（状态指示，非装饰发光） */
@keyframes voicePulse {
  0%,
  100% {
    opacity: 0.5;
    transform: scale(1);
  }

  50% {
    opacity: 1;
    transform: scale(1.3);
  }
}

.voice-enter-active,
.voice-leave-active,
.attach-enter-active,
.attach-leave-active {
  @include transition-ui;
}

.voice-enter-from,
.voice-leave-to,
.attach-enter-from,
.attach-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

@media (max-width: 768px) {
  /* 输入栏贴视口底部，补上 iPhone 全面屏底部安全区，避免发送按钮被横条压住 */
  .ci {
    padding-bottom: calc(#{$spacing-lg} + env(safe-area-inset-bottom, 0px));
  }
}
</style>
