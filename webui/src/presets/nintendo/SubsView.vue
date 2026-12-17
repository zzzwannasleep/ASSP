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
 * Nintendo 2001 订阅页：金属工具条 + 任天堂红/信号橙主操作 + 卡带网格与铂金清单。
 */
const s = useAniScreen()
const {mobile} = useDisplay()
const isGrid = computed(() => s.prefs.viewMode === 'grid')

const headers = [
  {title: '番剧名称', key: 'title'},
  {title: '字幕组', key: 'subgroup'},
  {title: '进度', key: 'episodes', sortable: false, width: 108},
  {title: '状态', key: 'enable', width: 94},
  {title: '最近更新', key: 'lastDownloadTime', width: 136},
  {title: '', key: 'actions', sortable: false, align: 'end' as const, width: 188},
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
  <div class="ntd-subs pa-4">
    <v-card class="pa-3 mb-4" variant="flat">
      <div class="d-flex align-center flex-wrap ga-2">
        <v-btn color="primary" prepend-icon="mdi-plus" size="small" @click="s.adding.value = true">
          添加订阅
        </v-btn>
        <v-btn v-if="!mobile" :prepend-icon="isGrid ? 'mdi-view-list-outline' : 'mdi-view-grid-outline'"
               color="secondary" size="small" variant="tonal"
               @click="s.prefs.viewMode = isGrid ? 'list' : 'grid'">
          {{ isGrid ? '清单模式' : '卡带网格' }}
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
    </v-card>

    <AniBatchBar :s="s" rounded="sm"/>

    <div v-if="s.ani.loading && !s.ani.all.length">
      <div v-if="s.prefs.viewMode === 'grid'" class="ntd-grid">
        <AniSkeleton :count="10" shape="poster"/>
      </div>
      <v-card v-else variant="flat">
        <div class="pa-2">
          <AniSkeleton :count="8" shape="row"/>
        </div>
      </v-card>
    </div>

    <template v-else>
      <v-progress-linear v-if="s.ani.loading" class="mb-3" color="warning" height="6" indeterminate/>

      <v-empty-state
          v-if="!s.ani.filtered.length"
          class="bg-surface pa-6"
          :text="s.ani.filtering ? '没有匹配的番剧，换个关键词试试' : '点击左上角「添加订阅」插入第一张番剧卡带'"
          :title="s.ani.filtering ? 'NO MATCHES' : 'CARTRIDGE SLOT EMPTY'"
          icon="mdi-television-off"
      />

      <template v-else-if="s.prefs.viewMode === 'grid'">
        <template v-for="w in (s.grouped.value ? s.ani.byWeek : [{label: '', items: s.ani.filtered}])" :key="w.label">
          <div v-if="w.label" class="ntd-week mb-3 mt-5">
            <span>{{ w.label }}</span>
            <span class="ntd-week-cnt">{{ w.items.length }}</span>
          </div>
          <div class="ntd-grid">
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
                <div class="font-weight-bold ellipsis">{{ item.title }}</div>
                <div v-if="subtitleOf(item)" class="text-caption text-medium-emphasis ellipsis">
                  {{ subtitleOf(item) }}
                </div>
              </div>
            </template>
            <template #item.subgroup="{item}">
              <div class="ellipsis" style="max-width: 155px">{{ item.subgroup || '未知字幕组' }}</div>
            </template>
            <template #item.episodes="{item}">
              <span class="ntd-mono">{{ formatEpisodes(item.currentEpisodeNumber, item.totalEpisodeNumber) }}</span>
            </template>
            <template #item.enable="{item}">
              <v-chip :color="item.enable ? 'success' : undefined" size="x-small" variant="flat">
                {{ item.enable ? 'ON' : 'OFF' }}
              </v-chip>
            </template>
            <template #item.lastDownloadTime="{item}">
              <span class="ntd-mono">{{ fromNow(item.lastDownloadTime) }}</span>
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

      <div v-else class="ntd-grid">
        <AniCard v-for="(a, i) in s.ani.filtered" :key="a.id" :item="a" :s="s" :select-mode="s.selectMode.value"
                 :selected="!!a.id && s.ani.selected.has(a.id)" :style="{'--i': i}" class="ani-in"/>
      </div>
    </template>

    <AniDialogs :s="s"/>
  </div>
</template>

<style scoped>
.ntd-subs {
    max-width: 1320px;
    margin: 0 auto;
}

.ntd-week {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 6px 12px;
    border-radius: 3px;
    background: #21242e;
    color: #ecab37;
    font-size: .82rem;
    font-weight: 800;
}

.ntd-week-cnt {
    font-family: var(--ani-font-mono, ui-monospace, monospace);
    font-size: .74rem;
    color: #9fbee7;
}

.ntd-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    gap: 14px;
}

@media (min-width: 960px) {
    .ntd-grid {
        grid-template-columns: repeat(auto-fill, minmax(194px, 1fr));
        gap: 16px;
    }
}

.table-scroll {
    overflow-x: auto;
}

.cell-w {
    max-width: 32ch;
}

.ellipsis {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ntd-mono {
    font-family: var(--ani-font-mono, ui-monospace, monospace);
    font-size: .76rem;
    font-variant-numeric: tabular-nums;
}
</style>
