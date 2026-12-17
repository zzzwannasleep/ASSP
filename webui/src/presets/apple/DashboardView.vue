<script setup lang="ts">
import {useRouter} from 'vue-router'
import {toApiFile} from '@shared/http'
import {formatEpisodes, formatPercent, fromNow} from '@shared/format'
import {useDashboard} from '@/composables/useDashboard'
import AniSkeleton from '@/components/ani/AniSkeleton.vue'

/**
 * Apple 总览：居中博物馆大标题 + 大留白海报画廊瓷砖 + 极简统计与状态卡片。
 */
const d = useDashboard()
const router = useRouter()
const cover = (c?: string) => (c ? toApiFile(c) : '')
</script>

<template>
  <div class="apl-page pa-5 pa-md-10">
    <section class="apl-hero text-center mb-10">
      <div class="apl-eyebrow">{{ d.todayLabel.value || '今日放送' }}</div>
      <h1 class="apl-h1">{{ d.today.value.length }} 部番剧今日更新</h1>
      <div class="d-flex justify-center ga-3 mt-5">
        <v-btn color="primary" @click="router.push('/subscriptions')">浏览订阅</v-btn>
        <v-btn :loading="d.ani.loading" variant="outlined" @click="d.ani.refreshAll()">刷新全部</v-btn>
      </div>
    </section>

    <div class="apl-stats mb-10">
      <template v-if="d.firstLoad.value">
        <AniSkeleton :count="4" shape="stat"/>
      </template>
      <v-card v-for="(s, i) in (d.firstLoad.value ? [] : d.stats.value)" :key="s.key" :style="{'--i': i}"
              :to="s.to" class="apl-stat ani-in ani-lift" variant="flat">
        <div class="apl-stat-num">{{ s.value }}</div>
        <div class="apl-stat-label">{{ s.label }}</div>
      </v-card>
    </div>

    <h2 class="apl-h2 mb-4">今日放送画廊</h2>

    <div class="apl-gallery mb-10">
      <template v-if="d.firstLoad.value">
        <div v-for="i in 4" :key="i">
          <div class="sk" style="aspect-ratio: 1.35; width: 100%; border-radius: 18px"/>
        </div>
      </template>
      <template v-else-if="d.today.value.length">
        <v-card v-for="(a, i) in d.today.value" :key="a.id" :style="{'--i': i}"
                class="apl-tile ani-in ani-lift" variant="flat" @click="router.push('/subscriptions')">
          <v-img :src="cover(a.cover)" aspect-ratio="1.35" cover>
            <template #placeholder>
              <div class="fill-height d-flex align-center justify-center bg-surface-variant">
                <v-icon icon="mdi-image-outline"/>
              </div>
            </template>
          </v-img>
          <div class="pa-4">
            <div class="apl-tile-title">{{ a.title }}</div>
            <div class="apl-tile-sub">{{ formatEpisodes(a.currentEpisodeNumber, a.totalEpisodeNumber) }}</div>
          </div>
        </v-card>
      </template>
      <v-empty-state v-else class="apl-full w-100" icon="mdi-sparkles" text="今日暂无排期番剧" title="留白时刻"/>
    </div>

    <div class="apl-two">
      <v-card class="pa-6" variant="flat">
        <h2 class="apl-h3 mb-4">下载中</h2>
        <div v-if="d.torrents.downloading.length">
          <div v-for="(t, i) in d.torrents.downloading.slice(0, 6)" :key="t.hash" :style="{'--i': i}"
               class="apl-row ani-in">
            <div class="ellipsis text-body-2 font-weight-medium">{{ t.name }}</div>
            <div class="d-flex align-center ga-3 mt-2">
              <v-progress-linear :model-value="t.progress" color="primary" height="4" rounded/>
              <span class="apl-num">{{ formatPercent(t.progress) }}</span>
            </div>
          </div>
        </div>
        <p v-else class="apl-muted mb-0">{{ d.downloadsHint.value }}</p>
      </v-card>

      <v-card class="pa-6" variant="flat">
        <div class="d-flex align-center ga-2 mb-4">
          <h2 class="apl-h3">疑似停更</h2>
          <v-chip v-if="d.stalled.value.length" color="error" size="x-small" variant="tonal">
            {{ d.stalled.value.length }}
          </v-chip>
        </div>
        <div v-if="d.stalled.value.length">
          <div v-for="(a, i) in d.stalled.value.slice(0, 6)" :key="a.id" :style="{'--i': i}"
               class="apl-row ani-in">
            <div class="ellipsis text-body-2 font-weight-medium">{{ a.title }}</div>
            <div class="apl-num mt-1">最后更新 {{ fromNow(a.lastDownloadTime) }}</div>
          </div>
        </div>
        <p v-else class="apl-muted mb-0">所有订阅均处于活跃状态。</p>
      </v-card>
    </div>
  </div>
</template>

<style scoped>
.apl-page {
    max-width: 1200px;
    margin: 0 auto;
}

.apl-eyebrow {
    font-size: .85rem;
    font-weight: 500;
    color: rgb(var(--v-theme-primary));
    margin-bottom: 6px;
}

.apl-h1 {
    font-size: clamp(2rem, 5vw, 3rem);
    font-weight: 600;
    letter-spacing: -0.035em;
    line-height: 1.08;
}

.apl-h2 {
    font-size: 1.35rem;
    font-weight: 600;
    letter-spacing: -0.025em;
}

.apl-h3 {
    font-size: 1.05rem;
    font-weight: 600;
    letter-spacing: -0.02em;
}

.apl-stats {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;
}

@media (min-width: 720px) {
    .apl-stats {
        grid-template-columns: repeat(4, minmax(0, 1fr));
    }
}

.apl-stat {
    padding: 22px 20px;
    text-align: center;
}

.apl-stat-num {
    font-size: 2.25rem;
    font-weight: 600;
    letter-spacing: -0.035em;
    line-height: 1.1;
    font-variant-numeric: tabular-nums;
}

.apl-stat-label {
    font-size: .82rem;
    opacity: .62;
    margin-top: 6px;
}

.apl-gallery {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(230px, 100%), 1fr));
    gap: 18px;
}

.apl-tile {
    overflow: hidden;
    cursor: pointer;
}

.apl-full {
    grid-column: 1 / -1;
}

.apl-tile-title {
    font-size: .92rem;
    font-weight: 600;
    letter-spacing: -0.015em;
    line-height: 1.32;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    min-height: 2.4em;
}

.apl-tile-sub {
    font-size: .78rem;
    opacity: .6;
    margin-top: 4px;
}

.apl-two {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 18px;
}

@media (min-width: 960px) {
    .apl-two {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }
}

.apl-row + .apl-row {
    margin-top: 14px;
    padding-top: 14px;
    border-top: 1px solid rgba(var(--v-theme-on-surface), .07);
}

.apl-muted {
    font-size: .88rem;
    opacity: .62;
}

.apl-num {
    flex: 0 0 auto;
    font-size: .76rem;
    opacity: .62;
    font-variant-numeric: tabular-nums;
}

.ellipsis {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
</style>
