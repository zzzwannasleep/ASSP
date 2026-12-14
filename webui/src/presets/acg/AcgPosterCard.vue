<script setup lang="ts">
import {computed, nextTick, ref, watch} from 'vue'
import PATHS from 'virtual:mdi-paths'
import type {Ani} from '@shared/types'
import {toApiFile} from '@shared/http'
import {formatEpisodes, fromNow} from '@shared/format'
import {usePrefsStore} from '@/stores/prefs'
import type {AniScreen} from '@/composables/useAniScreen'
import {aniActions, compactOf, isTouch, overflowOf} from '@/components/ani/aniActions'

/**
 * 二次元（ACG）专属海报卡：
 *  - 原生 <img> + 懒挂载 <v-menu> + CSS mask 矢量图标，空闲态每卡仅 ~15 DOM 节点
 *  - 卡片内部零 backdrop-filter，悬停仅走 GPU transform / opacity（零布局重排）
 *  - 统一圆角矩形体系（--acg-r-lg / --acg-r-md / --acg-r-sm）
 *  - 完整复用 aniActions / compactOf / overflowOf / isTouch，触屏与 PC 端全部动作无遗漏
 */
const props = defineProps<{
  item: Ani
  s: AniScreen
  selected?: boolean
  selectMode?: boolean
}>()

const maskCache = new Map<string, string>()
function iconMask(name: string): string {
  let cached = maskCache.get(name)
  if (cached !== undefined) return cached
  const d = PATHS[name]
  cached = d
    ? `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><path fill='black' d='${d}'/></svg>`)}")`
    : 'none'
  maskCache.set(name, cached)
  return cached
}

/* 静态引用确保 vite-mdi-svg 插件在构建期打包这些图标 */
const STAR_MASK = iconMask('mdi-star')
const CLOCK_MASK = iconMask('mdi-clock-outline')
const DOTS_MASK = iconMask('mdi-dots-horizontal')
const CLOSE_MASK = iconMask('mdi-close')

const prefs = usePrefsStore()
const acts = computed(() => aniActions(props.s, props.item))
const room = computed(() => (isTouch.value ? 0 : Infinity))
const compactActs = computed(() => compactOf(acts.value, room.value))

const coverUrl = computed(() => (props.item.cover ? toApiFile(props.item.cover) : ''))
const imgFailed = ref(false)
watch(coverUrl, () => {
  imgFailed.value = false
})

const epPercent = computed<number | null>(() => {
  const total = props.item.totalEpisodeNumber
  if (!total || total <= 0) return null
  return Math.max(0, Math.min(100, Math.round(((props.item.currentEpisodeNumber ?? 0) / total) * 100)))
})
const isCompleted = computed(() => epPercent.value !== null && epPercent.value >= 100)

/* 溢出菜单按需挂载：84 张卡空闲态零 <v-menu> 实例，首次点击「更多」即刻挂载并展开 */
const moreBtn = ref<HTMLElement | null>(null)
const menuLoaded = ref(false)
const menuOpen = ref(false)
const overflowActs = computed(() => (menuLoaded.value ? overflowOf(acts.value, room.value) : []))

function toggleMenu() {
  if (!menuLoaded.value) {
    menuLoaded.value = true
    void nextTick(() => {
      menuOpen.value = true
    })
    return
  }
  menuOpen.value = !menuOpen.value
}

function openBgm() {
  const it = props.item
  if (it.bgmUrl) {
    window.open(it.bgmUrl, '_blank', 'noopener')
    return
  }
  if (it.title) {
    const t = it.title.replace(/ ?\((19|20)\d{2}\)/g, '').replace(/ ?\[tmdbid=(\d+)]/g, '').trim()
    window.open(`https://bgm.tv/subject_search/${encodeURIComponent(t)}?cat=2`, '_blank', 'noopener')
  }
}
</script>

