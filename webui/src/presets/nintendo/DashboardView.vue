<script setup lang="ts">
import {useRouter} from 'vue-router'
import {toApiFile} from '@shared/http'
import {formatEpisodes, formatPercent, fromNow} from '@shared/format'
import {useDashboard} from '@/composables/useDashboard'
import AniSkeleton from '@/components/ani/AniSkeleton.vue'

/**
 * Nintendo 2001 总览：电路青主机横幅 + 斜切硬件读数板 + 卡带盒式今日放送网格。
 */
const d = useDashboard()
const router = useRouter()
const cover = (c?: string) => (c ? toApiFile(c) : '')
</script>

<template>
  <div class="ntd-page pa-4 pa-md-6">
    <section class="ntd-hero mb-5">
      <div>
        <div class="ntd-hero-kicker">SYSTEM STATUS · {{ d.todayLabel.value || 'TODAY' }}</div>
        <h1 class="ntd-h1">今日排期：{{ d.today.value.length }} 部番剧待放送</h1>
      </div>
      <div class="d-flex ga-2 flex-wrap">
        <v-btn class="ntd-orange-btn" prepend-icon="mdi-play" @click="router.push('/subscriptions')">进入订阅库</v-btn>
        <v-btn :loading="d.ani.loading" color="surface" prepend-icon="mdi-refresh" @click="d.ani.refreshAll()">
          刷新
        </v-btn>
      </div>
    </section>

    <div class="ntd-stats mb-6">
      <template v-if="d.firstLoad.value">
        <AniSkeleton :count="4" shape="stat"/>
      </template>
      <v-card v-for="(s, i) in (d.firstLoad.value ? [] : d.stats.value)" :key="s.key" :style="{'--i': i}"
              :to="s.to" class="ntd-stat ani-in ani-lift" variant="flat">
        <div class="ntd-stat-bar">
          <v-icon :icon="s.icon" size="15"/>
          <span>{{ s.label }}</span>
        </div>
        <div class="ntd-stat-num">{{ s.value }}</div>
      </v-card>
    </div>

    <div class="ntd-strip-head mb-3">
      <span>★ 今日放送卡带墙</span>
      <span class="ntd-strip-cnt">{{ d.today.value.length }} ITEMS</span>
    </div>

    <div class="ntd-today mb-6">
      <template v-if="d.firstLoad.value">
        <div v-for="i in 5" :key="i">
          <div class="sk" style="aspect-ratio: 1.35; width: 100%; border-radius: 4px"/>
        </div>
      </template>
      <template v-else-if="d.today.value.length">
        <v-card v-for="(a, i) in d.today.value" :key="a.id" :style="{'--i': i}"
                class="ntd-cart ani-in ani-lift" variant="flat" @click="router.push('/subscriptions')">
          <v-img :src="cover(a.cover)" aspect-ratio="1.35" cover>
            <template #placeholder>
              <div class="fill-height d-flex align-center justify-center bg-surface-variant">
                <v-icon icon="mdi-image-outline"/>
              </div>
            </template>
          </v-img>
          <div class="pa-3">
            <div class="ntd-cart-title">{{ a.title }}</div>
            <div class="ntd-cart-sub">{{ formatEpisodes(a.currentEpisodeNumber, a.totalEpisodeNumber) }}</div>
          </div>
        </v-card>
      </template>
      <v-empty-state v-else class="ntd-full bg-surface w-100 pa-6" icon="mdi-gamepad-variant-outline"
                     text="今天没有新番排期，先玩会儿游戏吧" title="NO SCHEDULE TODAY"/>
    </div>

    <div class="ntd-two">
      <v-card variant="flat">
        <div class="ntd-panel-title">DOWNLOAD QUEUE · 下载中</div>
        <div v-if="d.torrents.downloading.length" class="pa-4">
          <div v-for="(t, i) in d.torrents.downloading.slice(0, 6)" :key="t.hash" :style="{'--i': i}"
               class="ntd-row ani-in">
            <div class="ellipsis text-body-2 font-weight-bold">{{ t.name }}</div>
            <div class="d-flex align-center ga-3 mt-2">
              <v-progress-linear :model-value="t.progress" color="warning" height="8" rounded="0"/>
              <span class="ntd-num">{{ formatPercent(t.progress) }}</span>
            </div>
          </div>
        </div>
        <p v-else class="pa-4 mb-0 text-body-2">{{ d.downloadsHint.value }}</p>
      </v-card>

      <v-card variant="flat">
        <div class="ntd-panel-title ntd-panel-alert">
          <span>STALLED · 疑似停更</span>
          <v-chip v-if="d.stalled.value.length" color="primary" size="x-small" variant="flat">
            {{ d.stalled.value.length }}
          </v-chip>
        </div>
        <div v-if="d.stalled.value.length" class="pa-4">
          <div v-for="(a, i) in d.stalled.value.slice(0, 6)" :key="a.id" :style="{'--i': i}"
               class="ntd-row ani-in">
            <div class="ellipsis text-body-2 font-weight-bold">{{ a.title }}</div>
            <div class="ntd-num mt-1">最后更新：{{ fromNow(a.lastDownloadTime) }}</div>
          </div>
        </div>
        <p v-else class="pa-4 mb-0 text-body-2">所有活跃订阅均正常更新。</p>
      </v-card>
    </div>
  </div>
