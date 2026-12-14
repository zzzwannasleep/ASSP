<script setup lang="ts">
import {type ComponentPublicInstance, computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch} from 'vue'
import {useDisplay} from 'vuetify'
import {useAniScreen} from '@/composables/useAniScreen'
import AcgPosterCard from './AcgPosterCard.vue'
import AniSkeleton from '@/components/ani/AniSkeleton.vue'
import AniDialogs from '@/components/ani/AniDialogs.vue'
import AniBatchBar from '@/components/ani/AniBatchBar.vue'
import AniFilterBar from '@/components/ani/AniFilterBar.vue'

/**
 * 二次元（ACG）订阅海报墙：
 *  - 顶部一体化磨砂控制坞：星期快捷跳转条（带「今天」高亮与滚动联动指示）+ 操作/筛选工具栏
 *  - 分组标题带左侧光条与淡出分隔线，海报网格留足悬停抬起与阴影呼吸空间
 *  - 长列表自动浮出「回到顶部」磨砂胶囊按钮
 */
const s = useAniScreen()
const {mobile} = useDisplay()

const sections = ref<Record<string, HTMLElement | null>>({})
const topSentinel = ref<HTMLElement | null>(null)
const weekBarRef = ref<HTMLElement | null>(null)
const activeWeek = ref('')
const showTop = ref(false)

/*
 * 星期栏弹簧滑块坐标缓存：
 *  - 仅在挂载、.week-bar ResizeObserver 及分组列表变化后经 nextTick 测量并缓存 {left, width}
 *  - 滚动联动切换 activeWeek 时只读取缓存并通过纯 GPU transform (translate3d + scaleX) 驱动滑块，
 *    绝不在滚动期间读取 getBoundingClientRect / offsetLeft / offsetWidth 或改动 width，保证 scroll LayoutCount === 0
 */
const weekPillEls = new Map<string, HTMLElement>()
const weekPillRects = ref<Record<string, {left: number; width: number}>>({})
const gliderBaseWidth = ref(0)
const gliderReady = ref(false)
const gliderAnimated = ref(false)
let weekBarResizeObserver: ResizeObserver | null = null
let gliderAnimRaf = 0

function setWeekPillRef(label: string, el: Element | ComponentPublicInstance | null) {
  if (el instanceof HTMLElement) {
    weekPillEls.set(label, el)
  } else {
    weekPillEls.delete(label)
  }
}

function cancelGliderAnimRaf() {
  if (gliderAnimRaf) {
    cancelAnimationFrame(gliderAnimRaf)
    gliderAnimRaf = 0
  }
}

function measureWeekPills() {
  const bar = weekBarRef.value
  if (!bar || !s.grouped.value || !s.ani.byWeek.length) {
    weekPillRects.value = {}
    gliderBaseWidth.value = 0
    gliderReady.value = false
    gliderAnimated.value = false
    cancelGliderAnimRaf()
    return
  }

  const next: Record<string, {left: number; width: number}> = {}
  let totalWidth = 0
  let count = 0
  for (const w of s.ani.byWeek) {
    const el = weekPillEls.get(w.label)
    if (!el) continue
    const width = el.offsetWidth
    if (width <= 0) continue
    next[w.label] = {left: el.offsetLeft, width}
    totalWidth += width
    count++
  }

  weekPillRects.value = next
  gliderBaseWidth.value = count > 0 ? Math.round(totalWidth / count) : 0
  const wasReady = gliderReady.value
  gliderReady.value = count > 0

  if (!count) {
    gliderAnimated.value = false
    cancelGliderAnimRaf()
    return
  }

  /* 首次就绪跳过过渡，避免首屏从左侧飞入；就绪后下一帧再启用弹簧滑移 */
  if (!wasReady) {
    gliderAnimated.value = false
    cancelGliderAnimRaf()
    gliderAnimRaf = requestAnimationFrame(() => {
      gliderAnimRaf = requestAnimationFrame(() => {
        gliderAnimated.value = true
        gliderAnimRaf = 0
      })
    })
  }
}

const weekGliderStyle = computed(() => {
  const rect = weekPillRects.value[activeWeek.value]
  const base = gliderBaseWidth.value
  if (!rect || !base) return {opacity: '0'}
  const scaleX = rect.width / base
  return {
    width: `${base}px`,
    transform: `translate3d(${rect.left}px, 0, 0) scaleX(${scaleX.toFixed(4)})`,
    opacity: '1',
  }
})

