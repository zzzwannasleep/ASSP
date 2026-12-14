<script setup lang="ts">
import {computed, nextTick, onBeforeUnmount, onMounted, ref, watch} from 'vue'
import {useRouter} from 'vue-router'
import {useDisplay} from 'vuetify'
import {useShell} from '@/composables/useShell'
import './preset.css'

/**
 * 二次元（ACG）外壳 — 全宽悬浮玻璃导航岛 + 真实弹性滑动指示器：
 *  - PC 端：顶部通宽悬浮玻璃导航岛，三列对称网格（1fr auto 1fr）锁死中轴；
 *    切换路由时顶栏宽度与主导航绝对静止，仅右侧搜索框平滑淡入淡出，导航滑块 GPU 弹性滑行。
 *  - 移动端（按 UA / 触控设备判定，PC 缩放绝不误切）：顶部悬浮玻璃条 + 底部弹性滑块玻璃导航坞。
 */
const {mobile} = useDisplay()
const router = useRouter()
const s = useShell()
const logoUrl = `${import.meta.env.BASE_URL}icon-192.png`

const go = (to: string) => void router.push(to)

const modeLabel = computed(() => ({
  light: '浅色模式',
  dark: '深色模式',
  system: '跟随系统',
}[s.prefs.mode]))

const activeIndex = computed(() => s.nav.value.findIndex(n => s.isActive(n.to)))

/* ── PC 端导航弹性滑块（纯 GPU translate3d + width，首次挂载无飞入）── */
const navEl = ref<HTMLElement | null>(null)
const tabEls: (HTMLElement | null)[] = []
let tabMetrics: {x: number; w: number}[] = []
const gliderX = ref(0)
const gliderW = ref(0)
const gliderReady = ref(false)
const gliderAnimate = ref(false)
let navRo: ResizeObserver | null = null

function setTabRef(el: unknown, idx: number) {
  tabEls[idx] = el instanceof HTMLElement ? el : null
}

function measureTabs() {
  tabMetrics = s.nav.value.map((_, i) => {
    const el = tabEls[i]
    return el ? {x: el.offsetLeft, w: el.offsetWidth} : {x: 0, w: 0}
  })
}

function syncGlider(animate: boolean) {
  const idx = activeIndex.value
  const m = idx >= 0 ? tabMetrics[idx] : undefined
  if (!m || m.w <= 0) {
    gliderReady.value = false
    return
  }
  if (!gliderReady.value) {
    gliderAnimate.value = false
    gliderX.value = m.x
    gliderW.value = m.w
    gliderReady.value = true
    requestAnimationFrame(() => {
      gliderAnimate.value = true
    })
    return
  }
  gliderAnimate.value = animate
  gliderX.value = m.x
  gliderW.value = m.w
  if (!animate) {
    requestAnimationFrame(() => {
      gliderAnimate.value = true
    })
  }
}

function remeasureAndSync(animate = false) {
  measureTabs()
  syncGlider(animate)
}

const gliderStyle = computed(() => ({
  width: `${gliderW.value}px`,
  transform: `translate3d(${gliderX.value}px, 0, 0)`,
  opacity: gliderReady.value ? 1 : 0,
}))

const mobileGliderStyle = computed(() => {
  const idx = activeIndex.value
  if (idx < 0) return {opacity: 0, transform: 'translate3d(0, 0, 0)'}
  return {
    opacity: 1,
    transform: `translate3d(calc(${idx} * 100%), 0, 0)`,
  }
})

watch(navEl, (el) => {
  navRo?.disconnect()
  navRo = null
  if (!el) {
    gliderReady.value = false
    gliderAnimate.value = false
    return
  }
  void nextTick(() => {
    remeasureAndSync(false)
    if (typeof ResizeObserver !== 'undefined') {
      navRo = new ResizeObserver(() => remeasureAndSync(false))
      navRo.observe(el)
    }
  })
}, {immediate: true})

watch(activeIndex, () => {
  if (!navEl.value) return
  if (!tabMetrics.length) measureTabs()
  syncGlider(true)
})