</template>

<style scoped>
.ntd-page {
    max-width: 1300px;
    margin: 0 auto;
}

.ntd-hero {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    flex-wrap: wrap;
    padding: 18px 20px;
    border-radius: 4px;
    background: linear-gradient(135deg, #206479 0%, #3d4f97 100%);
    border: 2px solid #21242e;
    box-shadow: inset 1px 1px 0 rgba(255, 255, 255, .35), 3px 3px 0 rgba(33, 36, 46, .35);
    color: #ffffff;
}

.ntd-hero-kicker {
    font-family: var(--ani-font-mono, ui-monospace, monospace);
    font-size: .72rem;
    letter-spacing: .08em;
    color: #ecab37;
    font-weight: 700;
}

.ntd-h1 {
    font-size: clamp(1.2rem, 2.8vw, 1.65rem);
    font-weight: 800;
    margin-top: 4px;
    text-shadow: 1px 1px 0 rgba(0, 0, 0, .45);
}

.ntd-orange-btn {
    background: #f68d1f !important;
    color: #21242e !important;
    border: 1px solid #ffd066;
}

.ntd-stats {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
}

@media (min-width: 720px) {
    .ntd-stats {
        grid-template-columns: repeat(4, minmax(0, 1fr));
    }
}

.ntd-stat {
    overflow: hidden;
}

.ntd-stat-bar {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 10px;
    background: #3d4f97;
    color: #ffffff;
    font-size: .76rem;
    font-weight: 700;
}

.ntd-stat-num {
    padding: 12px 12px 14px;
    font-family: var(--ani-font-mono, ui-monospace, monospace);
    font-size: 1.85rem;
    font-weight: 800;
    font-variant-numeric: tabular-nums;
}

.ntd-strip-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 6px 12px;
    border-radius: 3px;
    background: #21242e;
    color: #ecab37;
    font-size: .8rem;
    font-weight: 700;
    letter-spacing: .04em;
}

.ntd-strip-cnt {
    font-family: var(--ani-font-mono, ui-monospace, monospace);
    font-size: .72rem;
    color: #9fbee7;
}

.ntd-today {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(210px, 100%), 1fr));
    gap: 12px;
}

.ntd-cart {
    overflow: hidden;
    cursor: pointer;
}

.ntd-full {
    grid-column: 1 / -1;
}

.ntd-cart-title {
    font-size: .86rem;
    font-weight: 700;
    line-height: 1.3;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    min-height: 2.3em;
}

.ntd-cart-sub {
    font-family: var(--ani-font-mono, ui-monospace, monospace);
    font-size: .74rem;
    font-weight: 700;
    color: #3d4f97;
    margin-top: 6px;
}

.ntd-two {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
}

@media (min-width: 960px) {
    .ntd-two {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }
}

.ntd-panel-title {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 14px;
    background: #3d4f97;
    color: #ffffff;
    font-size: .8rem;
    font-weight: 800;
    letter-spacing: .04em;
}

.ntd-panel-alert {
    background: #21242e;
    color: #ecab37;
}

.ntd-row + .ntd-row {
    margin-top: 12px;
    padding-top: 12px;
    border-top: 1px dashed rgba(var(--v-theme-on-surface), .2);
}

.ntd-num {
    flex: 0 0 auto;
    font-family: var(--ani-font-mono, ui-monospace, monospace);
    font-size: .75rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
}

.ellipsis {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
</style>
