<script setup lang="ts">
import {useRouter} from 'vue-router'
import {toApiFile} from '@shared/http'
import {formatEpisodes, formatPercent, fromNow} from '@shared/format'
import {useDashboard} from '@/composables/useDashboard'
import AniSkeleton from '@/components/ani/AniSkeleton.vue'

/**
 * Linear 总览：精密指标带 + 炭灰细线卡片网格 + Issue 列表式下载/停更面板。
 */
const d = useDashboard()
const router = useRouter()
const cover = (c?: string) => (c ? toApiFile(c) : '')
</script>

<template>
  <div class="lin-page pa-4 pa-md-6">
    <div class="lin-head mb-5">
      <div>
        <div class="lin-kicker">WORKSPACE · OVERVIEW</div>
        <h1 class="lin-h1">{{ d.todayLabel.value || '今天' }}有 {{ d.today.value.length }} 部番剧待更新</h1>
      </div>
      <v-btn :loading="d.ani.loading" density="comfortable" prepend-icon="mdi-refresh" size="small"
             variant="outlined" @click="d.ani.refreshAll()">
        刷新
      </v-btn>
    </div>

    <div class="lin-stats mb-6">
      <template v-if="d.firstLoad.value">
        <AniSkeleton :count="4" shape="stat"/>
      </template>
      <v-card v-for="(s, i) in (d.firstLoad.value ? [] : d.stats.value)" :key="s.key" :style="{'--i': i}"
              :to="s.to" class="lin-stat ani-in ani-lift" variant="flat">
        <div class="lin-stat-top">
          <span class="lin-stat-label">{{ s.label }}</span>
          <v-icon :icon="s.icon" class="lin-stat-icon" size="16"/>
        </div>
        <div class="lin-stat-val">{{ s.value }}</div>
      </v-card>
    </div>

    <div class="lin-section-bar mb-3">
      <span class="lin-section-title">今天更新</span>
      <span class="lin-count">{{ d.today.value.length }}</span>
    </div>

    <div class="lin-today mb-6">
      <template v-if="d.firstLoad.value">
        <div v-for="i in 5" :key="i" class="lin-today-card">
          <div class="sk" style="aspect-ratio: 1.5; width: 100%; border-radius: 6px"/>
        </div>
      </template>
      <template v-else-if="d.today.value.length">
        <v-card v-for="(a, i) in d.today.value" :key="a.id" :style="{'--i': i}"
                class="lin-today-card ani-in ani-lift" variant="flat" @click="router.push('/subscriptions')">
          <v-img :src="cover(a.cover)" aspect-ratio="1.5" cover>
            <template #placeholder>
              <div class="fill-height d-flex align-center justify-center bg-surface-variant">
                <v-icon icon="mdi-image-outline" size="20"/>
              </div>
            </template>
          </v-img>
          <div class="pa-3">
            <div class="lin-card-title">{{ a.title }}</div>
            <div class="lin-card-meta">
              <span>{{ formatEpisodes(a.currentEpisodeNumber, a.totalEpisodeNumber) }}</span>
              <span v-if="a.subgroup" class="ellipsis">{{ a.subgroup }}</span>
            </div>
          </div>
        </v-card>
      </template>
      <v-empty-state v-else class="lin-full w-100" icon="mdi-sleep" text="今天没有番剧排期" title="今日无更新"/>
    </div>

    <div class="lin-two">
      <v-card class="lin-panel" variant="flat">
        <div class="lin-panel-head">
          <span class="lin-dot lin-dot-primary"/>
          <span class="lin-section-title">下载队列</span>
          <span class="lin-count">{{ d.torrents.downloading.length }}</span>
        </div>
        <div v-if="d.torrents.downloading.length" class="lin-rows">
          <div v-for="(t, i) in d.torrents.downloading.slice(0, 6)" :key="t.hash" :style="{'--i': i}"
               class="lin-row ani-in">
            <div class="d-flex align-center justify-space-between ga-3">
              <span class="ellipsis text-body-2">{{ t.name }}</span>
              <span class="lin-mono">{{ formatPercent(t.progress) }}</span>
            </div>
            <v-progress-linear :model-value="t.progress" class="mt-2" color="primary" height="3" rounded/>
          </div>
        </div>
        <div v-else class="lin-empty">{{ d.downloadsHint.value }}</div>
      </v-card>

      <v-card class="lin-panel" variant="flat">
        <div class="lin-panel-head">
          <span class="lin-dot" :class="d.stalled.value.length ? 'lin-dot-err' : 'lin-dot-ok'"/>
          <span class="lin-section-title">疑似停更</span>
          <span class="lin-count">{{ d.stalled.value.length }}</span>
        </div>
        <div v-if="d.stalled.value.length" class="lin-rows">
          <div v-for="(a, i) in d.stalled.value.slice(0, 6)" :key="a.id" :style="{'--i': i}"
               class="lin-row d-flex align-center justify-space-between ga-3 ani-in">
            <span class="ellipsis text-body-2">{{ a.title }}</span>
            <span class="lin-mono">{{ fromNow(a.lastDownloadTime) }}</span>
          </div>
        </div>
        <div v-else class="lin-empty">所有活跃订阅均正常更新。</div>
      </v-card>
    </div>
  </div>