function syncWeekBarObserver() {
  weekBarResizeObserver?.disconnect()
  weekBarResizeObserver = null
  if (!isActiveView) return
  const bar = weekBarRef.value
  if (!bar || !s.grouped.value || !s.ani.byWeek.length) {
    measureWeekPills()
    return
  }
  measureWeekPills()
  if (typeof ResizeObserver !== 'undefined') {
    weekBarResizeObserver = new ResizeObserver(() => {
      if (isActiveView) measureWeekPills()
    })
    weekBarResizeObserver.observe(bar)
  }
}

function jump(label: string) {
  activeWeek.value = label
  sections.value[label]?.scrollIntoView({behavior: 'smooth', block: 'start'})
}

function backToTop() {
  window.scrollTo({top: 0, behavior: 'smooth'})
}

/*
 * 滚动联动完全交给原生 IntersectionObserver：
 *  - 零 window scroll 监听、零 getBoundingClientRect() 同步布局读取
 *  - 顶部 420px 哨兵控制「回到顶部」胶囊显隐，各 .week-section 控制当前激活星期
 *  - 切页进入 <keep-alive> 停用态时主动 disconnect，杜绝后台回调
 */
let isActiveView = false
let topObserver: IntersectionObserver | null = null
let sectionObserver: IntersectionObserver | null = null
const visibleWeeks = new Set<string>()

function syncSectionObserver() {
  sectionObserver?.disconnect()
  sectionObserver = null
  visibleWeeks.clear()
  if (!isActiveView || !s.grouped.value || !s.ani.byWeek.length) return
  if (typeof IntersectionObserver === 'undefined') return

  sectionObserver = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const label = (entry.target as HTMLElement).dataset.week
      if (!label) continue
      if (entry.isIntersecting) visibleWeeks.add(label)
      else visibleWeeks.delete(label)
    }
    const list = s.ani.byWeek
    if (!list.length) return
    const hit = list.find(w => visibleWeeks.has(w.label))
    if (hit) {
      activeWeek.value = hit.label
    } else if (entries.length) {
      const last = entries[entries.length - 1]
      activeWeek.value = last.boundingClientRect.top < 168 ? list[list.length - 1].label : list[0].label
    }
  }, {rootMargin: '-168px 0px 0px 0px', threshold: 0})

  for (const w of s.ani.byWeek) {
    const el = sections.value[w.label]
    if (el) sectionObserver.observe(el)
  }
}

function attachObservers() {
  if (isActiveView) return
  isActiveView = true
  if (typeof IntersectionObserver !== 'undefined' && topSentinel.value) {
    topObserver = new IntersectionObserver(entries => {
      const entry = entries[entries.length - 1]
      if (entry) showTop.value = !entry.isIntersecting
    }, {threshold: 0})
    topObserver.observe(topSentinel.value)
  }
  syncSectionObserver()
  void nextTick(syncWeekBarObserver)
}

function detachObservers() {
  if (!isActiveView) return
  isActiveView = false
  topObserver?.disconnect()
  topObserver = null
  sectionObserver?.disconnect()
  sectionObserver = null
  weekBarResizeObserver?.disconnect()
  weekBarResizeObserver = null
  cancelGliderAnimRaf()
  visibleWeeks.clear()
}

watch(
    () => `${s.grouped.value ? 1 : 0}:${s.ani.byWeek.map(w => `${w.label}:${w.items.length}`).join('|')}`,
    () => {
      if (!activeWeek.value || !s.ani.byWeek.some(w => w.label === activeWeek.value)) {
        activeWeek.value = s.ani.byWeek[0]?.label ?? ''
      }
      if (isActiveView) {
        void nextTick(() => {
          syncSectionObserver()
          syncWeekBarObserver()
        })
      }
    },
    {immediate: true},
)

onMounted(attachObservers)
onActivated(attachObservers)
onDeactivated(detachObservers)
onBeforeUnmount(detachObservers)
</script>

