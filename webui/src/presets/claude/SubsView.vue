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
 * Claude 订阅页：暖纸感居中画廊 + 衬线分组标题 + 暖陶红胶囊主按钮。
 */
const s = useAniScreen()
const {mobile} = useDisplay()
const isGrid = computed(() => s.prefs.viewMode === 'grid')

const headers = [
  {title: '番剧标题', key: 'title'},
  {title: '字幕组', key: 'subgroup'},
  {title: '进度', key: 'episodes', sortable: false, width: 110},
  {title: '状态', key: 'enable', width: 96},
  {title: '最近更新', key: 'lastDownloadTime', width: 140},
  {title: '', key: 'actions', sortable: false, align: 'end' as const, width: 190},
]

function subtitleOf(item: Ani): string {
  const primary = item.title?.trim() ?? ''
  const tmdb = item.themoviedbName?.trim() ?? ''
  if (tmdb && tmdb !== primary) return tmdb
  const jp = item.jpTitle?.trim() ?? ''
  if (jp && jp !== primary) return jp
  if (item.season != null && item.season > 0) return `第 ${item.season} 季`
  return ''
}
</script>

<template>
  <div class="cld-subs pa-4 pa-md-6">
    <div class="d-flex align-center flex-wrap ga-3 mb-5">
      <v-btn color="primary" prepend-icon="mdi-plus" @click="s.adding.value = true">
        添加订阅
      </v-btn>
      <v-btn v-if="!mobile" :prepend-icon="isGrid ? 'mdi-view-list-outline' : 'mdi-view-grid-outline'"
             variant="outlined" @click="s.prefs.viewMode = isGrid ? 'list' : 'grid'">
        {{ isGrid ? '列表视图' : '画廊视图' }}
      </v-btn>

      <AniFilterBar/>
      <v-spacer/>

      <v-btn :loading="s.ani.loading" icon="mdi-refresh" title="刷新全部" variant="text"
             @click="s.ani.refreshAll()"/>
      <v-btn icon="mdi-package-variant-closed" title="合集下载" variant="text" @click="s.collecting.value = true"/>
      <v-btn icon="mdi-file-import-outline" title="导入订阅" variant="text" @click="s.importing.value = true"/>
      <v-btn :active="s.selectMode.value"
             :icon="s.selectMode.value ? 'mdi-close' : 'mdi-checkbox-multiple-marked-outline'"
             title="多选" variant="text" @click="s.toggleSelectMode()"/>
    </div>

    <AniBatchBar :s="s" rounded="lg"/>

    <div v-if="s.ani.loading && !s.ani.all.length">
      <div v-if="s.prefs.viewMode === 'grid'" class="cld-grid">
        <AniSkeleton :count="10" shape="poster"/>
      </div>
      <v-card v-else variant="flat">
        <div class="pa-2">
          <AniSkeleton :count="8" shape="row"/>
        </div>
      </v-card>
    </div>

    <template v-else>
      <v-progress-linear v-if="s.ani.loading" class="mb-3" color="primary" indeterminate rounded/>

      <v-empty-state
          v-if="!s.ani.filtered.length"
          :text="s.ani.filtering ? '换个关键词或放宽筛选条件试试' : '点击左上角「添加订阅」开启追番清单'"
          :title="s.ani.filtering ? '没有找到匹配的番剧' : '这里还空着'"
          icon="mdi-television-off"
      />

      <template v-else-if="s.prefs.viewMode === 'grid'">
        <template v-for="w in (s.grouped.value ? s.ani.byWeek : [{label: '', items: s.ani.filtered}])" :key="w.label">
          <div v-if="w.label" class="d-flex align-center ga-2 mb-3 mt-6">
            <h2 class="cld-week">{{ w.label }}</h2>
            <v-chip size="x-small" variant="tonal">{{ w.items.length }}</v-chip>
          </div>
          <div class="cld-grid">
            <AniCard v-for="(a, i) in w.items" :key="a.id" :item="a" :s="s" :select-mode="s.selectMode.value"
                     :selected="!!a.id && s.ani.selected.has(a.id)" :style="{'--i': i}" class="ani-in"/>
          </div>
        </template>
      </template>

      <v-card v-else-if="!mobile" variant="flat">
        <div class="table-scroll">
          <v-data-table :headers="headers" :items="s.ani.filtered" :items-per-page="50" item-value="id">
            <template #item.title="{item}">
              <div class="py-1 cell-w">
                <div class="font-weight-medium ellipsis">{{ item.title }}</div>
                <div v-if="subtitleOf(item)" class="text-caption text-medium-emphasis ellipsis">
                  {{ subtitleOf(item) }}
                </div>
              </div>
            </template>
            <template #item.subgroup="{item}">
              <div class="ellipsis" style="max-width: 160px">{{ item.subgroup || '未知字幕组' }}</div>
            </template>
            <template #item.episodes="{item}">
              {{ formatEpisodes(item.currentEpisodeNumber, item.totalEpisodeNumber) }}
            </template>
            <template #item.enable="{item}">
              <v-chip :color="item.enable ? 'success' : undefined" size="x-small" variant="tonal">
                {{ item.enable ? '启用' : '停用' }}
              </v-chip>
            </template>
            <template #item.lastDownloadTime="{item}">
              <span class="text-caption">{{ fromNow(item.lastDownloadTime) }}</span>
            </template>
            <template #item.actions="{item}">
              <v-btn v-for="act in compactOf(aniActions(s, item))" :key="act.key" :icon="act.icon"
                     :title="act.title" density="comfortable" size="small" variant="text" @click="act.run()"/>
              <v-menu location="bottom end">
                <template #activator="{isActive, props: menu}">
                  <v-btn v-bind="menu" :icon="isActive ? 'mdi-chevron-up' : 'mdi-chevron-down'"
                         :title="isActive ? '收起' : '更多'" density="comfortable" size="small" variant="text"
                         @click.stop/>
                </template>
                <v-list density="comfortable" min-width="180">
                  <v-list-item v-for="act in overflowOf(aniActions(s, item))" :key="act.key"
                               :base-color="act.danger ? 'error' : undefined" :prepend-icon="act.icon"
                               :title="act.title" @click="act.run()"/>
                </v-list>
              </v-menu>
            </template>
          </v-data-table>
        </div>
      </v-card>

      <div v-else class="cld-grid">
        <AniCard v-for="(a, i) in s.ani.filtered" :key="a.id" :item="a" :s="s" :select-mode="s.selectMode.value"
                 :selected="!!a.id && s.ani.selected.has(a.id)" :style="{'--i': i}" class="ani-in"/>
      </div>
    </template>

    <AniDialogs :s="s"/>
  </div>
</template>

<style scoped>
.cld-subs {
    max-width: 1280px;
    margin: 0 auto;
}

.cld-week {
    font-family: Georgia, "Times New Roman", "Songti SC", "Noto Serif SC", serif;
    font-size: 1.1rem;
    font-weight: 500;
}

.cld-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    gap: 16px;
}

@media (min-width: 960px) {
    .cld-grid {
        grid-template-columns: repeat(auto-fill, minmax(196px, 1fr));
        gap: 20px;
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
</style>