const badgeKey = computed(() => s.nav.value.map(n => n.badge()).join(','))
watch(badgeKey, () => {
  if (!navEl.value) return
  void nextTick(() => remeasureAndSync(false))
})

/* 按 `/` 快速聚焦订阅页搜索框，类似现代文档与媒体站手感 */
const searchInput = ref<HTMLInputElement | null>(null)
function onKeydown(e: KeyboardEvent) {
  if (mobile.value || !s.showSearch.value) return
  if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return
  const tag = (document.activeElement?.tagName || '').toLowerCase()
  if (tag === 'input' || tag === 'textarea' || (document.activeElement as HTMLElement | null)?.isContentEditable) return
  e.preventDefault()
  searchInput.value?.focus()
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  void document.fonts?.ready.then(() => {
    if (navEl.value) remeasureAndSync(false)
  })
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  navRo?.disconnect()
  navRo = null
})
</script>

<template>
  <!-- ══ PC 端：通宽悬浮玻璃导航岛（全局外壳唯一 backdrop-filter）══ -->
  <header v-if="!mobile" class="acg-island-bar">
    <div class="acg-island">
      <!-- 左：品牌徽标 -->
      <button class="island-brand" type="button" @click="go('/dashboard')">
        <span class="island-logo">
          <img :src="logoUrl" alt="ANI-RSS" class="island-logo-img" height="24" width="24"/>
        </span>
        <span class="island-wordmark">ANI-RSS</span>
      </button>

      <!-- 中：分段横向导航轨道（三列对称网格锁死正中 + GPU 弹性滑块） -->
      <nav ref="navEl" aria-label="主导航" class="island-nav">
        <span
            :class="{'island-glider--instant': !gliderAnimate}"
            :style="gliderStyle"
            aria-hidden="true"
            class="island-glider"
        />
        <button
            v-for="(n, idx) in s.nav.value"
            :key="n.to"
            :ref="el => setTabRef(el, idx)"
            :aria-current="s.isActive(n.to) ? 'page' : undefined"
            :class="{'island-tab--on': s.isActive(n.to)}"
            class="island-tab"
            type="button"
            @click="go(n.to)"
        >
          <v-icon :icon="n.icon" class="island-tab-icon" size="16"/>
          <span class="island-tab-label">{{ n.label }}</span>
          <span v-if="n.badge() > 0" class="island-tab-badge">{{ n.badge() }}</span>
        </button>
      </nav>

      <!-- 右：搜索（仅订阅页平滑淡入） / 在线订阅计数 / 主题与退出 -->
      <div class="island-tools">
        <Transition name="island-search-fade">
          <div v-if="s.showSearch.value" class="island-search">
            <v-icon class="island-search-icon" icon="mdi-magnify" size="16"/>
            <input
                ref="searchInput"
                v-model="s.ani.keyword"
                aria-label="搜索订阅"
                class="island-search-input"
                placeholder="搜索标题 / 拼音"
                type="text"
            />
            <button
                v-if="s.ani.keyword"
                aria-label="清空搜索"
                class="island-search-clear"
                type="button"
                @click="s.ani.keyword = ''"
            >
              <v-icon icon="mdi-close" size="14"/>
            </button>
            <kbd v-else class="kbd-hint">/</kbd>
          </div>
        </Transition>

        <div :title="`已启用 ${s.ani.enabledCount} / 共 ${s.ani.total} 部订阅`" class="island-status">
          <span class="status-dot"/>
          <span class="status-num">{{ s.ani.enabledCount }}</span>
          <span class="status-sep">/</span>
          <span class="status-total">{{ s.ani.total }}</span>
        </div>

        <v-btn
            :title="`主题：${modeLabel}（点击切换）`"
            class="island-action"
            icon
            size="small"
            variant="text"
            @click="s.cycleTheme"
        >
          <Transition mode="out-in" name="theme-icon-spin">
            <v-icon :key="s.themeIcon.value" :icon="s.themeIcon.value" size="20"/>
          </Transition>
        </v-btn>
        <v-btn
            class="island-action"
            icon="mdi-logout"
            size="small"
            title="退出登录"
            variant="text"
            @click="s.logout"
        />
      </div>
    </div>
  </header>

  <!-- ══ 移动端：顶部精简悬浮玻璃条 ══ -->
  <header v-if="mobile" class="acg-mobile-header">
    <button class="mobile-brand" type="button" @click="go('/dashboard')">
      <span class="mobile-logo">
        <img :src="logoUrl" alt="ANI-RSS" class="mobile-logo-img" height="20" width="20"/>
      </span>
      <span class="mobile-title">{{ s.title.value }}</span>
    </button>

    <div class="mobile-actions">
      <v-btn
          :title="`主题：${modeLabel}（点击切换）`"
          class="island-action"
          icon
          size="small"
          variant="text"
          @click="s.cycleTheme"
      >
        <Transition mode="out-in" name="theme-icon-spin">
          <v-icon :key="s.themeIcon.value" :icon="s.themeIcon.value" size="20"/>
        </Transition>
      </v-btn>
      <v-btn
          class="island-action"
          icon="mdi-logout"
          size="small"
          title="退出登录"
          variant="text"
          @click="s.logout"
      />
    </div>
  </header>

  <!-- ══ 主内容画布（无侧栏占位，通过内层容器声明 --ani-page-* 精确匹配视口）══ -->
  <v-main>
    <div :class="mobile ? 'acg-main--mobile' : 'acg-main--desktop'" class="acg-main">
      <div v-if="s.showSearch.value && mobile" class="mobile-search-wrap">
        <v-text-field
            v-model="s.ani.keyword"
            clearable
            density="compact"
            hide-details
            placeholder="搜索订阅"
            prepend-inner-icon="mdi-magnify"
        />
      </div>

      <!-- keep-alive：切走再切回来不重新挂载、保留滚动位置（不套 transition 避免 out-in 死锁） -->
      <router-view v-slot="{Component}">
        <keep-alive :max="4">
          <component :is="Component"/>
        </keep-alive>
      </router-view>
    </div>
  </v-main>

  <!-- ══ 移动端：底部悬浮玻璃导航坞（等宽五栏 + 纯 GPU 弹性滑块）══ -->
  <nav
      v-if="mobile"
      :style="{'--dock-count': s.nav.value.length}"
      aria-label="主导航"
      class="acg-mobile-dock"
  >
    <span :style="mobileGliderStyle" aria-hidden="true" class="mobile-dock-glider"/>
    <button
        v-for="n in s.nav.value"
        :key="n.to"
        :aria-current="s.isActive(n.to) ? 'page' : undefined"
        :class="{'is-active': s.isActive(n.to)}"
        class="mobile-dock-item"
        type="button"
        @click="go(n.to)"
    >
      <v-icon :icon="n.icon" class="mobile-dock-icon" size="20"/>
      <span class="mobile-dock-label">{{ n.label }}</span>
      <span v-if="n.badge() > 0 && n.to === '/downloads'" class="mobile-dock-dot"/>
    </button>
  </nav>