<template>
  <div
      :class="{'is-selected': selected, 'is-off': !item.enable, 'is-menu-open': menuOpen}"
      class="acg-poster ani-lift cover-hit"
      @click="s.on.coverClick(item)"
  >
    <div class="poster-media">
      <img
          v-if="coverUrl && !imgFailed"
          :alt="item.title"
          :src="coverUrl"
          class="poster-img"
          decoding="async"
          height="300"
          width="200"
          @error="imgFailed = true"
      />
      <div v-else aria-hidden="true" class="poster-fallback">
        <v-icon :icon="imgFailed ? 'mdi-image-broken-variant' : 'mdi-image-outline'" class="text-medium-emphasis" size="30"/>
      </div>
    </div>

    <!-- 右上角：高对比星标评分（零 backdrop-filter） -->
    <span
        v-if="prefs.showScore && item.score"
        :style="{'--ic': STAR_MASK}"
        class="badge-score"
        title="点击修改评分"
        @click.stop="s.on.rate(item)"
    >{{ item.score.toFixed(1) }}</span>

    <!-- 左上角：未启用 / OVA / 季数角标 -->
    <span v-if="!selectMode && !item.enable" class="badge-tag badge-tag--off">未启用</span>
    <span v-else-if="!selectMode && item.ova" class="badge-tag badge-tag--ova">OVA</span>
    <span v-else-if="!selectMode && item.season && item.season > 1" class="badge-tag badge-tag--season">S{{ item.season }}</span>

    <!-- 多选模式复选圆点 -->
    <v-checkbox
        v-if="selectMode"
        :model-value="selected"
        class="pick"
        color="primary"
        density="compact"
        false-icon="mdi-circle-outline"
        hide-details
        true-icon="mdi-check-circle"
        @click.stop="s.on.toggle(item)"
    />

    <!-- 底部渐隐信息层：静态布局 + 纯 GPU transform 上移（零重排） -->
    <div class="veil">
      <div class="veil-body">
        <div :title="item.title" class="v-title" @click.stop="openBgm">{{ item.title }}</div>
        <div class="v-meta">
          <span class="ep">{{ formatEpisodes(item.currentEpisodeNumber, item.totalEpisodeNumber) }}</span>
          <span :title="item.subgroup || '未知字幕组'" class="grp">{{ item.subgroup || '未知字幕组' }}</span>
        </div>
        <div
            v-if="prefs.showLastDownloadTime && item.lastDownloadTime"
            :style="{'--ic': CLOCK_MASK}"
            class="v-time"
        >{{ fromNow(item.lastDownloadTime) }}</div>
        <div
            v-if="epPercent !== null"
            :class="{'is-done': isCompleted}"
            :style="{'--ep': `${epPercent}%`}"
            class="ep-bar"
        />
      </div>
    </div>

    <!-- 悬停操作坞（触屏常驻单颗「更多」；原生按钮 + 懒挂载菜单） -->
    <div class="acts" @click.stop>
      <button
          v-for="act in compactActs"
          :key="act.key"
          :aria-label="act.title"
          :style="{'--ic': iconMask(act.icon)}"
          :title="act.title"
          class="act-btn"
          type="button"
          @click.stop="act.run()"
      />
      <button
          ref="moreBtn"
          :aria-expanded="menuOpen"
          :aria-label="menuOpen ? '收起' : '更多'"
          :style="{'--ic': menuOpen ? CLOSE_MASK : DOTS_MASK}"
          :title="menuOpen ? '收起' : '更多'"
          aria-haspopup="menu"
          class="act-btn"
          type="button"
          @click.stop="toggleMenu"
      />
      <v-menu
          v-if="menuLoaded"
          v-model="menuOpen"
          :activator="moreBtn ?? undefined"
          :open-on-click="false"
          location="top end"
      >
        <v-list density="comfortable" min-width="180">
          <v-list-item
              v-for="act in overflowActs"
              :key="act.key"
              :base-color="act.danger ? 'error' : undefined"
              :prepend-icon="act.icon"
              :title="act.title"
              @click="act.run()"
          />
        </v-list>
      </v-menu>
    </div>
  </div>
</template>

<style scoped>
.acg-poster {
    position: relative;
    aspect-ratio: 2 / 3;
    border-radius: var(--acg-r-lg, 14px);
    overflow: hidden;
    border: 1px solid var(--acg-border, rgba(var(--v-border-color), 0.14));
    background: rgb(var(--v-theme-surface-variant));
    box-shadow: 0 8px 22px rgba(4, 10, 24, 0.24);
    cursor: pointer;
    isolation: isolate;
    contain: layout style;
    transition:
        transform var(--m-dur, 200ms) var(--m-ease),
        border-color var(--m-dur, 200ms) var(--m-ease);
}

:global(html[data-ani-mode="light"]) .acg-poster {
    border-color: var(--acg-border, rgba(24, 42, 92, 0.14));
    box-shadow: 0 8px 20px rgba(24, 42, 92, 0.12);
}

/* 媒体层严格合成与布局隔离：滚动中懒加载图片解码/换图永不向外泄漏重排 */
.poster-media {
    position: absolute;
    inset: 0;
    contain: strict;
}

.poster-img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    transition: transform 380ms var(--m-ease);
}

.poster-fallback {
    display: grid;
    place-items: center;
    width: 100%;
    height: 100%;
    background: rgb(var(--v-theme-surface-variant));
}

