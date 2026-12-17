<script setup lang="ts">
import {useDisplay} from 'vuetify'
import {useShell} from '@/composables/useShell'
import './preset.css'

/**
 * Apple 外壳：48px 半透明毛玻璃全局导航条（居中极简导航项）+ 宽敞画廊画布。
 */
const {mobile} = useDisplay()
const s = useShell()
</script>

<template>
  <v-app-bar :elevation="0" :height="52" class="apl-bar">
    <div class="apl-bar-inner">
      <div class="apl-brand">
        <v-icon icon="mdi-play-circle-outline" size="20"/>
        <span class="apl-wordmark">ANI-RSS</span>
      </div>

      <nav v-if="!mobile" class="apl-nav">
        <router-link
            v-for="n in s.nav.value"
            :key="n.to"
            :to="n.to"
            class="apl-link"
            :class="{active: s.isActive(n.to)}"
        >
          {{ n.label }}
        </router-link>
      </nav>

      <div class="apl-actions">
        <v-text-field
            v-if="s.showSearch.value && !mobile"
            v-model="s.ani.keyword"
            class="apl-search"
            clearable
            density="compact"
            flat
            hide-details
            :placeholder="s.searchHint.value"
            prepend-inner-icon="mdi-magnify"
            rounded="pill"
            variant="solo-filled"
        />
        <v-btn :icon="s.themeIcon.value" :title="`主题：${s.prefs.mode}`" size="small" variant="text"
               @click="s.cycleTheme"/>
        <v-btn icon="mdi-logout" size="small" title="退出登录" variant="text" @click="s.logout"/>
      </div>
    </div>
  </v-app-bar>

  <v-main :style="mobile ? {'--ani-page-bottom': 'calc(68px + env(safe-area-inset-bottom, 0px))'} : undefined">
    <div v-if="s.showSearch.value && mobile" class="px-4 pt-3">
      <v-text-field v-model="s.ani.keyword" clearable density="compact" flat hide-details
                    placeholder="搜索订阅" prepend-inner-icon="mdi-magnify" rounded="pill" variant="solo-filled"/>
    </div>
    <router-view v-slot="{Component}">
      <keep-alive :max="4">
        <component :is="Component"/>
      </keep-alive>
    </router-view>
    <div v-if="mobile" :style="{height: 'calc(68px + env(safe-area-inset-bottom, 0px))'}"/>
  </v-main>

  <v-bottom-navigation v-if="mobile" :elevation="0" class="apl-bottom" color="primary" grow>
    <v-btn v-for="n in s.nav.value" :key="n.to" :active="s.isActive(n.to)" :to="n.to" rounded="0">
      <v-icon :icon="n.icon" size="20"/>
      <span class="text-caption mt-1">{{ n.label }}</span>
    </v-btn>
  </v-bottom-navigation>
</template>

<style scoped>
.apl-bar {
    background: rgba(var(--v-theme-surface), .78) !important;
    backdrop-filter: saturate(180%) blur(20px);
    -webkit-backdrop-filter: saturate(180%) blur(20px);
    border-bottom: 1px solid rgba(var(--v-theme-on-surface), .08) !important;
}

.apl-bar-inner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    width: 100%;
    max-width: 1280px;
    margin: 0 auto;
    padding: 0 20px;
}

.apl-brand {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
}

.apl-wordmark {
    font-size: .95rem;
    font-weight: 600;
    letter-spacing: -0.025em;
}

.apl-nav {
    display: flex;
    align-items: center;
    gap: 24px;
}

.apl-link {
    font-size: .82rem;
    font-weight: 400;
    color: inherit;
    text-decoration: none;
    opacity: .68;
    transition: opacity 180ms ease, color 180ms ease;
}

.apl-link:hover {
    opacity: 1;
}

.apl-link.active {
    opacity: 1;
    color: rgb(var(--v-theme-primary));
    font-weight: 500;
}

.apl-actions {
    display: flex;
    align-items: center;
    gap: 4px;
}

.apl-search {
    width: 220px;
}

.apl-bottom {
    background: rgba(var(--v-theme-surface), .84) !important;
    backdrop-filter: saturate(180%) blur(20px);
    border-top: 1px solid rgba(var(--v-theme-on-surface), .08);
    height: calc(58px + env(safe-area-inset-bottom, 0px)) !important;
}

.apl-bottom :deep(.v-bottom-navigation__content) {
    padding-bottom: env(safe-area-inset-bottom, 0px);
}
</style>
