<script setup lang="ts">
import {computed, onMounted, ref} from 'vue'
import type {PluginInfo} from '@shared/types'
import * as api from '@shared/api'
import {ApiError} from '@shared/http'
import {useUiStore} from '@/stores/ui'
import {pickedFile} from '@/composables/pickedFile'
import {dropServiceWorker} from '@/composables/dropServiceWorker'
import {runAndWaitForRestart} from '@/composables/serviceRestart'

const ui = useUiStore()

const loading = ref(true)
const unsupported = ref(false)
const updatingAll = ref(false)
const restarting = ref(false)
const needRestart = ref(false)
const operatingKey = ref('')
const keyword = ref('')
const activeFilter = ref('all')

const currentAniVersion = ref('')
const sourceTags = ref<string[]>([])
const pluginList = ref<PluginInfo[]>([])

const uploadDialog = ref(false)
const uploadFile = ref<File | File[] | null>(null)
const uploading = ref(false)

const deleteTarget = ref<PluginInfo | null>(null)
const replaceTarget = ref<{next: PluginInfo; existing: PluginInfo} | null>(null)
const confirmRestart = ref(false)

/** 后端 application.yaml 默认 max-file-size = 200MB */
const MAX_JAR_SIZE = 200 * 1024 * 1024

const installedCount = computed(() => pluginList.value.filter(p => p.installed).length)
const updateCount = computed(() => pluginList.value.filter(p => p.hasUpdate).length)
const updatableCount = computed(() =>
    pluginList.value.filter(p => p.installed && p.hasUpdate && p.compatible !== false).length)

const filterChips = computed(() => {
  const chips = [
    {label: '全部', value: 'all', count: pluginList.value.length},
    {label: '已安装', value: '__installed__', count: installedCount.value},
    {label: '可更新', value: '__update__', count: updateCount.value},
  ]
  for (const tag of sourceTags.value) {
    chips.push({
      label: tag,
      value: `tag:${tag}`,
      count: pluginList.value.filter(p => (p.tags ?? []).includes(tag)).length,
    })
  }
  return chips
})

const filteredPlugins = computed(() => {
  const q = keyword.value.trim().toLowerCase()
  return pluginList.value.filter(item => {
    if (activeFilter.value === '__installed__' && !item.installed) return false
    if (activeFilter.value === '__update__' && !item.hasUpdate) return false
    if (activeFilter.value.startsWith('tag:')) {
      const tag = activeFilter.value.slice(4)
      if (!(item.tags ?? []).includes(tag)) return false
    }
    if (!q) return true
    return [item.name, item.description, item.author, item.id, item.filename, typeLabel(item.type)]
        .filter(Boolean)
        .some(text => String(text).toLowerCase().includes(q))
  })
})

const TYPE_LABELS: Record<string, string> = {
  download: '下载器',
  webui: 'WebUI',
  notification: '通知',
}

function isWebUIPlugin(item?: PluginInfo | null): boolean {
  return String(item?.type || '').toLowerCase() === 'webui'
}

function typeLabel(type?: string): string {
  if (!type) return ''
  return TYPE_LABELS[String(type).toLowerCase()] || type
}

function typeColor(type?: string): string {
  const normalized = String(type || '').toLowerCase()
  if (normalized === 'webui') return 'secondary'
  if (normalized === 'download') return 'primary'
  if (normalized === 'notification') return 'info'
  return 'default'
}

function canDownload(item: PluginInfo): boolean {
  return Boolean(item.owner && item.repo && item.filename)
}

function resolveHomepage(item: PluginInfo): string {
  if (item.homepage) return item.homepage
  if (item.owner && item.repo) return `https://github.com/${item.owner}/${item.repo}`
  return ''
}

function isUnsupportedError(e: unknown): boolean {
  return e instanceof ApiError && (e.code === 404 || e.code === 405)
}

async function loadPlugins(refresh = false) {
  loading.value = true
  try {
    const data = await api.plugins(refresh)
    unsupported.value = false
    sourceTags.value = Array.isArray(data?.tags) ? data.tags : []
    pluginList.value = Array.isArray(data?.plugins) ? data.plugins : []
    currentAniVersion.value = data?.currentAniVersion || ''
  } catch (e) {
    if (isUnsupportedError(e)) {
      unsupported.value = true
      pluginList.value = []
      sourceTags.value = []
    } else {
      ui.error((e as Error).message || '加载插件列表失败')
    }
  } finally {
    loading.value = false
  }
}

async function doInstall(item: PluginInfo) {
  const key = `install:${item.filename || item.id}`
  operatingKey.value = key
  try {
    await api.installPlugin(item)
    needRestart.value = true
    ui.success(`插件「${item.name || item.filename}」安装/更新成功，请重启 ANI-RSS 后生效`)
    await loadPlugins(false)
  } finally {
    operatingKey.value = ''
  }
}

