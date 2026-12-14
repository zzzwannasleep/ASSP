<script setup lang="ts">
import {nextTick, onBeforeUnmount, onMounted, ref, watch} from 'vue'
import {useRouter} from 'vue-router'
import {toApiFile} from '@shared/http'
import {formatEpisodes, formatPercent, formatSize, fromNow} from '@shared/format'
import {useDashboard} from '@/composables/useDashboard'
import {usePrefsStore} from '@/stores/prefs'
import AniSkeleton from '@/components/ani/AniSkeleton.vue'

/**
 * 二次元（ACG）总览页：
 *  - 首屏「今日放送」影院级横向海报轨道（边缘渐隐、悬停缩放、玻璃评分与进度条）
 *  - 四格磨砂 Bento 指标卡（语义色图标徽章 + 悬停微浮）
 *  - 双栏玻璃动态面板（下载中实时进度 + 疑似停更带封面缩略图）
 */
const d = useDashboard()
const prefs = usePrefsStore()
const router = useRouter()

const cover = (c?: string) => (c ? toApiFile(c) : '')

function epRatio(cur?: number, total?: number): number | null {
  if (!total || total <= 0) return null
  return Math.max(0, Math.min(100, Math.round(((cur ?? 0) / total) * 100)))
}

const KPI_TONE: Record<string, string> = {
  total: 'primary',
  enabled: 'success',
  downloading: 'info',
  seeding: 'secondary',
}

/* ── 海报轨道左右翻页与边缘渐隐 ── */
const rail = ref<HTMLElement>()
const canLeft = ref(false)
const canRight = ref(false)

function sync() {
  const el = rail.value
  if (!el) return
  canLeft.value = el.scrollLeft > 1
  canRight.value = el.scrollLeft < el.scrollWidth - el.clientWidth - 1
}

function page(dir: 1 | -1) {
  const el = rail.value
  if (!el) return
  const first = el.querySelector<HTMLElement>('.rail-item')
  if (!first) return
  const next = first.nextElementSibling as HTMLElement | null
  const pitch = next ? next.offsetLeft - first.offsetLeft : first.offsetWidth + 18
  const step = Math.max(1, Math.floor(el.clientWidth / pitch) - 1)
  el.scrollTo({left: (Math.round(el.scrollLeft / pitch) + dir * step) * pitch, behavior: 'smooth'})
}

