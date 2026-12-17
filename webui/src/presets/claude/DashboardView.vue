<script setup lang="ts">
import {useRouter} from 'vue-router'
import {toApiFile} from '@shared/http'
import {formatEpisodes, formatPercent, fromNow} from '@shared/format'
import {useDashboard} from '@/composables/useDashboard'
import AniSkeleton from '@/components/ani/AniSkeleton.vue'

/**
 * Claude 总览：暖调衬线问候头 + 羊皮纸指标卡 + 舒朗剧集卡片与双栏阅读清单。
 */
const d = useDashboard()
const router = useRouter()
const cover = (c?: string) => (c ? toApiFile(c) : '')
</script>

<template>
  <div class="cld-page pa-4 pa-md-8">
    <header class="cld-hero mb-8">
      <div>
        <div class="cld-eyebrow">{{ d.todayLabel.value || '今日放送' }}</div>
        <h1 class="cld-headline">
          今天共有 {{ d.today.value.length }} 部番剧等待更新
        </h1>
      </div>
      <v-btn :loading="d.ani.loading" color="primary" prepend-icon="mdi-refresh" variant="tonal"
             @click="d.ani.refreshAll()">
        刷新订阅
      </v-btn>
    </header>

    <div class="cld-stats mb-8">
      <template v-if="d.firstLoad.value">
        <AniSkeleton :count="4" shape="stat"/>
      </template>
      <v-card v-for="(s, i) in (d.firstLoad.value ? [] : d.stats.value)" :key="s.key" :style="{'--i': i}"
              :to="s.to" class="cld-stat ani-in ani-lift" variant="flat">
        <v-icon :icon="s.icon" class="cld-stat-icon" size="20"/>
        <div class="cld-stat-num">{{ s.value }}</div>
        <div class="cld-stat-label">{{ s.label }}</div>
      </v-card>
    </div>

    <div class="d-flex align-center justify-space-between mb-4">
      <h2 class="cld-h2">今日更新</h2>
      <v-btn size="small" variant="text" @click="router.push('/subscriptions')">查看全部 →</v-btn>
    </div>

    <div class="cld-today mb-8">
      <template v-if="d.firstLoad.value">
        <div v-for="i in 4" :key="i">
          <div class="sk" style="aspect-ratio: 1.4; width: 100%; border-radius: 12px"/>
        </div>
      </template>
      <template v-else-if="d.today.value.length">
        <v-card v-for="(a, i) in d.today.value" :key="a.id" :style="{'--i': i}"
                class="cld-card ani-in ani-lift" variant="flat" @click="router.push('/subscriptions')">
          <v-img :src="cover(a.cover)" aspect-ratio="1.4" cover>
            <template #placeholder>
              <div class="fill-height d-flex align-center justify-center bg-surface-variant">
                <v-icon icon="mdi-image-outline"/>
              </div>
            </template>
          </v-img>
          <div class="pa-4">
            <div class="cld-card-title">{{ a.title }}</div>
            <div class="cld-card-sub">
              {{ formatEpisodes(a.currentEpisodeNumber, a.totalEpisodeNumber) }}
              <template v-if="a.subgroup"> · {{ a.subgroup }}</template>
            </div>
          </div>
        </v-card>
      </template>
      <v-empty-state v-else class="cld-full w-100" icon="mdi-book-open-page-variant-outline"
                     text="今天没有排期更新，喝杯茶休息一下吧" title="今日安静"/>
    </div>

    <div class="cld-two">
      <v-card class="pa-5" variant="flat">
        <h2 class="cld-h2 mb-4">正在下载</h2>
        <div v-if="d.torrents.downloading.length">
          <div v-for="(t, i) in d.torrents.downloading.slice(0, 6)" :key="t.hash" :style="{'--i': i}"
               class="cld-row ani-in">
            <div class="ellipsis text-body-2">{{ t.name }}</div>
            <div class="d-flex align-center ga-3 mt-2">
              <v-progress-linear :model-value="t.progress" color="primary" height="5" rounded/>
              <span class="cld-num">{{ formatPercent(t.progress) }}</span>
            </div>
          </div>
        </div>
        <p v-else class="cld-muted mb-0">{{ d.downloadsHint.value }}</p>
      </v-card>

      <v-card class="pa-5" variant="flat">
        <div class="d-flex align-center ga-2 mb-4">
          <h2 class="cld-h2">疑似停更</h2>
          <v-chip v-if="d.stalled.value.length" color="error" size="x-small" variant="tonal">
            {{ d.stalled.value.length }}
          </v-chip>
        </div>
        <div v-if="d.stalled.value.length">
          <div v-for="(a, i) in d.stalled.value.slice(0, 6)" :key="a.id" :style="{'--i': i}"
               class="cld-row ani-in">
            <div class="ellipsis text-body-2">{{ a.title }}</div>
            <div class="cld-num mt-1">上次更新：{{ fromNow(a.lastDownloadTime) }}</div>
          </div>
        </div>
        <p v-else class="cld-muted mb-0">所有订阅都在稳定更新中。</p>
      </v-card>
    </div>
  </div>
</template>

<style scoped>
.cld-page {
    max-width: 1200px;
    margin: 0 auto;
}

.cld-hero {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 16px;
    flex-wrap: wrap;
}

.cld-eyebrow {
    font-size: .8rem;
    letter-spacing: .04em;
    color: rgb(var(--v-theme-primary));
    font-weight: 600;
    margin-bottom: 6px;
}

.cld-headline {
    font-family: Georgia, "Times New Roman", "Songti SC", "Noto Serif SC", serif;
    font-size: clamp(1.6rem, 3.6vw, 2.25rem);
    font-weight: 500;
    line-height: 1.22;
    letter-spacing: -0.02em;
}

.cld-h2 {
    font-family: Georgia, "Times New Roman", "Songti SC", "Noto Serif SC", serif;
    font-size: 1.15rem;
    font-weight: 500;
}

.cld-stats {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;
}

@media (min-width: 720px) {
    .cld-stats {
        grid-template-columns: repeat(4, minmax(0, 1fr));
    }
}

.cld-stat {
    padding: 18px 20px;
}

.cld-stat-icon {
    color: rgb(var(--v-theme-primary));
    opacity: .85;
}

.cld-stat-num {
    font-family: Georgia, "Times New Roman", serif;
    font-size: 2rem;
    line-height: 1.15;
    margin-top: 10px;
    font-variant-numeric: tabular-nums;
}

.cld-stat-label {
    font-size: .82rem;
    opacity: .68;
    margin-top: 4px;
}

.cld-today {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(220px, 100%), 1fr));
    gap: 16px;
}

.cld-card {
    overflow: hidden;
    cursor: pointer;
}

.cld-full {
    grid-column: 1 / -1;
}

.cld-card-title {
    font-family: Georgia, "Times New Roman", "Songti SC", "Noto Serif SC", serif;
    font-size: .95rem;
    line-height: 1.38;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    min-height: 2.6em;
}

.cld-card-sub {
    font-size: .78rem;
    opacity: .65;
    margin-top: 6px;
}

.cld-two {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 18px;
}

@media (min-width: 960px) {
    .cld-two {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }
}

.cld-row + .cld-row {
    margin-top: 14px;
    padding-top: 14px;
    border-top: 1px solid rgba(var(--v-theme-on-surface), .08);
}

.cld-muted {
    font-size: .88rem;
    opacity: .68;
}

.cld-num {
    flex: 0 0 auto;
    font-size: .76rem;
    opacity: .68;
    font-variant-numeric: tabular-nums;
}

.ellipsis {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
</style>