function handleInstall(item: PluginInfo) {
  // WebUI 插件互斥提醒：若本地已装其他 WebUI 插件，安装前提示将自动替换旧 WebUI
  if (isWebUIPlugin(item)) {
    const otherWebUI = pluginList.value.find(
        p => p.installed && isWebUIPlugin(p) && p.filename !== item.filename)
    if (otherWebUI) {
      replaceTarget.value = {next: item, existing: otherWebUI}
      return
    }
  }
  void doInstall(item)
}

async function confirmReplaceInstall() {
  const target = replaceTarget.value?.next
  replaceTarget.value = null
  if (!target) return
  await doInstall(target)
}

async function handleUpdateAll() {
  updatingAll.value = true
  try {
    const updated = await api.updateAllPlugins()
    if (Array.isArray(updated) && updated.length > 0) {
      needRestart.value = true
      ui.success(`已更新 ${updated.length} 个插件，请重启 ANI-RSS 后生效`)
    } else {
      ui.info('所有插件均为最新版本')
    }
    await loadPlugins(false)
  } finally {
    updatingAll.value = false
  }
}

async function handleUpload() {
  const f = pickedFile(uploadFile.value)
  if (!f) return ui.error('请先选择插件 JAR 文件')
  if (!f.name.toLowerCase().endsWith('.jar')) return ui.error('只支持 .jar 格式的插件文件')
  if (f.size > MAX_JAR_SIZE) return ui.error('插件文件超过 200MB 限制')

  uploading.value = true
  try {
    await api.uploadPlugin(f)
    uploadFile.value = null
    uploadDialog.value = false
    needRestart.value = true
    ui.success('插件上传成功，请重启 ANI-RSS 后生效')
    await loadPlugins(false)
  } finally {
    uploading.value = false
  }
}

async function confirmDeletePlugin() {
  const item = deleteTarget.value
  if (!item?.filename) return
  operatingKey.value = `del:${item.filename}`
  try {
    await api.deletePlugin(item.filename)
    deleteTarget.value = null
    needRestart.value = true
    ui.success(`插件「${item.name || item.filename}」已卸载，请重启 ANI-RSS 后生效`)
    await loadPlugins(false)
  } finally {
    operatingKey.value = ''
  }
}

async function doRestart() {
  restarting.value = true
  try {
    await dropServiceWorker()
    await runAndWaitForRestart(() => api.restart(), {
      onStarted: msg => {
        confirmRestart.value = false
        ui.success(msg || '正在重启服务，等待恢复后自动刷新…')
      },
      onTimeout: () => ui.error('等待服务重启超时，请手动刷新页面检查服务状态'),
    })
  } finally {
    restarting.value = false
  }
}

onMounted(() => void loadPlugins(false))
</script>

