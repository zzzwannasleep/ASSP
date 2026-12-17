<script setup lang="ts">
import {computed} from 'vue'
import {useDisplay} from 'vuetify'
import type {Ani} from '@shared/types'
import {formatEpisodes, fromNow} from '@shared/format'
import {useAniScreen} from '@/composables/useAniScreen'
import AniCard from '@/components/ani/AniCard.vue'
import AniSkeleton from '@/components/ani/AniSkeleton.vue'
import AniDialogs from '@/components/ani/AniDialogs.vue'
import AniBatchBar from '@/components/ani/AniBatchBar.vue'
import AniFilterBar from '@/components/ani/AniFilterBar.vue'
import {aniActions, compactOf, overflowOf} from '@/components/ani/aniActions'

/**
 * Linear 订阅页：默认采用高密度 Issue 风格表格，支持一键切网格海报墙。
 */
const s = useAniScreen()
const {mobile} = useDisplay()
const isGrid = computed(() => s.prefs.viewMode === 'grid')

const headers = [
  {title: '番剧', key: 'title'},
  {title: '字幕组', key: 'subgroup'},
  {title: '集数', key: 'episodes', sortable: false, width: 100},
  {title: '状态', key: 'enable', width: 92},
  {title: '最后更新', key: 'lastDownloadTime', width: 132},
  {title: '', key: 'actions', sortable: false, align: 'end' as const, width: 186},
]

function subtitleOf(item: Ani): string {
  const primary = item.title?.trim() ?? ''
  const tmdb = item.themoviedbName?.trim() ?? ''
  if (tmdb && tmdb !== primary) return tmdb
  const jp = item.jpTitle?.trim() ?? ''
  if (jp && jp !== primary) return jp
  if (item.season != null && item.season > 0) return `S${item.season}`
  return ''
}
</script>