function onWheel(e: WheelEvent) {
  const el = rail.value
  if (!el || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return
  const max = el.scrollWidth - el.clientWidth
  if (max <= 0) return
  if (e.deltaY < 0 ? el.scrollLeft <= 0 : el.scrollLeft >= max - 1) return
  e.preventDefault()
  el.scrollLeft += e.deltaY
}

watch(() => d.today.value.length, () => nextTick(sync))
onMounted(() => {
  sync()
  window.addEventListener('resize', sync)
})
onBeforeUnmount(() => window.removeEventListener('resize', sync))
</script>

<template>
  <div class="dash-wrap">
    <!-- ── 首屏标题条 ── -->
    <header class="hero-head">
      <div class="hero-left">
        <div class="hero-title-row">
          <h1 class="hero-title">{{ d.todayLabel.value || '今天' }}</h1>
          <span v-if="d.today.value.length" class="hero-count">{{ d.today.value.length }} 部</span>
        </div>
      </div>

      <div class="hero-actions">
        <v-btn
            :loading="d.ani.loading"
            class="glass-btn"
            prepend-icon="mdi-refresh"
            variant="flat"
            @click="d.ani.refreshAll()"
        >
          刷新
        </v-btn>
        <v-btn
            append-icon="mdi-arrow-right"
            class="glass-btn"
            color="primary"
            to="/subscriptions"
            variant="flat"
        >
          全部订阅
        </v-btn>
      </div>
    </header>

    <!-- ── 今日放送横向海报轨道 ── -->
    <div :class="{'has-left': canLeft, 'has-right': canRight}" class="rail-wrap mb-6">
      <div ref="rail" class="rail" @scroll.passive="sync" @wheel="onWheel">
        <template v-if="d.firstLoad.value">
          <div v-for="i in 6" :key="i" class="rail-item">
            <div class="sk" style="aspect-ratio: .7; width: 100%; border-radius: 14px"/>
          </div>
        </template>

        <template v-else-if="d.today.value.length">
          <div
              v-for="(a, i) in d.today.value"
              :key="a.id"
              :style="{'--i': i}"
              class="rail-item ani-in"
              @click="router.push('/subscriptions')"
          >
            <!-- ani-lift 挂在有圆角的 .tile 上，确保悬停阴影严格贴合圆角 -->
            <div class="tile ani-lift">
              <v-img :alt="a.title" :src="cover(a.cover)" aspect-ratio="0.7" class="tile-art" cover>
                <template #placeholder>
                  <div class="fill-height d-flex align-center justify-center bg-surface-variant">
                    <v-icon class="opacity-50" icon="mdi-image-outline" size="28"/>
                  </div>
                </template>
              </v-img>

              <!-- 顶部磨砂角标：字幕组 & 评分 -->
              <div class="tile-top">
                <span v-if="a.subgroup" class="tile-chip tile-chip--sub">{{ a.subgroup }}</span>
                <span v-else-if="a.ova" class="tile-chip tile-chip--sub">OVA</span>
                <span v-else/>
                <span v-if="prefs.showScore && a.score" class="tile-chip tile-chip--score">
                  <v-icon color="#fbbf24" icon="mdi-star" size="12"/>
                  {{ a.score.toFixed(1) }}
                </span>
              </div>

              <!-- 底部标题、集数与进度细条 -->
              <div class="tile-veil">
                <div :title="a.title" class="tile-title">{{ a.title }}</div>
                <div class="tile-meta">
                  <span class="tile-ep">{{ formatEpisodes(a.currentEpisodeNumber, a.totalEpisodeNumber) }}</span>
                  <span v-if="epRatio(a.currentEpisodeNumber, a.totalEpisodeNumber) !== null" class="tile-pct">
                    {{ epRatio(a.currentEpisodeNumber, a.totalEpisodeNumber) }}%
                  </span>
                </div>
                <div v-if="epRatio(a.currentEpisodeNumber, a.totalEpisodeNumber) !== null" class="tile-bar">
                  <div :style="{width: `${epRatio(a.currentEpisodeNumber, a.totalEpisodeNumber)}%`}"
                       class="tile-bar-fill"/>
                </div>
              </div>
            </div>
          </div>
        </template>

        <v-empty-state v-else class="w-100" icon="mdi-sleep" text="今天没有番要更新，去看看别的吧" title="今天休息"/>
      </div>

      <v-btn
          :disabled="!canLeft"
          aria-label="往左翻"
          class="rail-nav rail-nav--l"
          density="comfortable"
          icon="mdi-chevron-left"
          variant="text"
          @click="page(-1)"
      />
      <v-btn
          :disabled="!canRight"
          aria-label="往右翻"
          class="rail-nav rail-nav--r"
          density="comfortable"
          icon="mdi-chevron-right"
          variant="text"
          @click="page(1)"
      />
    </div>

    <!-- ── 四格磨砂 Bento 指标卡 ── -->
    <div class="kpi-grid mb-6">
      <router-link
          v-for="(s, i) in d.stats.value"
          :key="s.key"
          :style="{'--i': i}"
          :to="s.to"
          class="kpi-card ani-in ani-lift"
      >
        <span :class="`kpi-icon--${KPI_TONE[s.key] || 'primary'}`" class="kpi-icon">
          <v-icon :icon="s.icon" size="20"/>
        </span>
        <div class="kpi-body">
          <div class="kpi-val">{{ s.value }}</div>
          <div class="kpi-label">{{ s.label }}</div>
        </div>
        <v-icon class="kpi-arrow" icon="mdi-arrow-right" size="16"/>
      </router-link>
    </div>

    <!-- ── 双栏动态面板：下载中 & 疑似停更 ── -->
    <div class="two-col pb-6">
      <!-- 下载中 -->
      <section class="sec-panel">
        <div class="sec-head">
          <div class="sec-head-left">
            <span class="sec-icon sec-icon--info">
              <v-icon icon="mdi-download" size="17"/>
            </span>
            <h2 class="sec-title">下载中</h2>
            <span v-if="d.torrents.downloading.length" class="sec-count sec-count--info">
              {{ d.torrents.downloading.length }}
            </span>
          </div>
          <router-link class="sec-link touch-link" to="/downloads">
            全部任务
            <v-icon icon="mdi-arrow-right" size="14"/>
          </router-link>
        </div>

        <div v-if="d.torrents.downloading.length" class="dl-list">
          <div
              v-for="(t, i) in d.torrents.downloading.slice(0, 6)"
              :key="t.hash"
              :style="{'--i': i}"
              class="dl-row ani-in"
          >
            <div class="dl-row-top">
              <div :title="t.name" class="dl-name">{{ t.name }}</div>
              <span class="dl-pct">{{ formatPercent(t.progress) }}</span>
            </div>
            <v-progress-linear
                :model-value="t.progress"
                class="mt-2 dl-progress"
                color="primary"
                height="6"
                rounded
            />
            <div class="dl-row-sub">
              <span v-if="t.state" class="dl-state">{{ t.state }}</span>
              <span v-if="t.size" class="dl-size">{{ formatSize(t.completed) }} / {{ formatSize(t.size) }}</span>
            </div>
          </div>
        </div>
        <div v-else class="empty-box">
          <v-icon class="opacity-45" icon="mdi-check-circle-outline" size="22"/>
          <span>{{ d.downloadsHint.value }}</span>
        </div>
      </section>

      <!-- 疑似停更 -->
      <section class="sec-panel">
        <div class="sec-head">
          <div class="sec-head-left">
            <span class="sec-icon sec-icon--warning">
              <v-icon icon="mdi-clock-outline" size="17"/>
            </span>
            <h2 class="sec-title">疑似停更</h2>
            <span v-if="d.stalled.value.length" class="sec-count sec-count--warning">
              {{ d.stalled.value.length }}
            </span>
          </div>
          <router-link class="sec-link touch-link" to="/subscriptions">
            查看订阅
            <v-icon icon="mdi-arrow-right" size="14"/>
          </router-link>
        </div>

        <div v-if="d.stalled.value.length" class="dl-list">
          <div
              v-for="(a, i) in d.stalled.value.slice(0, 6)"
              :key="a.id"
              :style="{'--i': i}"
              class="stalled-row ani-in"
              @click="router.push('/subscriptions')"
          >
            <div class="stalled-thumb">
              <v-img :alt="a.title" :src="cover(a.cover)" aspect-ratio="0.72" cover>
                <template #placeholder>
                  <div class="fill-height d-flex align-center justify-center bg-surface-variant">
                    <v-icon class="opacity-45" icon="mdi-image-outline" size="16"/>
                  </div>
                </template>
              </v-img>
            </div>
            <div class="stalled-body">
              <div :title="a.title" class="dl-name">{{ a.title }}</div>
              <div class="stalled-meta">
                <span>{{ formatEpisodes(a.currentEpisodeNumber, a.totalEpisodeNumber) }}</span>
                <span class="opacity-45">·</span>
                <span>最后更新 {{ fromNow(a.lastDownloadTime) }}</span>
              </div>
            </div>
          </div>
        </div>
        <div v-else class="empty-box">
          <v-icon class="opacity-45" icon="mdi-fire" size="22"/>
          <span>字幕组都很勤快，暂无疑似停更番剧。</span>
        </div>
      </section>
    </div>

    <div v-if="d.firstLoad.value" class="dl-list mt-4">
      <AniSkeleton :count="3" shape="row"/>
    </div>
  </div>
</template>

<style scoped>
.dash-wrap {
    width: 100%;
    max-width: none;
    padding: 12px 20px 32px;
}

@media (max-width: 599.98px) {
    .dash-wrap {
        padding: 8px 12px 24px;
    }
}

/* ── 首屏标题区 ── */
.hero-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 12px;
    margin-bottom: 14px;
}