</template>

<style scoped>
/* ══════════════════════════════════════════════════════════════
   PC 端：全宽悬浮玻璃导航岛（严格三列对称，切路由零晃动）
   ══════════════════════════════════════════════════════════════ */
.acg-island-bar {
    position: fixed;
    top: 14px;
    left: 0;
    right: 0;
    z-index: 900;
    display: flex;
    justify-content: center;
    padding-inline: 20px;
    pointer-events: none;
}

.acg-island {
    pointer-events: auto;
    width: 100%;
    max-width: none;
    height: 56px;
    padding: 0 12px 0 14px;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    align-items: center;
    gap: 14px;
    border-radius: var(--acg-r-lg, 14px);
    background: var(--acg-surface);
    backdrop-filter: blur(10px) saturate(1.22);
    -webkit-backdrop-filter: blur(10px) saturate(1.22);
    border: 1px solid var(--acg-border-strong);
    box-shadow: var(--acg-highlight), var(--acg-island-shadow, 0 10px 30px rgba(4, 10, 26, 0.22));
    isolation: isolate;
    contain: layout style;
}

/* ── 左：品牌徽标（严格锁死左侧）── */
.island-brand {
    justify-self: start;
    display: inline-flex;
    align-items: center;
    gap: 10px;
    padding: 4px 10px 4px 4px;
    border: none;
    border-radius: var(--acg-r-md, 10px);
    background: transparent;
    color: rgb(var(--v-theme-on-surface));
    cursor: pointer;
    user-select: none;
    transition: background-color 160ms var(--m-ease), transform 160ms var(--m-ease-spring);
}