.is-off .poster-img {
    filter: grayscale(0.78) brightness(0.58);
}

.is-selected {
    border-color: rgb(var(--v-theme-primary)) !important;
    box-shadow:
        0 0 0 2.5px rgb(var(--v-theme-primary)),
        0 12px 26px rgba(var(--v-theme-primary), 0.28) !important;
}

/* 顶部柔和斜向玻璃扫光（纯伪元素，零额外 DOM 节点） */
.acg-poster::after {
    content: '';
    position: absolute;
    inset: 0;
    pointer-events: none;
    background: linear-gradient(125deg, transparent 25%, rgba(255, 255, 255, 0.16) 48%, transparent 65%);
    transform: translateX(-110%);
    transition: transform 560ms var(--m-ease);
    z-index: 1;
}

@media (hover: hover) {
    .acg-poster:not(.is-off):hover {
        border-color: rgba(var(--v-theme-primary), 0.68);
    }

    .acg-poster:not(.is-off):hover .poster-img {
        transform: scale(1.05);
    }

    .acg-poster:not(.is-off):hover::after {
        transform: translateX(115%);
    }
}

/* ── 角标：高对比微圆角矩形（零 backdrop-filter） ── */
.badge-score {
    position: absolute;
    top: 10px;
    right: 10px;
    z-index: 3;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 24px;
    padding: 0 7px;
    border-radius: var(--acg-r-sm, 6px);
    border: 1px solid rgba(255, 255, 255, 0.16);
    background: rgba(11, 16, 28, 0.82);
    color: #fff;
    font-size: 0.74rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    transition: transform 180ms var(--m-ease-spring), background-color 160ms ease;
}

.badge-score::before {
    content: '';
    width: 13px;
    height: 13px;
    flex: 0 0 auto;
    background-color: #fbbf24;
    -webkit-mask-image: var(--ic);
    -webkit-mask-position: center;
    -webkit-mask-repeat: no-repeat;
    -webkit-mask-size: contain;
    mask-image: var(--ic);
    mask-position: center;
    mask-repeat: no-repeat;
    mask-size: contain;
}

@media (hover: hover) {
    .badge-score:hover {
        background: rgba(11, 16, 28, 0.94);
        transform: scale(1.06);
    }
}

.badge-tag {
    position: absolute;
    top: 10px;
    left: 10px;
    z-index: 3;
    display: inline-flex;
    align-items: center;
    height: 22px;
    padding: 0 7px;
    border-radius: var(--acg-r-sm, 6px);
    font-size: 0.68rem;
    font-weight: 650;
    color: #fff;
    border: 1px solid rgba(255, 255, 255, 0.16);
    pointer-events: none;
}

.badge-tag--off {
    background: rgba(30, 36, 48, 0.86);
}

.badge-tag--ova {
    background: rgba(108, 76, 224, 0.88);
}

.badge-tag--season {
    background: rgba(var(--v-theme-primary), 0.88);
}

/* 多选复选圆点 */
.pick {
    position: absolute;
    top: 10px;
    left: 10px;
    z-index: 4;
    background: rgba(11, 16, 28, 0.78);
    box-shadow: 0 0 0 1.5px rgba(255, 255, 255, 0.78);
    border-radius: 50%;
}

.pick :deep(.v-selection-control) {
    min-height: 28px;
}

.pick :deep(.v-selection-control:not(.v-selection-control--dirty) .v-selection-control__input) {
    color: #fff;
}

/* ── 底部信息渐变层：静态几何 + GPU 合成层动画（零重排） ── */
.veil {
    position: absolute;
    inset: auto 0 0 0;
    z-index: 2;
    padding: 36% 11px 10px;
    background: linear-gradient(180deg, transparent 0%, rgba(6, 10, 20, 0.56) 44%, rgba(6, 10, 20, 0.92) 100%);
    color: #fff;
    pointer-events: none;
}

.veil::before {
    content: '';
    position: absolute;
    inset: -44px 0 0 0;
    z-index: 0;
    pointer-events: none;
    background: linear-gradient(180deg, transparent 0%, rgba(6, 10, 20, 0.64) 40%, rgba(6, 10, 20, 0.95) 100%);
    opacity: 0;
    transition: opacity 220ms var(--m-ease);
}

.veil-body {
    position: relative;
    z-index: 1;
    transition: transform 220ms var(--m-ease);
}

.v-title {
    font-size: 0.86rem;
    font-weight: 650;
    line-height: 1.32;
    pointer-events: auto;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    text-shadow: 0 1px 3px rgba(0, 0, 0, 0.65);
    transition: color 160ms ease;
}