.hero-left {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
}

.hero-title-row {
    display: flex;
    align-items: baseline;
    gap: 10px;
    flex-wrap: wrap;
}

.hero-title {
    font-family: var(--ani-font-title, inherit);
    font-size: clamp(1.5rem, 3.2vw, 2.1rem);
    font-weight: 800;
    line-height: 1.15;
    letter-spacing: -0.01em;
    white-space: nowrap;
}

.hero-count {
    display: inline-flex;
    align-items: center;
    height: 24px;
    padding: 0 9px;
    border-radius: var(--acg-r-sm, 6px);
    font-size: 0.76rem;
    font-weight: 650;
    font-variant-numeric: tabular-nums;
    background: var(--acg-surface);
    border: 1px solid var(--acg-border);
}

.hero-actions {
    display: flex;
    align-items: center;
    gap: 8px;
}

.glass-btn {
    border-radius: var(--acg-r-md, 10px) !important;
}

.glass-btn:not(.bg-primary) {
    background: var(--acg-surface) !important;
    border: 1px solid var(--acg-border) !important;
}

@media (hover: hover) {
    .glass-btn:not(.bg-primary):hover {
        background: var(--acg-surface-hover) !important;
        border-color: var(--acg-border-strong) !important;
    }
}

/* ── 横向海报轨道 ── */
.rail-wrap {
    position: relative;
    margin-inline: -8px;
}