<template>
  <div class="lin-subs pa-4">
    <div class="d-flex align-center flex-wrap ga-2 mb-4">
      <v-btn color="primary" density="comfortable" prepend-icon="mdi-plus" size="small" @click="s.adding.value = true">
        添加订阅
      </v-btn>
      <v-btn v-if="!mobile" :prepend-icon="isGrid ? 'mdi-format-list-bulleted' : 'mdi-view-grid-outline'"
             density="comfortable" size="small" variant="outlined"
             @click="s.prefs.viewMode = isGrid ? 'list' : 'grid'">
        {{ isGrid ? '列表' : '网格' }}
      </v-btn>

      <AniFilterBar/>
      <v-spacer/>

      <v-btn :loading="s.ani.loading" icon="mdi-refresh" size="small" title="刷新全部" variant="text"
             @click="s.ani.refreshAll()"/>
      <v-btn icon="mdi-package-variant-closed" size="small" title="合集下载" variant="text"
             @click="s.collecting.value = true"/>
      <v-btn icon="mdi-file-import-outline" size="small" title="导入订阅" variant="text"
             @click="s.importing.value = true"/>
      <v-btn :active="s.selectMode.value"
             :icon="s.selectMode.value ? 'mdi-close' : 'mdi-checkbox-multiple-marked-outline'"
             size="small" title="多选" variant="text" @click="s.toggleSelectMode()"/>
    </div>

    <AniBatchBar :s="s" rounded="lg"/>

    <div v-if="s.ani.loading && !s.ani.all.length">
      <div v-if="s.prefs.viewMode === 'grid'" class="lin-grid">
        <AniSkeleton :count="10" shape="poster"/>
      </div>
      <v-card v-else variant="flat">
        <div class="pa-2">
          <AniSkeleton :count="8" shape="row"/>
        </div>
      </v-card>
    </div>

    <template v-else>
      <v-progress-linear v-if="s.ani.loading" class="mb-2" color="primary" height="2" indeterminate/>

      <v-empty-state
          v-if="!s.ani.filtered.length"
          :text="s.ani.filtering ? '尝试调整筛选条件或关键词' : '点击左上角「添加订阅」开始追番'"
          :title="s.ani.filtering ? '无匹配结果' : '暂无订阅'"
          icon="mdi-television-off"
      />

      <template v-else-if="s.prefs.viewMode === 'grid'">
        <template v-for="w in (s.grouped.value ? s.ani.byWeek : [{label: '', items: s.ani.filtered}])" :key="w.label">
          <div v-if="w.label" class="lin-group-head mb-3 mt-5">
            <span>{{ w.label }}</span>
            <span class="lin-group-cnt">{{ w.items.length }}</span>
          </div>
          <div class="lin-grid">
            <AniCard v-for="(a, i) in w.items" :key="a.id" :item="a" :s="s" :select-mode="s.selectMode.value"
                     :selected="!!a.id && s.ani.selected.has(a.id)" :style="{'--i': i}" class="ani-in"/>
          </div>
        </template>
      </template>

      <v-card v-else-if="!mobile" variant="flat">
        <div class="table-scroll">
          <v-data-table :headers="headers" :items="s.ani.filtered" :items-per-page="50" density="compact"
                        item-value="id">
            <template #item.title="{item}">
              <div class="py-1 cell-w">
                <div class="font-weight-medium ellipsis">{{ item.title }}</div>
                <div v-if="subtitleOf(item)" class="text-caption text-medium-emphasis ellipsis">
                  {{ subtitleOf(item) }}
                </div>
              </div>
            </template>
            <template #item.subgroup="{item}">
              <div class="ellipsis text-caption" style="max-width: 150px">{{ item.subgroup || '—' }}</div>
            </template>
            <template #item.episodes="{item}">
              <span class="lin-mono">{{ formatEpisodes(item.currentEpisodeNumber, item.totalEpisodeNumber) }}</span>
            </template>
            <template #item.enable="{item}">
              <span class="lin-status">
                <span class="lin-sdot" :class="item.enable ? 'on' : 'off'"/>
                {{ item.enable ? '启用' : '停用' }}
              </span>
            </template>
            <template #item.lastDownloadTime="{item}">
              <span class="lin-mono">{{ fromNow(item.lastDownloadTime) }}</span>
            </template>
            <template #item.actions="{item}">
              <v-btn v-for="act in compactOf(aniActions(s, item))" :key="act.key" :icon="act.icon"
                     :title="act.title" density="compact" size="small" variant="text" @click="act.run()"/>
              <v-menu location="bottom end">
                <template #activator="{isActive, props: menu}">
                  <v-btn v-bind="menu" :icon="isActive ? 'mdi-chevron-up' : 'mdi-chevron-down'"
                         :title="isActive ? '收起' : '更多'" density="compact" size="small" variant="text" @click.stop/>
                </template>
                <v-list density="compact" min-width="176">
                  <v-list-item v-for="act in overflowOf(aniActions(s, item))" :key="act.key"
                               :base-color="act.danger ? 'error' : undefined" :prepend-icon="act.icon"
                               :title="act.title" @click="act.run()"/>
                </v-list>
              </v-menu>
            </template>
          </v-data-table>
        </div>
      </v-card>

      <div v-else class="lin-grid">
        <AniCard v-for="(a, i) in s.ani.filtered" :key="a.id" :item="a" :s="s" :select-mode="s.selectMode.value"
                 :selected="!!a.id && s.ani.selected.has(a.id)" :style="{'--i': i}" class="ani-in"/>
      </div>
    </template>

    <AniDialogs :s="s"/>
  </div>
</template>

<style scoped>
.lin-subs {
    max-width: 1400px;
    margin: 0 auto;
}

.lin-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    gap: 12px;
}

@media (min-width: 960px) {
    .lin-grid {
        grid-template-columns: repeat(auto-fill, minmax(188px, 1fr));
        gap: 14px;
    }
}

.lin-group-head {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: .82rem;
    font-weight: 600;
    padding-bottom: 6px;
    border-bottom: 1px solid rgba(var(--v-theme-on-surface), .08);
}

.lin-group-cnt {
    font-family: var(--ani-font-mono, ui-monospace, monospace);
    font-size: .72rem;
    opacity: .55;
}

.table-scroll {
    overflow-x: auto;
}

.cell-w {
    max-width: 34ch;
}

.ellipsis {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.lin-mono {
    font-family: var(--ani-font-mono, ui-monospace, monospace);
    font-size: .76rem;
    opacity: .75;
    font-variant-numeric: tabular-nums;
}

.lin-status {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: .78rem;
}

.lin-sdot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
}

.lin-sdot.on { background: rgb(var(--v-theme-success)); }
.lin-sdot.off { background: rgba(var(--v-theme-on-surface), .35); }
</style>
