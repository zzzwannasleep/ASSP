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
 * M3 的清单：分段按钮切换网格/列表，卡片是大圆角填充卡，主操作是右下角的扩展 FAB。
 * FAB 而不是工具条上的按钮 —— M3 里「本页唯一最重要的动作」就该长这样。
 */
const s = useAniScreen()
const {mobile} = useDisplay()

const isGrid = computed(() => s.prefs.viewMode === 'grid')

const headers = [
  {title: '标题', key: 'title'},
  {title: '字幕组', key: 'subgroup'},
  {title: '进度', key: 'episodes', sortable: false, width: 110},
  {title: '状态', key: 'enable', width: 96},
  {title: '更新', key: 'lastDownloadTime', width: 140},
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
  <div class="pa-4 subs-page">
    <div class="d-flex align-center flex-wrap ga-3 mb-4">
      <!--
        一颗按钮来回切，不用 v-btn-toggle 的分段按钮。
        分段按钮里两段是贴着的（M3 规范就是共用一条边），两个都带文字时看着就是挤成一坨；
        撑开间距又不再是分段按钮了。视图模式只有两种，本来也不需要「同时看见两个选项」——
        按钮上写的是「点了会变成什么」。
      -->
      <!--
        窄屏不摆这颗：那边的列表视图本来就退回网格（六列的表格在 390px 上没法用），
        点了什么都不会变 —— 一颗按下去没反应的按钮比没有这颗按钮更像坏了。
      -->
      <v-btn v-if="!mobile" :prepend-icon="isGrid ? 'mdi-view-list-outline' : 'mdi-view-grid-outline'"
             density="comfortable" rounded="lg" variant="outlined"
             @click="s.prefs.viewMode = isGrid ? 'list' : 'grid'">
        {{ isGrid ? '切换到列表' : '切换到网格' }}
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

    <AniBatchBar :s="s" rounded="xl"/>

    <!-- 首屏骨架，形状按当前视图模式走 -->
    <div v-if="s.ani.loading && !s.ani.all.length">
      <div v-if="s.prefs.viewMode === 'grid'" class="m3-grid">
        <AniSkeleton :count="10" shape="poster"/>
      </div>
      <v-card v-else rounded="xl" variant="flat">
        <div class="pa-2">
          <AniSkeleton :count="8" shape="row"/>
        </div>
      </v-card>
    </div>

    <template v-else>
      <v-progress-linear v-if="s.ani.loading" class="mb-2" indeterminate rounded/>

      <v-empty-state
          v-if="!s.ani.filtered.length"
          :text="s.ani.filtering ? '换个关键词或放宽筛选条件试试，搜索支持拼音和首字母' : '还没有订阅，点右下角添加一个'"
          :title="s.ani.filtering ? '没有匹配的订阅' : '空空如也'"
          icon="mdi-television-off"
      />

      <!-- ── 网格 ── -->
      <template v-else-if="s.prefs.viewMode === 'grid'">
        <template v-for="w in (s.grouped.value ? s.ani.byWeek : [{label: '', items: s.ani.filtered}])"
                  :key="w.label">
          <div v-if="w.label" class="d-flex align-center ga-2 mb-3 mt-6">
            <h2 class="text-subtitle-1 font-weight-medium">{{ w.label }}</h2>
            <v-chip size="x-small" variant="tonal">{{ w.items.length }}</v-chip>
          </div>
          <div class="m3-grid">
            <AniCard v-for="(a, i) in w.items" :key="a.id" :item="a" :s="s" :select-mode="s.selectMode.value"
                     :selected="!!a.id && s.ani.selected.has(a.id)" :style="{'--i': i}" class="ani-in"/>
          </div>
        </template>
      </template>

      <!--
        ── 列表 ──
        表格不按星期分组：表格的价值在于「整列对齐、可排序」，
        切成七段之后既不能跨段排序，也没法一眼比较，两个优点全丢了。
        要按星期看就切回网格。窄屏放不下六列，直接退回网格。
      -->
      <v-card v-else-if="!mobile" rounded="xl" variant="flat">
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
            <!-- 动作从 aniActions 来：这一行原来只有「预览 / 编辑 / 删除」三项，
                 同一条订阅在网格视图里有八项，在这儿少五项 -->
            <template #item.actions="{item}">
              <v-btn v-for="act in compactOf(aniActions(s, item))" :key="act.key" :icon="act.icon"
                     :title="act.title" density="comfortable" size="small" variant="text" @click="act.run()"/>
              <v-menu location="bottom end">
                <template #activator="{isActive, props: menu}">
                  <v-btn v-bind="menu" :icon="isActive ? 'mdi-chevron-up' : 'mdi-chevron-down'"
                         :title="isActive ? '收起' : '展开操作'" density="comfortable" size="small"
                         variant="text" @click.stop/>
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

      <div v-else class="m3-grid">
        <AniCard v-for="(a, i) in s.ani.filtered" :key="a.id" :item="a" :s="s" :select-mode="s.selectMode.value"
                 :selected="!!a.id && s.ani.selected.has(a.id)" :style="{'--i': i}" class="ani-in"/>
      </div>
    </template>

    <!-- 扩展 FAB：M3 里页面主动作的标准位置。滚动时不缩成小圆点，这一页只有它一个主动作 -->
    <v-btn class="fab" color="primary" elevation="3" prepend-icon="mdi-plus" rounded="lg" size="large"
           @click="s.adding.value = true">
      添加订阅
    </v-btn>

    <AniDialogs :s="s"/>
  </div>
</template>

<style scoped>
/* 底部留足空间避开右下角扩展 FAB，避免滚动到底部时遮挡操作按钮 */
.subs-page {
    padding-bottom: 96px;
}

.m3-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    gap: 16px;
}

@media (min-width: 960px) {
    .m3-grid {
        grid-template-columns: repeat(auto-fill, minmax(196px, 1fr));
        gap: 20px;
    }
}

@media (min-width: 1920px) {
    .m3-grid {
        grid-template-columns: repeat(auto-fill, minmax(200px, 232px));
        justify-content: center;
    }
}

/* 表格六列在小一点的桌面窗口上放不下，横滚发生在卡片内部而不是整页 */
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

.fab {
    position: fixed;
    right: 24px;
    bottom: 24px;
    z-index: 5;
}

/*
 * 窄屏底部有导航条，FAB 必须让开。
 * 用 safe-area 而不是硬写 84px：全面屏手机的底部手势条会再吃掉一截，
 * 硬写的话 FAB 会被压在手势条底下点不到。
 */
@media (max-width: 959px) {
    .fab {
        right: 16px;
        bottom: calc(72px + 16px + env(safe-area-inset-bottom, 0px));
    }
}
</style>