.rail {
    display: flex;
    gap: 16px;
    overflow-x: auto;
    padding: 10px 10px 18px;
    scrollbar-width: none;
}

@media (min-width: 960px) {
    .rail {
        gap: 20px;
        padding: 12px 10px 20px;
    }
}

.rail::-webkit-scrollbar {
    display: none;
}

/* 左右可滚边缘微柔渐隐，视觉更精致 */
.rail-wrap.has-right .rail {
    -webkit-mask-image: linear-gradient(90deg, #000 0%, #000 calc(100% - 42px), transparent 100%);
    mask-image: linear-gradient(90deg, #000 0%, #000 calc(100% - 42px), transparent 100%);
}

.rail-wrap.has-left .rail {
    -webkit-mask-image: linear-gradient(90deg, transparent 0%, #000 42px, #000 100%);
    mask-image: linear-gradient(90deg, transparent 0%, #000 42px, #000 100%);
}

.rail-wrap.has-left.has-right .rail {
    -webkit-mask-image: linear-gradient(90deg, transparent 0%, #000 42px, #000 calc(100% - 42px), transparent 100%);
    mask-image: linear-gradient(90deg, transparent 0%, #000 42px, #000 calc(100% - 42px), transparent 100%);
}

.rail-nav {
    position: absolute;
    top: 50%;
    z-index: 3;
    transform: translateY(-50%);
    color: rgb(var(--v-theme-on-surface));
    background: var(--acg-surface-elevated) !important;
    border: 1px solid var(--acg-border-strong);
    border-radius: var(--acg-r-md, 10px) !important;
    box-shadow: var(--acg-shadow);
    opacity: .92;
    transition: opacity .2s ease, transform .22s var(--m-ease-spring), border-color .18s ease;
}

.rail-nav:hover {
    opacity: 1;
    border-color: rgba(var(--v-theme-primary), 0.55);
    transform: translateY(-50%) scale(1.1);
}

.rail-nav:active:not(:disabled) {
    transform: translateY(-50%) scale(0.95);
}

.rail-nav:disabled {
    opacity: 0;
    pointer-events: none;
}

.rail-nav--l {
    left: 12px;
}

.rail-nav--r {
    right: 12px;
}

@media (hover: none) {
    .rail-nav {
        display: none;
    }
}

.rail-item {
    flex: 0 0 148px;
    cursor: pointer;
}

@media (min-width: 960px) {
    .rail-item {
        flex: 0 0 168px;
    }
}

.tile {
    position: relative;
    border-radius: var(--acg-r-lg, 14px);
    overflow: hidden;
    border: 1px solid var(--acg-border-strong);
    box-shadow: var(--acg-shadow);
    background: rgb(var(--v-theme-surface-variant));
}

.tile-art {
    border-radius: inherit;
}

.tile-art :deep(img) {
    transition: transform 440ms var(--m-ease);
}

@media (hover: hover) {
    .tile:hover {
        border-color: rgba(var(--v-theme-primary), 0.72);
    }

    .tile:hover .tile-art :deep(img) {
        transform: scale(1.06);
    }
}

.tile:active {
    transform: translateY(-2px) scale(0.985);
}

.tile-top {
    position: absolute;
    inset: 8px 8px auto 8px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    pointer-events: none;
}

.tile-chip {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    height: 22px;
    padding: 0 7px;
    border-radius: var(--acg-r-sm, 6px);
    font-size: 0.68rem;
    font-weight: 650;
    color: #fff;
    background: rgba(12, 18, 34, 0.78);
    border: 1px solid rgba(255, 255, 255, 0.18);
    font-variant-numeric: tabular-nums;
}

.tile-chip--sub {
    max-width: 100px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.tile-veil {
    position: absolute;
    inset: auto 0 0 0;
    border-radius: 0 0 var(--acg-r-lg, 14px) var(--acg-r-lg, 14px);
    padding: 32px 11px 10px;
    background: linear-gradient(180deg, transparent 0%, rgba(6, 10, 20, .58) 44%, rgba(6, 10, 20, .92) 100%);
    color: #fff;
}

.tile-title {
    font-size: 0.84rem;
    font-weight: 650;
    line-height: 1.3;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    text-shadow: 0 1px 3px rgba(0, 0, 0, .6);
}

.tile-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: 4px;
    font-size: 0.7rem;
    color: rgba(255, 255, 255, 0.82);
    font-variant-numeric: tabular-nums;
}

.tile-pct {
    opacity: 0.72;
}

.tile-bar {
    height: 3px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.22);
    overflow: hidden;
    margin-top: 6px;
}

.tile-bar-fill {
    height: 100%;
    border-radius: inherit;
    background: linear-gradient(90deg, rgb(var(--v-theme-primary)), rgb(var(--v-theme-info)));
    transition: width 360ms var(--m-ease);
}

/* ── 四格 Bento 指标卡 ── */
.kpi-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
}

@media (min-width: 760px) {
    .kpi-grid {
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 16px;
    }
}

.kpi-card {
    display: flex;
    align-items: center;
    gap: 13px;
    padding: 14px 16px;
    border-radius: var(--acg-r-lg, 14px);
    background: var(--acg-surface);
    border: 1px solid var(--acg-border);
    box-shadow: var(--acg-highlight), var(--acg-shadow);
    text-decoration: none;
    color: rgb(var(--v-theme-on-surface));
    min-width: 0;
}

.kpi-icon {
    flex: 0 0 42px;
    width: 42px;
    height: 42px;
    border-radius: var(--acg-r-md, 10px);
    display: grid;
    place-items: center;
    transition: transform 220ms var(--m-ease-spring);
}

.kpi-icon--primary {
    background: rgba(var(--v-theme-primary), 0.16);
    color: rgb(var(--v-theme-primary));
}

.kpi-icon--success {
    background: rgba(var(--v-theme-success), 0.16);
    color: rgb(var(--v-theme-success));
}

.kpi-icon--info {
    background: rgba(var(--v-theme-info), 0.16);
    color: rgb(var(--v-theme-info));
}

.kpi-icon--secondary {
    background: rgba(var(--v-theme-secondary), 0.18);
    color: rgb(var(--v-theme-secondary));
}

.kpi-body {
    flex: 1 1 auto;
    min-width: 0;
}

.kpi-val {
    font-size: 1.38rem;
    font-weight: 800;
    line-height: 1.15;
    font-variant-numeric: tabular-nums;
}

.kpi-label {
    font-size: 0.76rem;
    color: rgba(var(--v-theme-on-surface), 0.68);
    margin-top: 2px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.kpi-arrow {
    opacity: 0;
    transform: translateX(-4px);
    color: rgb(var(--v-theme-primary));
    transition: opacity 180ms ease, transform 200ms var(--m-ease);
}

@media (hover: hover) {
    .kpi-card:hover {
        background: var(--acg-surface-hover);
        border-color: rgba(var(--v-theme-primary), 0.45);
    }

    .kpi-card:hover .kpi-icon {
        transform: scale(1.08);
    }

    .kpi-card:hover .kpi-arrow {
        opacity: 0.85;
        transform: translateX(0);
    }
}

.kpi-card:active {
    transform: translateY(-1px) scale(0.985);
}

/* ── 双栏动态面板 ── */
.two-col {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 18px;
}

.two-col > * {
    min-width: 0;
}

@media (min-width: 900px) {
    .two-col {
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
        gap: 20px;
    }
}

.sec-panel {
    padding: 18px 20px;
    border-radius: var(--acg-r-lg, 14px);
    background: var(--acg-surface);
    border: 1px solid var(--acg-border);
    box-shadow: var(--acg-highlight), var(--acg-shadow);
}

.sec-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-bottom: 14px;
}

.sec-head-left {
    display: flex;
    align-items: center;
    gap: 9px;
    min-width: 0;
}

.sec-icon {
    width: 30px;
    height: 30px;
    border-radius: var(--acg-r-md, 10px);
    display: grid;
    place-items: center;
    flex-shrink: 0;
}

.sec-icon--info {
    background: rgba(var(--v-theme-info), 0.16);
    color: rgb(var(--v-theme-info));
}

.sec-icon--warning {
    background: rgba(var(--v-theme-warning), 0.18);
    color: rgb(var(--v-theme-warning));
}

.sec-title {
    font-family: var(--ani-font-title, inherit);
    font-size: 1.02rem;
    font-weight: 700;
    margin: 0;
}

.sec-count {
    font-size: 0.72rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    padding: 1px 7px;
    border-radius: var(--acg-r-sm, 6px);
}

.sec-count--info {
    background: rgba(var(--v-theme-info), 0.18);
    color: rgb(var(--v-theme-info));
}

.sec-count--warning {
    background: rgba(var(--v-theme-warning), 0.22);
    color: rgb(var(--v-theme-warning));
}

.sec-link {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    font-size: 0.78rem;
    font-weight: 500;
    color: rgba(var(--v-theme-on-surface), 0.68);
    text-decoration: none;
    transition: color 160ms ease, transform 160ms ease;
    white-space: nowrap;
}

.sec-link:hover {
    color: rgb(var(--v-theme-primary));
}

.dl-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
}

.dl-row {
    padding: 11px 13px;
    border-radius: var(--acg-r-md, 10px);
    background: var(--acg-field-bg);
    border: 1px solid var(--acg-border);
    min-width: 0;
    transition:
        background-color 180ms var(--m-ease),
        border-color 180ms var(--m-ease),
        transform 200ms var(--m-ease);
}

@media (hover: hover) {
    .dl-row:hover {
        background: var(--acg-field-bg-hover);
        border-color: var(--acg-border-strong);
        transform: translateX(3px);
    }
}

.dl-row:active {
    transform: translateX(1px) scale(0.99);
}

.dl-row-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
}

.dl-name {
    font-size: 0.85rem;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
}

.dl-pct {
    flex: 0 0 auto;
    font-size: 0.74rem;
    font-weight: 700;
    color: rgb(var(--v-theme-primary));
    font-variant-numeric: tabular-nums;
}

.dl-row-sub {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-top: 6px;
    font-size: 0.72rem;
    color: rgba(var(--v-theme-on-surface), 0.64);
    font-variant-numeric: tabular-nums;
}

.dl-state {
    text-transform: lowercase;
    padding: 1px 7px;
    border-radius: var(--acg-r-sm, 6px);
    background: rgba(var(--v-theme-primary), 0.14);
    color: rgb(var(--v-theme-primary));
    font-weight: 600;
}

/* 疑似停更带封面行 */
.stalled-row {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px 11px;
    border-radius: var(--acg-r-md, 10px);
    background: var(--acg-field-bg);
    border: 1px solid var(--acg-border);
    min-width: 0;
    cursor: pointer;
    transition: background-color 180ms ease, border-color 180ms ease, transform 200ms var(--m-ease);
}

@media (hover: hover) {
    .stalled-row:hover {
        background: var(--acg-field-bg-hover);
        border-color: rgba(var(--v-theme-warning), 0.45);
        transform: translateX(3px);
    }
}

.stalled-row:active {
    transform: translateX(1px) scale(0.988);
}

.stalled-thumb {
    flex: 0 0 36px;
    width: 36px;
    border-radius: var(--acg-r-sm, 6px);
    overflow: hidden;
    border: 1px solid var(--acg-border-strong);
}

.stalled-body {
    flex: 1 1 auto;
    min-width: 0;
}

.stalled-meta {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 3px;
    font-size: 0.73rem;
    color: rgba(var(--v-theme-on-surface), 0.66);
    font-variant-numeric: tabular-nums;
}

.empty-box {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 24px 12px;
    border-radius: var(--acg-r-md, 10px);
    background: var(--acg-field-bg);
    border: 1px dashed var(--acg-border);
    font-size: 0.86rem;
    color: rgba(var(--v-theme-on-surface), 0.68);
}

@media (prefers-reduced-motion: reduce) {
    .tile-art :deep(img),
    .tile:active,
    .kpi-card:active,
    .rail-nav,
    .dl-row,
    .dl-row:hover,
    .dl-row:active,
    .stalled-row,
    .stalled-row:hover,
    .stalled-row:active {
        transition: none;
        transform: none;
    }
}
</style>