<template>
  <div class="subs-wrap">
    <!-- 顶部 420px 滚动哨兵：供 IntersectionObserver 零重排驱动「回到顶部」按钮 -->
    <div ref="topSentinel" aria-hidden="true" class="scroll-sentinel"/>

    <!-- ── 一体化磨砂控制坞：星期条 + 操作与筛选 ── -->
    <div class="acg-bar mb-5">
      <!-- 星期快捷跳转条（搜索时自动收起） -->
      <div v-if="s.grouped.value && s.ani.byWeek.length" ref="weekBarRef" class="week-bar">
        <span
            v-if="gliderReady"
            :class="{'is-animated': gliderAnimated}"
            :style="weekGliderStyle"
            aria-hidden="true"
            class="week-glider"
        />
        <button
            v-for="(w, idx) in s.ani.byWeek"
            :key="w.label"
            :ref="el => setWeekPillRef(w.label, el)"
            :class="{
              'is-active': activeWeek === w.label,
              'is-today': idx === 0 || w.label.includes('今天'),
            }"
            class="week-pill"
            type="button"
            @click="jump(w.label)"
        >
          <span v-if="idx === 0 || w.label.includes('今天')" class="week-dot"/>
          <span>{{ w.label }}</span>
          <span class="week-num">{{ w.items.length }}</span>
        </button>
      </div>

      <div v-if="s.grouped.value && s.ani.byWeek.length" class="bar-divider"/>

      <!-- 工具操作与筛选行 -->
      <div class="toolbar-row">
        <div class="toolbar-actions">
          <v-btn color="primary" density="comfortable" prepend-icon="mdi-plus" @click="s.adding.value = true">
            添加订阅
          </v-btn>
          <v-btn
              v-if="!mobile"
              :loading="s.ani.loading"
              density="comfortable"
              prepend-icon="mdi-refresh"
              variant="tonal"
              @click="s.ani.refreshAll()"
          >
            刷新全部
          </v-btn>
          <v-btn
              v-else
              :loading="s.ani.loading"
              density="comfortable"
              icon="mdi-refresh"
              title="刷新全部"
              variant="tonal"
              @click="s.ani.refreshAll()"
          />
          <v-btn
              v-if="!mobile"
              density="comfortable"
              prepend-icon="mdi-package-variant-closed"
              variant="tonal"
              @click="s.collecting.value = true"
          >
            合集
          </v-btn>
          <v-btn
              v-else
              density="comfortable"
              icon="mdi-package-variant-closed"
              title="合集下载"
              variant="tonal"
              @click="s.collecting.value = true"
          />
          <v-btn
              v-if="!mobile"
              density="comfortable"
              prepend-icon="mdi-file-import-outline"
              variant="tonal"
              @click="s.importing.value = true"
          >
            导入
          </v-btn>
          <v-btn
              v-else
              density="comfortable"
              icon="mdi-file-import-outline"
              title="导入订阅"
              variant="tonal"
              @click="s.importing.value = true"
          />
        </div>

        <div class="toolbar-filters">
          <AniFilterBar/>
          <v-btn
              :active="s.selectMode.value"
              :color="s.selectMode.value ? 'primary' : undefined"
              :icon="mobile ? (s.selectMode.value ? 'mdi-close' : 'mdi-checkbox-multiple-marked-outline') : undefined"
              :prepend-icon="mobile ? undefined : (s.selectMode.value ? 'mdi-close' : 'mdi-checkbox-multiple-marked-outline')"
              :text="mobile ? undefined : (s.selectMode.value ? '退出多选' : '多选')"
              density="comfortable"
              title="多选"
              variant="tonal"
              @click="s.toggleSelectMode()"
          />
        </div>
      </div>
    </div>

    <AniBatchBar :s="s"/>

    <!-- 首屏骨架 -->
    <div v-if="s.ani.loading && !s.ani.all.length" class="poster-wall">
      <AniSkeleton :count="12" shape="poster"/>
    </div>

    <template v-else>
      <v-progress-linear v-if="s.ani.loading" class="mb-3" color="primary" indeterminate rounded/>

      <v-empty-state
          v-if="!s.ani.filtered.length"
          :text="s.ani.filtering ? '换个关键词或放宽筛选条件试试，搜索支持拼音和首字母' : '还没有订阅，点上面添加一个'"
          :title="s.ani.filtering ? '没有匹配的订阅' : '空空如也'"
          icon="mdi-television-off"
      />

      <template v-else-if="s.grouped.value">
        <section
            v-for="(w, wi) in s.ani.byWeek"
            :key="w.label"
            :ref="el => (sections[w.label] = el as HTMLElement | null)"
            :data-week="w.label"
            class="week-section mb-8"
        >
          <div class="week-head mb-4">
            <span :class="{'is-today': wi === 0 || w.label.includes('今天')}" class="week-accent"/>
            <h3 class="week-title">{{ w.label }}</h3>
            <span class="week-count">{{ w.items.length }} 部</span>
            <span class="week-rule"/>
          </div>
          <div class="poster-wall">
            <AcgPosterCard
                v-for="(a, i) in w.items"
                :key="a.id"
                :item="a"
                :s="s"
                :select-mode="s.selectMode.value"
                :selected="!!a.id && s.ani.selected.has(a.id)"
                :style="{'--i': i}"
                class="ani-in"
            />
          </div>
        </section>
      </template>

      <div v-else class="poster-wall">
        <AcgPosterCard
            v-for="(a, i) in s.ani.filtered"
            :key="a.id"
            :item="a"
            :s="s"
            :select-mode="s.selectMode.value"
            :selected="!!a.id && s.ani.selected.has(a.id)"
            :style="{'--i': i}"
            class="ani-in"
        />
      </div>
    </template>

    <!-- 回到顶部悬浮磨砂胶囊（常驻 DOM + 仅切 GPU 合成属性，滚动显隐零布局重排） -->
    <button
        :aria-hidden="!showTop"
        :class="{'is-mobile': mobile, 'is-visible': showTop}"
        :tabindex="showTop ? 0 : -1"
        aria-label="回到顶部"
        class="back-top"
        title="回到顶部"
        type="button"
        @click="backToTop"
    >
      <v-icon icon="mdi-arrow-up" size="20"/>
    </button>

    <AniDialogs :s="s"/>
  </div>