.island-brand:hover {
    background: rgba(var(--v-theme-primary), 0.08);
}

.island-brand:active {
    transform: scale(0.97);
}

.island-logo {
    flex: 0 0 34px;
    width: 34px;
    height: 34px;
    border-radius: 9px;
    display: grid;
    place-items: center;
    background: var(--acg-field-bg);
    border: 1px solid var(--acg-border-strong);
    box-shadow: var(--acg-highlight);
    transition: transform 220ms var(--m-ease-spring);
}

.island-logo-img {
    width: 24px;
    height: 24px;
    object-fit: contain;
    display: block;
}

.island-brand:hover .island-logo {
    transform: scale(1.06) rotate(-4deg);
}

.island-wordmark {
    font-family: var(--ani-font-title, inherit);
    font-weight: 800;
    letter-spacing: 0.03em;
    font-size: 14.5px;
    line-height: 1;
    white-space: nowrap;
}

/* ── 中：分段横向导航轨道 + 真实弹性滑块 ── */
.island-nav {
    justify-self: center;
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 4px;
    border-radius: 11px;
    background: rgba(var(--v-theme-on-surface), 0.05);
    border: 1px solid var(--acg-border);
    min-width: 0;
}

.island-glider {
    position: absolute;
    top: 4px;
    bottom: 4px;
    left: 0;
    z-index: 0;
    box-sizing: border-box;
    border-radius: 8px;
    background: linear-gradient(
        180deg,
        rgba(var(--v-theme-primary), 0.24) 0%,
        rgba(var(--v-theme-primary), 0.14) 100%
    );
    border: 1px solid rgba(var(--v-theme-primary), 0.36);
    box-shadow:
        inset 0 1px 0 rgba(255, 255, 255, 0.22),
        0 2px 10px rgba(var(--v-theme-primary), 0.16);
    pointer-events: none;
    will-change: transform, width;
    transition:
        transform 320ms cubic-bezier(0.22, 1, 0.36, 1),
        width 320ms cubic-bezier(0.22, 1, 0.36, 1),
        opacity 200ms ease;
}

:global(html[data-ani-mode="light"]) .island-glider {
    background: linear-gradient(
        180deg,
        rgba(var(--v-theme-primary), 0.18) 0%,
        rgba(var(--v-theme-primary), 0.11) 100%
    );
    border-color: rgba(var(--v-theme-primary), 0.32);
    box-shadow:
        inset 0 1px 0 rgba(255, 255, 255, 0.82),
        0 2px 8px rgba(var(--v-theme-primary), 0.10);
}

.island-glider::after {
    content: '';
    position: absolute;
    left: 50%;
    bottom: 2px;
    width: 20px;
    height: 2.5px;
    border-radius: 999px;
    background: rgb(var(--v-theme-primary));
    box-shadow: 0 0 8px rgba(var(--v-theme-primary), 0.72);
    transform: translateX(-50%);
    pointer-events: none;
}

.island-glider--instant {
    transition: none !important;
}

.island-tab {
    position: relative;
    z-index: 1;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 34px;
    padding: 0 12px;
    border-radius: 8px;
    border: 1px solid transparent;
    background: transparent;
    color: rgba(var(--v-theme-on-surface), 0.76);
    font-size: 13px;
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
    user-select: none;
    transition:
        background-color 180ms var(--m-ease),
        color 180ms var(--m-ease),
        transform 160ms var(--m-ease-spring);
}