</template>

<style scoped>
.lin-page {
    max-width: 1320px;
    margin: 0 auto;
}

.lin-head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
}

.lin-kicker {
    font-family: var(--ani-font-mono, ui-monospace, monospace);
    font-size: .7rem;
    letter-spacing: .08em;
    opacity: .55;
    margin-bottom: 4px;
}

.lin-h1 {
    font-size: clamp(1.25rem, 2.5vw, 1.6rem);
    font-weight: 600;
    letter-spacing: -0.025em;
    line-height: 1.25;
}

.lin-stats {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
}

@media (min-width: 720px) {
    .lin-stats {
        grid-template-columns: repeat(4, minmax(0, 1fr));
    }
}

.lin-stat {
    padding: 14px 16px;
}

.lin-stat-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
}

.lin-stat-label {
    font-size: .78rem;
    opacity: .65;
}

.lin-stat-icon {
    opacity: .55;
}

.lin-stat-val {
    font-family: var(--ani-font-mono, ui-monospace, monospace);
    font-size: 1.65rem;
    font-weight: 600;
    letter-spacing: -0.03em;
    margin-top: 8px;
    font-variant-numeric: tabular-nums;
}

.lin-section-bar {
    display: flex;
    align-items: center;
    gap: 8px;
}

.lin-section-title {
    font-size: .84rem;
    font-weight: 600;
    letter-spacing: -0.01em;
}

.lin-count {
    font-family: var(--ani-font-mono, ui-monospace, monospace);
    font-size: .72rem;
    opacity: .55;
}

.lin-today {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(210px, 100%), 1fr));
    gap: 10px;
}

.lin-today-card {
    overflow: hidden;
    cursor: pointer;
}

.lin-full {
    grid-column: 1 / -1;
}

.lin-card-title {
    font-size: .84rem;
    font-weight: 500;
    line-height: 1.35;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    min-height: 2.3em;
}

.lin-card-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-top: 6px;
    font-family: var(--ani-font-mono, ui-monospace, monospace);
    font-size: .72rem;
    opacity: .6;
}

.lin-two {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
}

@media (min-width: 960px) {
    .lin-two {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }
}

.lin-panel-head {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 12px 16px;
    border-bottom: 1px solid rgba(var(--v-theme-on-surface), .08);
}

.lin-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
}

.lin-dot-primary { background: rgb(var(--v-theme-primary)); }
.lin-dot-ok { background: rgb(var(--v-theme-success)); }
.lin-dot-err { background: rgb(var(--v-theme-error)); }

.lin-rows .lin-row {
    padding: 10px 16px;
}

.lin-rows .lin-row + .lin-row {
    border-top: 1px solid rgba(var(--v-theme-on-surface), .06);
}

.lin-empty {
    padding: 20px 16px;
    font-size: .82rem;
    opacity: .6;
}

.lin-mono {
    flex: 0 0 auto;
    font-family: var(--ani-font-mono, ui-monospace, monospace);
    font-size: .72rem;
    opacity: .65;
    font-variant-numeric: tabular-nums;
}

.ellipsis {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
</style>