</template>

<style scoped>
.subs-wrap {
    position: relative;
    width: 100%;
    max-width: none;
    padding: 12px 20px 36px;
}

.scroll-sentinel {
    position: absolute;
    top: 0;
    left: 0;
    width: 1px;
    height: 420px;
    pointer-events: none;
    visibility: hidden;
}

@media (max-width: 599.98px) {
    .subs-wrap {
        padding: 8px 12px 24px;
    }
}

/* ── 一体化半透明控制坞（零 backdrop-filter，保证订阅页仅 .acg-island 1 处模糊层）── */
.subs-wrap > .acg-bar.acg-bar {
    padding: 12px 16px;
    border-radius: var(--acg-r-lg, 14px);
    background: var(--acg-surface, rgba(var(--v-theme-surface), 0.72));
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
    border: 1px solid var(--acg-border, rgba(var(--v-border-color), 0.14));
    box-shadow: var(--acg-highlight, inset 0 1px 0 rgba(255, 255, 255, 0.1)), var(--acg-shadow, 0 8px 24px rgba(4, 9, 22, 0.24));
}

.subs-wrap > :deep(.v-sheet) {
    border-radius: var(--acg-r-lg, 14px) !important;
    background: var(--acg-surface, rgba(var(--v-theme-surface), 0.72)) !important;
    border: 1px solid var(--acg-border, rgba(var(--v-border-color), 0.14));
}

.week-bar {
    position: relative;
    display: flex;
    align-items: center;
    gap: 8px;
    overflow-x: auto;
    padding: 2px 0;
    scrollbar-width: none;
    contain: layout style;
    isolation: isolate;
}

.week-bar::-webkit-scrollbar {
    display: none;
}

.week-glider {
    position: absolute;
    top: 2px;
    bottom: 2px;
    left: 0;
    z-index: 0;
    pointer-events: none;
    border-radius: var(--acg-r-md, 10px);
    background: linear-gradient(
        180deg,
        rgba(var(--v-theme-primary), 0.24) 0%,
        rgba(var(--v-theme-primary), 0.14) 100%
    );
    border: 1px solid rgba(var(--v-theme-primary), 0.45);
    box-shadow:
        inset 0 1px 0 rgba(255, 255, 255, 0.24),
        0 4px 14px rgba(var(--v-theme-primary), 0.2);
    transform-origin: 0 50%;
    will-change: transform;
    transition: none;
}

.week-glider.is-animated {
    transition:
        transform 300ms cubic-bezier(0.22, 1, 0.36, 1),
        opacity 180ms ease;
}

.week-pill {
    position: relative;
    z-index: 1;
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 32px;
    min-width: 36px;
    padding: 0 12px;
    border-radius: var(--acg-r-md, 10px);
    border: 1px solid transparent;
    background: transparent;
    color: rgba(var(--v-theme-on-surface), 0.78);
    font-size: 0.8rem;
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
    transition:
        color 180ms var(--m-ease),
        background-color 180ms var(--m-ease),
        transform 180ms var(--m-ease-spring);
}

@media (max-width: 599.98px), (pointer: coarse) {
    .week-pill {
        min-height: 36px;
        height: 36px;
    }
}

.week-pill:hover:not(.is-active) {
    background: rgba(var(--v-theme-on-surface), 0.07);
    color: rgb(var(--v-theme-on-surface));
}