.island-tab:hover:not(.island-tab--on) {
    background: rgba(var(--v-theme-on-surface), 0.07);
    color: rgb(var(--v-theme-on-surface));
}

.island-tab:active {
    transform: scale(0.96);
}

.island-tab--on {
    background: transparent;
    color: rgb(var(--v-theme-primary));
}

.island-tab-icon {
    flex: 0 0 auto;
    transition: transform 240ms var(--m-ease-spring);
}

.island-tab--on .island-tab-icon {
    transform: scale(1.08);
}

.island-tab-label {
    line-height: 1;
}

.island-tab-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 18px;
    height: 18px;
    padding: 0 5px;
    border-radius: var(--acg-r-sm, 6px);
    font-size: 11px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    background: rgba(var(--v-theme-on-surface), 0.10);
    color: rgba(var(--v-theme-on-surface), 0.78);
    transition: background-color 180ms var(--m-ease), color 180ms var(--m-ease);
}

.island-tab--on .island-tab-badge {
    background: rgba(var(--v-theme-primary), 0.22);
    color: rgb(var(--v-theme-primary));
}

/* ── 右：工具簇（严格锁死右侧，搜索框淡入淡出不影响其他按钮位置）── */
.island-tools {
    justify-self: end;
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
}

/* 搜索框路由进出平滑 GPU 淡入滑入 */
.island-search-fade-enter-active,
.island-search-fade-leave-active {
    transition:
        opacity 220ms cubic-bezier(0.22, 1, 0.36, 1),
        transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
}

.island-search-fade-enter-from,
.island-search-fade-leave-to {
    opacity: 0;
    transform: translate3d(8px, 0, 0) scale(0.96);
}

/* 固定宽度 196px：聚焦仅切描边与光环，零布局回流 */
.island-search {
    position: relative;
    display: flex;
    align-items: center;
    width: 196px;
    height: 36px;
    padding: 0 8px 0 10px;
    gap: 6px;
    border-radius: var(--acg-r-md, 10px);
    background: var(--acg-field-bg);
    border: 1px solid var(--acg-border);
    box-shadow: var(--acg-highlight);
    transition: background-color 160ms var(--m-ease), border-color 160ms var(--m-ease);
}

.island-search:hover {
    background: var(--acg-field-bg-hover);
    border-color: var(--acg-border-strong);
}

.island-search:focus-within {
    background: var(--acg-field-bg-hover);
    border-color: rgba(var(--v-theme-primary), 0.72);
    box-shadow: 0 0 0 3px rgba(var(--v-theme-primary), 0.18), var(--acg-highlight);
}

.island-search-icon {
    flex: 0 0 auto;
    color: rgba(var(--v-theme-on-surface), 0.56);
    pointer-events: none;
}

.island-search-input {
    flex: 1 1 auto;
    min-width: 0;
    height: 100%;
    border: none;
    outline: none;
    background: transparent;
    color: rgb(var(--v-theme-on-surface));
    font-size: 13px;
    font-family: inherit;
}

.island-search-input::placeholder {
    color: rgba(var(--v-theme-on-surface), 0.48);
}

.island-search-clear {
    flex: 0 0 auto;
    width: 22px;
    height: 22px;
    border: none;
    border-radius: 6px;
    background: rgba(var(--v-theme-on-surface), 0.10);
    color: rgba(var(--v-theme-on-surface), 0.74);
    display: grid;
    place-items: center;
    cursor: pointer;
    transition:
        background-color 140ms ease,
        color 140ms ease,
        transform 140ms var(--m-ease-spring);
}

.island-search-clear:hover {
    background: rgba(var(--v-theme-on-surface), 0.18);
    color: rgb(var(--v-theme-on-surface));
}

.island-search-clear:active {
    transform: scale(0.9);
}