@media (hover: hover) {
    .v-title:hover {
        color: #b7d0ff;
    }
}

.v-meta {
    display: flex;
    gap: 5px;
    align-items: baseline;
    font-size: 0.72rem;
    color: rgba(255, 255, 255, 0.86);
    margin-top: 4px;
    min-width: 0;
    font-variant-numeric: tabular-nums;
}

.ep {
    flex: 0 0 auto;
    font-weight: 600;
}

.grp {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.grp::before {
    content: '·';
    margin-right: 5px;
    opacity: 0.6;
}

.v-time {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-top: 3px;
    font-size: 0.67rem;
    color: rgba(255, 255, 255, 0.66);
    font-variant-numeric: tabular-nums;
}

.v-time::before {
    content: '';
    width: 11px;
    height: 11px;
    flex: 0 0 auto;
    background-color: currentColor;
    -webkit-mask-image: var(--ic);
    -webkit-mask-position: center;
    -webkit-mask-repeat: no-repeat;
    -webkit-mask-size: contain;
    mask-image: var(--ic);
    mask-position: center;
    mask-repeat: no-repeat;
    mask-size: contain;
}

.ep-bar {
    height: 3px;
    border-radius: 2px;
    background: rgba(255, 255, 255, 0.20);
    overflow: hidden;
    margin-top: 6px;
}

.ep-bar::after {
    content: '';
    display: block;
    height: 100%;
    width: var(--ep, 0%);
    border-radius: inherit;
    background: linear-gradient(90deg, rgb(var(--v-theme-primary)), rgb(var(--v-theme-info)));
    transition: width 300ms var(--m-ease);
}

.ep-bar.is-done::after {
    background: linear-gradient(90deg, #34d399, #10b981);
}

/* ── 悬停操作坞：高对比暗色圆角矩形（零 backdrop-filter） ── */
.acts {
    position: absolute;
    right: 8px;
    bottom: 8px;
    z-index: 4;
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 3px;
    border-radius: var(--acg-r-md, 10px);
    background: rgba(11, 16, 28, 0.84);
    border: 1px solid rgba(255, 255, 255, 0.16);
    box-shadow: 0 6px 16px rgba(0, 0, 0, 0.34);
    opacity: 0;
    pointer-events: none;
    transform: translateY(10px);
    transition:
        opacity 200ms var(--m-ease),
        transform 240ms var(--m-ease-spring);
}

.act-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 30px;
    height: 30px;
    padding: 0;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: #fff;
    cursor: pointer;
    transition: background-color 150ms ease, transform 150ms var(--m-ease-spring);
}

.act-btn::before {
    content: '';
    width: 17px;
    height: 17px;
    background-color: currentColor;
    -webkit-mask-image: var(--ic);
    -webkit-mask-position: center;
    -webkit-mask-repeat: no-repeat;
    -webkit-mask-size: contain;
    mask-image: var(--ic);
    mask-position: center;
    mask-repeat: no-repeat;
    mask-size: contain;
}

.act-btn:focus-visible {
    outline: 2px solid rgb(var(--v-theme-primary));
    outline-offset: -2px;
}

.act-btn:active {
    transform: scale(0.92);
}

@media (hover: hover) {
    .act-btn:hover {
        background: rgba(255, 255, 255, 0.16);
    }

    .acg-poster:hover .acts,
    .acg-poster:focus-within .acts,
    .acg-poster.is-menu-open .acts {
        opacity: 1;
        pointer-events: auto;
        transform: translateY(0);
    }

    .acg-poster:hover .veil::before,
    .acg-poster:focus-within .veil::before,
    .acg-poster.is-menu-open .veil::before {
        opacity: 1;
    }

    .acg-poster:hover .veil-body,
    .acg-poster:focus-within .veil-body,
    .acg-poster.is-menu-open .veil-body {
        transform: translateY(-40px);
    }
}

/* 触屏 / 窄屏：单颗「更多」常驻右下角，热区 >= 36×36px */
@media (hover: none), (max-width: 599.98px), (pointer: coarse) {
    .act-btn {
        width: 38px;
        height: 38px;
        min-width: 38px;
        min-height: 38px;
    }
}

@media (hover: none) {
    .acts {
        opacity: 1;
        pointer-events: auto;
        transform: translateY(0);
        padding: 2px;
    }

    .veil {
        padding-right: 54px;
    }
}

@media (prefers-reduced-motion: reduce) {
    .acg-poster::after {
        display: none;
    }
    .poster-img,
    .veil::before,
    .veil-body,
    .acts,
    .act-btn,
    .badge-score {
        transition: none;
    }
}
</style>