<template>
  <div class="plugin-settings">
    <v-alert
        v-if="needRestart"
        class="mb-4"
        density="comfortable"
        icon="mdi-alert-outline"
        type="warning"
        variant="tonal"
    >
      <div class="d-flex align-center justify-space-between flex-wrap ga-2">
        <div>
          <div class="text-body-2 font-weight-medium">插件已变更，需要重启 ANI-RSS 后生效</div>
          <div class="text-caption">新安装、更新或卸载的插件将在服务重启后自动加载或移除。</div>
        </div>
        <v-btn
            :loading="restarting"
            color="warning"
            prepend-icon="mdi-restart"
            size="small"
            variant="flat"
            @click="confirmRestart = true"
        >
          立即重启
        </v-btn>
      </div>
    </v-alert>

    <div class="d-flex align-start justify-space-between flex-wrap ga-3 mb-4">
      <div>
        <div class="d-flex align-center flex-wrap ga-2">
          <span class="text-h6">插件市场</span>
          <v-chip v-if="currentAniVersion" size="small" variant="tonal">ANI-RSS v{{ currentAniVersion }}</v-chip>
          <v-chip v-if="updateCount > 0" color="warning" size="small" variant="tonal">
            {{ updateCount }} 个可更新
          </v-chip>
        </div>
        <div class="text-caption text-medium-emphasis mt-1">
          浏览官方与社区插件源，支持下载器与 WebUI 插件的一键安装、版本检测、本地上传与在线更新。
        </div>
      </div>

      <div v-if="!unsupported" class="d-flex align-center flex-wrap ga-2">
        <v-btn
            v-if="updatableCount > 0"
            :disabled="Boolean(operatingKey) || loading"
            :loading="updatingAll"
            color="warning"
            prepend-icon="mdi-download"
            variant="flat"
            @click="handleUpdateAll"
        >
          一键更新全部 ({{ updatableCount }})
        </v-btn>
        <v-btn
            :disabled="updatingAll"
            prepend-icon="mdi-upload"
            variant="tonal"
            @click="uploadDialog = true"
        >
          上传插件
        </v-btn>
        <v-btn
            :disabled="updatingAll"
            :loading="loading"
            prepend-icon="mdi-refresh"
            variant="tonal"
            @click="loadPlugins(true)"
        >
          刷新插件源
        </v-btn>
      </div>
    </div>

    <v-alert
        v-if="unsupported"
        icon="mdi-information-outline"
        type="info"
        variant="tonal"
    >
      当前 ani-rss 后端不支持插件系统，请升级至 4.0.0 及以上版本。
    </v-alert>

    <template v-else>
      <div class="d-flex align-center justify-space-between flex-wrap ga-3 mb-4">
        <v-text-field
            v-model="keyword"
            class="plugin-search"
            clearable
            density="compact"
            hide-details
            placeholder="搜索插件名称、简介或作者..."
            prepend-inner-icon="mdi-magnify"
            variant="outlined"
        />

        <div class="d-flex align-center flex-wrap ga-1">
          <v-chip
              v-for="chip in filterChips"
              :key="chip.value"
              :color="activeFilter === chip.value ? 'primary' : undefined"
              :variant="activeFilter === chip.value ? 'flat' : 'tonal'"
              size="small"
              @click="activeFilter = chip.value"
          >
            {{ chip.label }}
            <span v-if="chip.count > 0" class="ml-1 opacity-75">{{ chip.count }}</span>
          </v-chip>
        </div>
      </div>

      <div v-if="loading" class="plugin-grid">
        <v-card v-for="i in 3" :key="i" variant="flat">
          <v-card-text>
            <v-skeleton-loader type="article"/>
          </v-card-text>
        </v-card>
      </div>

      <v-card v-else-if="filteredPlugins.length === 0" variant="flat">
        <v-card-text class="text-center py-8 text-medium-emphasis">
          没有匹配的插件
        </v-card-text>
      </v-card>

      <div v-else class="plugin-grid">
        <v-card
            v-for="item in filteredPlugins"
            :key="item.filename || item.id || item.name"
            class="plugin-card d-flex flex-column"
            variant="flat"
        >
          <v-card-text class="d-flex flex-column flex-grow-1 ga-2">
            <div class="d-flex align-start justify-space-between ga-2">
              <div class="d-flex align-center flex-wrap ga-1 min-w-0">
                <span class="text-subtitle-2 font-weight-bold">{{ item.name || item.filename }}</span>
                <v-chip
                    v-if="typeLabel(item.type)"
                    :color="typeColor(item.type)"
                    size="x-small"
                    variant="tonal"
                >
                  {{ typeLabel(item.type) }}
                </v-chip>
                <v-chip v-if="item.installed && !item.hasUpdate" color="success" size="x-small" variant="tonal">
                  已安装
                </v-chip>
                <v-chip v-else-if="item.hasUpdate" color="warning" size="x-small" variant="tonal">
                  有更新
                </v-chip>
                <v-chip v-if="item.compatible === false" color="error" size="x-small" variant="tonal">
                  版本不兼容
                </v-chip>
              </div>
              <v-btn
                  v-if="resolveHomepage(item)"
                  :href="resolveHomepage(item)"
                  density="compact"
                  icon="mdi-open-in-new"
                  rel="noopener noreferrer"
                  size="small"
                  target="_blank"
                  title="查看 GitHub 仓库"
                  variant="text"
              />
            </div>

            <div class="text-body-2 text-medium-emphasis flex-grow-1">
              {{ item.description || '暂无简介' }}
            </div>

            <div class="d-flex align-center flex-wrap ga-3 text-caption text-medium-emphasis">
              <span v-if="item.author">作者：{{ item.author }}</span>
              <span v-if="item.hasUpdate" class="text-warning font-weight-medium">
                v{{ item.installedVersion || '?' }} → v{{ item.version }}
              </span>
              <span v-else-if="item.installed && item.installedVersion">
                当前 v{{ item.installedVersion }}
              </span>
              <span v-else-if="item.version">
                最新 v{{ item.version }}
              </span>
              <span v-if="item.minVersion" :class="{'text-error font-weight-medium': item.compatible === false}">
                需 ANI-RSS ≥ {{ item.minVersion }}
              </span>
            </div>

            <v-divider class="my-1"/>

            <div class="d-flex align-center justify-space-between flex-wrap ga-2">
              <div class="d-flex align-center flex-wrap ga-1">
                <v-chip v-for="tag in (item.tags || [])" :key="tag" size="x-small" variant="outlined">
                  {{ tag }}
                </v-chip>
              </div>

              <div class="d-flex align-center ga-1">
                <v-btn
                    v-if="item.installed"
                    :disabled="Boolean(operatingKey)"
                    :loading="operatingKey === `del:${item.filename}`"
                    color="error"
                    size="small"
                    variant="text"
                    @click="deleteTarget = item"
                >
                  卸载
                </v-btn>
                <v-btn
                    v-if="canDownload(item)"
                    :color="item.hasUpdate ? 'warning' : (item.installed ? undefined : 'primary')"
                    :disabled="Boolean(operatingKey) || item.compatible === false"
                    :loading="operatingKey === `install:${item.filename || item.id}`"
                    :variant="item.installed && !item.hasUpdate ? 'tonal' : 'flat'"
                    size="small"
                    @click="handleInstall(item)"
                >
                  {{ item.hasUpdate ? '更新' : (item.installed ? '重装' : '安装') }}
                </v-btn>
              </div>
            </div>
          </v-card-text>
        </v-card>
      </div>
    </template>

    <!-- 上传插件弹窗 -->
    <v-dialog v-model="uploadDialog" max-width="460">
      <v-card>
        <v-card-title>上传本地插件</v-card-title>
        <v-card-text>
          <div class="text-caption text-medium-emphasis mb-3">
            选择扩展名为 <code>.jar</code> 的插件文件上传至 <code>plugins/</code> 目录。
            支持下载器插件与 WebUI 界面插件，上传后需重启 ANI-RSS 生效。
          </div>
          <v-file-input
              v-model="uploadFile"
              accept=".jar"
              density="comfortable"
              label="选择插件 .jar 文件"
              prepend-icon="mdi-puzzle-outline"
              show-size
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer/>
          <v-btn :disabled="uploading" variant="text" @click="uploadDialog = false">取消</v-btn>
          <v-btn :disabled="!pickedFile(uploadFile)" :loading="uploading" color="primary" variant="flat"
                 @click="handleUpload">
            上传
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- 替换 WebUI 插件确认弹窗 -->
    <v-dialog :model-value="Boolean(replaceTarget)" max-width="440" @update:model-value="replaceTarget = null">
      <v-card>
        <v-card-title>替换 WebUI 插件</v-card-title>
        <v-card-text>
          <p class="mb-0">
            当前已安装其他 WebUI 插件「{{ replaceTarget?.existing.name || replaceTarget?.existing.filename }}」，
            安装「{{ replaceTarget?.next.name || replaceTarget?.next.filename }}」将自动替换旧的 WebUI 插件，重启后生效。是否继续？
          </p>
        </v-card-text>
        <v-card-actions>
          <v-spacer/>
          <v-btn variant="text" @click="replaceTarget = null">取消</v-btn>
          <v-btn :loading="Boolean(operatingKey)" color="warning" variant="flat" @click="confirmReplaceInstall">
            继续替换
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- 卸载确认弹窗 -->
    <v-dialog :model-value="Boolean(deleteTarget)" max-width="420" @update:model-value="deleteTarget = null">
      <v-card>
        <v-card-title>卸载插件</v-card-title>
        <v-card-text>
          <p class="mb-0">
            确定卸载{{ isWebUIPlugin(deleteTarget) ? ' WebUI ' : '' }}插件「{{ deleteTarget?.name || deleteTarget?.filename }}」（<code>{{ deleteTarget?.filename }}</code>）吗？
          </p>
          <p class="text-caption text-medium-emphasis mt-2 mb-0">
            {{ isWebUIPlugin(deleteTarget)
              ? '卸载并重启 ANI-RSS 后将恢复默认内置界面。'
              : '卸载后需重启 ANI-RSS 生效。' }}
          </p>
        </v-card-text>
        <v-card-actions>
          <v-spacer/>
          <v-btn variant="text" @click="deleteTarget = null">取消</v-btn>
          <v-btn :loading="Boolean(operatingKey)" color="error" variant="flat" @click="confirmDeletePlugin">
            确认卸载
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- 重启确认弹窗 -->
    <v-dialog v-model="confirmRestart" max-width="400">
      <v-card>
        <v-card-title>重启服务</v-card-title>
        <v-card-text>
          <p class="mb-0">立即重启 ANI-RSS 以加载最新插件变更？重启期间页面将短暂断开。</p>
          <p class="text-caption text-medium-emphasis mt-2 mb-0">
            Windows 的 .exe 版本不支持网页重启，请手动重启程序。
          </p>
        </v-card-text>
        <v-card-actions>
          <v-spacer/>
          <v-btn variant="text" @click="confirmRestart = false">稍后手动重启</v-btn>
          <v-btn :loading="restarting" color="warning" variant="flat" @click="doRestart">立即重启</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.plugin-search {
    width: 280px;
    max-width: 100%;
    flex: 0 1 280px;
}

.plugin-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(290px, 1fr));
    gap: 14px;
}

.plugin-card {
    border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}
</style>