.week-pill:active {
    transform: scale(0.96);
}

.week-pill.is-active {
    background: transparent;
    border-color: transparent;
    color: rgb(var(--v-theme-primary));
}

.week-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: rgb(var(--v-theme-primary));
}

.week-pill.is-active .week-dot {
    background: currentColor;
}

.week-num {
    font-size: 0.72rem;
    opacity: 0.74;
    font-variant-numeric: tabular-nums;
}

@media (prefers-reduced-motion: reduce) {
    .week-glider,
    .week-glider.is-animated,
    .week-pill {
        transition: none;
    }
}

.bar-divider {
    height: 1px;
    margin: 10px 0;
    background: var(--acg-border, rgba(var(--v-border-color), 0.14));
}

.toolbar-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 10px;
}

.toolbar-actions,
.toolbar-filters {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
}

/* ── 星期分组标题（用 layout/style 隔离替代会引发滚动高度跳变的 content-visibility: auto） ── */
.week-section {
    scroll-margin-top: 76px;
    contain: layout style;
}

.week-head {
    display: flex;
    align-items: center;
    gap: 10px;
}

.week-accent {
    width: 4px;
    height: 18px;
    border-radius: 2px;
    background: rgba(var(--v-theme-on-surface), 0.35);
    flex-shrink: 0;
}

.week-accent.is-today {
    background: linear-gradient(180deg, rgb(var(--v-theme-primary)), rgb(var(--v-theme-info)));
    box-shadow: 0 0 10px rgba(var(--v-theme-primary), 0.55);
}

.week-title {
    font-family: var(--ani-font-title, inherit);
    font-size: 1.15rem;
    font-weight: 750;
    letter-spacing: 0.01em;
    white-space: nowrap;
}

.week-count {
    font-size: 0.74rem;
    font-weight: 650;
    font-variant-numeric: tabular-nums;
    padding: 2px 8px;
    border-radius: var(--acg-r-sm, 6px);
    background: var(--acg-surface, rgba(var(--v-theme-surface), 0.72));
    border: 1px solid var(--acg-border, rgba(var(--v-border-color), 0.14));
    flex-shrink: 0;
}

.week-rule {
    flex: 1 1 auto;
    height: 1px;
    background: linear-gradient(90deg, var(--acg-border-strong, rgba(var(--v-border-color), 0.24)), transparent 88%);
}

/* ── 海报墙网格 ── */
.poster-wall {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(144px, 1fr));
    gap: 18px;
    padding: 8px 2px;
    margin: -8px -2px;
}

@media (min-width: 900px) {
    .poster-wall {
        grid-template-columns: repeat(auto-fill, minmax(186px, 1fr));
        gap: 22px;
    }
}

@media (min-width: 1920px) {
    .poster-wall {
        grid-template-columns: repeat(auto-fill, minmax(198px, 1fr));
    }
}

/* ── 回到顶部悬浮钮（零 backdrop-filter，统一圆角矩形，纯 GPU 显隐零重排） ── */
.back-top {
    position: fixed;
    right: 22px;
    bottom: 24px;
    z-index: 40;
    width: 44px;
    height: 44px;
    border-radius: var(--acg-r-md, 10px);
    border: 1px solid var(--acg-border-strong, rgba(var(--v-border-color), 0.24));
    background: var(--acg-surface-elevated, var(--acg-surface-hover, rgba(var(--v-theme-surface), 0.88)));
    color: rgb(var(--v-theme-on-surface));
    box-shadow: var(--acg-highlight, inset 0 1px 0 rgba(255, 255, 255, 0.1)), 0 10px 26px rgba(0, 0, 0, 0.26);
    display: grid;
    place-items: center;
    cursor: pointer;
    opacity: 0;
    visibility: hidden;
    pointer-events: none;
    transform: translateY(12px) scale(0.85);
    transition:
        opacity 200ms ease,
        transform 220ms var(--m-ease-spring),
        visibility 200ms ease,
        border-color 180ms ease;
}

.back-top.is-visible {
    opacity: 1;
    visibility: visible;
    pointer-events: auto;
    transform: translateY(0) scale(1);
}

.back-top.is-mobile {
    bottom: calc(80px + env(safe-area-inset-bottom, 0px));
    right: 16px;
}

@media (hover: hover) {
    .back-top.is-visible:hover {
        transform: translateY(-3px) scale(1.06);
        border-color: rgba(var(--v-theme-primary), 0.72);
    }
}
</style>