.kbd-hint {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 20px;
    height: 20px;
    padding: 0 5px;
    border-radius: var(--acg-r-sm, 6px);
    font-family: var(--ani-font-mono, monospace);
    font-size: 0.7rem;
    font-weight: 600;
    color: rgba(var(--v-theme-on-surface), 0.52);
    background: rgba(var(--v-theme-on-surface), 0.08);
    border: 1px solid var(--acg-border);
    pointer-events: none;
}

.island-status {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 36px;
    padding: 0 11px;
    border-radius: var(--acg-r-md, 10px);
    background: var(--acg-field-bg);
    border: 1px solid var(--acg-border);
    font-size: 0.78rem;
    font-variant-numeric: tabular-nums;
    user-select: none;
    flex-shrink: 0;
}

@media (max-width: 1119.98px) {
    .island-status {
        display: none;
    }
}

@media (max-width: 1099.98px) {
    .island-tab {
        padding: 0 10px;
    }

    .island-search {
        width: 156px;
    }
}

.status-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: rgb(var(--v-theme-success));
    box-shadow: 0 0 8px rgba(var(--v-theme-success), 0.65);
}

.status-num {
    font-weight: 700;
    color: rgb(var(--v-theme-on-surface));
}

.status-sep {
    opacity: 0.45;
}

.status-total {
    opacity: 0.72;
}

.island-action {
    border-radius: var(--acg-r-md, 10px) !important;
    width: 36px;
    height: 36px;
    min-width: 36px;
    min-height: 36px;
    transition: transform 160ms var(--m-ease-spring), background-color 160ms var(--m-ease);
}

.island-action:active {
    transform: scale(0.94);
}

/* 主题切换图标旋转缩放过渡 */
.theme-icon-spin-enter-active,
.theme-icon-spin-leave-active {
    transition: transform 220ms var(--m-ease-spring), opacity 160ms ease;
}

.theme-icon-spin-enter-from {
    opacity: 0;
    transform: rotate(-75deg) scale(0.6);
}

.theme-icon-spin-leave-to {
    opacity: 0;
    transform: rotate(75deg) scale(0.6);
}

/* ══════════════════════════════════════════════════════════════
   主内容画布让位（同步声明 --ani-page-* 供设置/日志整屏视图对齐）
   ══════════════════════════════════════════════════════════════ */
.acg-main--desktop {
    padding-top: 86px;
    padding-bottom: 16px;
    --ani-page-top: 86px;
    --ani-page-bottom: 16px;
}

.acg-main--mobile {
    padding-top: 6px;
    padding-bottom: calc(82px + env(safe-area-inset-bottom, 0px));
    --ani-page-top: 64px;
    --ani-page-bottom: calc(82px + env(safe-area-inset-bottom, 0px));
}

/* ══════════════════════════════════════════════════════════════
   移动端：悬浮顶条 + 悬浮底部导航坞（所有热区 >= 36×36px）
   ══════════════════════════════════════════════════════════════ */
.acg-mobile-header {
    position: sticky;
    top: 8px;
    z-index: 900;
    margin: 8px 10px 0;
    height: 50px;
    padding: 0 8px 0 8px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    border-radius: 12px;
    background: var(--acg-surface);
    backdrop-filter: blur(var(--acg-chrome-blur, 10px)) saturate(1.22);
    -webkit-backdrop-filter: blur(var(--acg-chrome-blur, 10px)) saturate(1.22);
    border: 1px solid var(--acg-border-strong);
    box-shadow: var(--acg-highlight), var(--acg-shadow);
    isolation: isolate;
    contain: layout style;
}

.mobile-brand {
    display: inline-flex;
    align-items: center;
    gap: 9px;
    min-width: 36px;
    min-height: 36px;
    max-width: calc(100% - 88px);
    padding: 2px 6px 2px 2px;
    border: none;
    border-radius: var(--acg-r-md, 10px);
    background: transparent;
    color: rgb(var(--v-theme-on-surface));
    cursor: pointer;
    overflow: hidden;
}

.mobile-logo {
    flex: 0 0 30px;
    width: 30px;
    height: 30px;
    border-radius: 8px;
    display: grid;
    place-items: center;
    background: var(--acg-field-bg);
    border: 1px solid var(--acg-border-strong);
}

.mobile-logo-img {
    width: 20px;
    height: 20px;
    object-fit: contain;
    display: block;
}

.mobile-title {
    font-family: var(--ani-font-title, inherit);
    font-size: 1rem;
    font-weight: 700;
    letter-spacing: 0.01em;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.mobile-actions {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
}

.mobile-search-wrap {
    padding: 6px 12px 0;
}

.acg-mobile-dock {
    position: fixed;
    left: 10px;
    right: 10px;
    bottom: calc(8px + env(safe-area-inset-bottom, 0px));
    z-index: 900;
    display: grid;
    grid-template-columns: repeat(var(--dock-count, 5), minmax(0, 1fr));
    align-items: stretch;
    gap: 0;
    padding: 6px;
    border-radius: var(--acg-r-lg, 14px);
    background: var(--acg-surface);
    backdrop-filter: blur(var(--acg-chrome-blur, 10px)) saturate(1.22);
    -webkit-backdrop-filter: blur(var(--acg-chrome-blur, 10px)) saturate(1.22);
    border: 1px solid var(--acg-border-strong);
    box-shadow: var(--acg-highlight), var(--acg-shadow-elevated);
    isolation: isolate;
    contain: layout style;
}

.mobile-dock-glider {
    position: absolute;
    top: 6px;
    bottom: 6px;
    left: 6px;
    z-index: 0;
    box-sizing: border-box;
    width: calc((100% - 12px) / var(--dock-count, 5));
    border-radius: var(--acg-r-md, 10px);
    background: linear-gradient(
        180deg,
        rgba(var(--v-theme-primary), 0.22) 0%,
        rgba(var(--v-theme-primary), 0.13) 100%
    );
    border: 1px solid rgba(var(--v-theme-primary), 0.34);
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.18);
    pointer-events: none;
    will-change: transform;
    transition:
        transform 320ms cubic-bezier(0.22, 1, 0.36, 1),
        opacity 200ms ease;
}

:global(html[data-ani-mode="light"]) .mobile-dock-glider {
    background: linear-gradient(
        180deg,
        rgba(var(--v-theme-primary), 0.17) 0%,
        rgba(var(--v-theme-primary), 0.10) 100%
    );
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.80);
}

.mobile-dock-item {
    position: relative;
    z-index: 1;
    min-width: 36px;
    min-height: 48px;
    padding: 4px 2px;
    border: 1px solid transparent;
    border-radius: var(--acg-r-md, 10px);
    background: transparent;
    color: rgba(var(--v-theme-on-surface), 0.72);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    cursor: pointer;
    user-select: none;
    transition:
        color 180ms var(--m-ease),
        transform 160ms var(--m-ease-spring);
}

.mobile-dock-item:active {
    transform: scale(0.95);
}

.mobile-dock-item.is-active {
    background: transparent;
    border-color: transparent;
    color: rgb(var(--v-theme-primary));
    font-weight: 700;
}

.mobile-dock-icon {
    transition: transform 240ms var(--m-ease-spring);
}

.mobile-dock-item.is-active .mobile-dock-icon {
    transform: translateY(-1px) scale(1.08);
}

.mobile-dock-label {
    font-size: 11px;
    line-height: 1.15;
    white-space: nowrap;
}

.mobile-dock-dot {
    position: absolute;
    top: 6px;
    right: calc(50% - 14px);
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: rgb(var(--v-theme-primary));
}

@media (prefers-reduced-motion: reduce) {
    .island-brand,
    .island-brand:hover .island-logo,
    .island-glider,
    .island-tab,
    .island-tab-icon,
    .island-action,
    .island-search-fade-enter-active,
    .island-search-fade-leave-active,
    .theme-icon-spin-enter-active,
    .theme-icon-spin-leave-active,
    .mobile-dock-glider,
    .mobile-dock-item,
    .mobile-dock-icon {
        transition: none;
    }

    .island-tab:active,
    .island-action:active,
    .island-brand:active,
    .mobile-dock-item:active {
        transform: none;
    }
}
</style>
