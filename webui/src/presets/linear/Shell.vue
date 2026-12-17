<script setup lang="ts">
import {useDisplay} from 'vuetify'
import {useShell} from '@/composables/useShell'
import './preset.css'

/**
 * Linear 外壳：左侧 224px 精密工作区侧栏 + 顶部 48px 细线命令栏。
 * 窄屏退化为紧凑底栏，保持零装饰、1px 细线边界与克制的薰衣草紫点缀。
 */
const {mobile} = useDisplay()
const s = useShell()
</script>

<template>
  <v-navigation-drawer v-if="!mobile" :width="224" class="lin-sidebar" permanent>
    <div class="lin-brand">
      <span class="lin-mark" aria-hidden="true"/>
      <span class="lin-brand-name">ANI-RSS</span>
      <span class="lin-badge">LINEAR</span>
    </div>

    <v-list class="px-2 pt-2" density="compact" nav>
      <v-list-item
          v-for="n in s.nav.value"
          :key="n.to"
          :active="s.isActive(n.to)"
          :prepend-icon="n.icon"
          :title="n.label"
          :to="n.to"
          class="lin-nav-item"
          rounded="md"
      />
    </v-list>

    <template #append>
      <div class="lin-foot">
        <v-btn :icon="s.themeIcon.value" :title="`主题：${s.prefs.mode}`" density="compact" size="small" variant="text"
               @click="s.cycleTheme"/>
        <v-spacer/>
        <v-btn icon="mdi-logout" size="small" density="compact" title="退出登录" variant="text" @click="s.logout"/>
      </div>
    </template>
  </v-navigation-drawer>

  <v-app-bar :elevation="0" :height="52" class="lin-topbar" color="background">
    <v-app-bar-title class="lin-title">{{ s.title.value }}</v-app-bar-title>

    <v-text-field
        v-if="s.showSearch.value && !mobile"
        v-model="s.ani.keyword"
        class="lin-search"
        clearable
        density="compact"
        hide-details
        :placeholder="s.searchHint.value"
        prepend-inner-icon="mdi-magnify"
        variant="outlined"
    />

    <v-spacer/>

    <template v-if="mobile">
      <v-btn :icon="s.themeIcon.value" :title="`主题：${s.prefs.mode}`" size="small" variant="text"
             @click="s.cycleTheme"/>
      <v-btn icon="mdi-logout" size="small" title="退出登录" variant="text" @click="s.logout"/>
    </template>
  </v-app-bar>

  <v-main :style="mobile ? {'--ani-page-bottom': 'calc(64px + env(safe-area-inset-bottom, 0px))'} : undefined">
    <div v-if="s.showSearch.value && mobile" class="px-3 pt-3">
      <v-text-field v-model="s.ani.keyword" clearable density="compact" hide-details
                    placeholder="搜索订阅" prepend-inner-icon="mdi-magnify" variant="outlined"/>
    </div>
    <router-view v-slot="{Component}">
      <keep-alive :max="4">
        <component :is="Component"/>
      </keep-alive>
    </router-view>
    <div v-if="mobile" :style="{height: 'calc(64px + env(safe-area-inset-bottom, 0px))'}"/>
  </v-main>

  <v-bottom-navigation v-if="mobile" :elevation="0" class="lin-bottom-nav" grow>
    <v-btn v-for="n in s.nav.value" :key="n.to" :active="s.isActive(n.to)" :to="n.to" rounded="0">
      <v-icon :icon="n.icon" size="20"/>
      <span class="text-caption mt-1">{{ n.label }}</span>
    </v-btn>
  </v-bottom-navigation>
</template>

<style scoped>
.lin-sidebar {
    border-right: 1px solid rgba(var(--v-theme-on-surface), .1) !important;
}

.lin-brand {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 52px;
    padding: 0 14px;
    border-bottom: 1px solid rgba(var(--v-theme-on-surface), .08);
}

.lin-mark {
    width: 10px;
    height: 10px;
    border-radius: 3px;
    background: rgb(var(--v-theme-primary));
    flex-shrink: 0;
}

.lin-brand-name {
    font-size: .875rem;
    font-weight: 600;
    letter-spacing: -0.02em;
}

.lin-badge {
    margin-left: auto;
    font-family: var(--ani-font-mono, ui-monospace, monospace);
    font-size: .625rem;
    letter-spacing: .06em;
    padding: 1px 5px;
    border-radius: 4px;
    border: 1px solid rgba(var(--v-theme-on-surface), .14);
    opacity: .65;
}

.lin-nav-item {
    min-height: 34px !important;
    margin-bottom: 2px;
    font-size: .84rem;
}

.lin-foot {
    display: flex;
    align-items: center;
    padding: 8px 12px;
    border-top: 1px solid rgba(var(--v-theme-on-surface), .08);
}

.lin-topbar {
    border-bottom: 1px solid rgba(var(--v-theme-on-surface), .08) !important;
}

.lin-title {
    flex: 0 1 auto;
    min-width: 0;
    font-size: .95rem;
    font-weight: 600;
    letter-spacing: -0.02em;
}

.lin-search {
    flex: 1 1 180px;
    min-width: 0;
    max-width: 340px;
}

.lin-bottom-nav {
    border-top: 1px solid rgba(var(--v-theme-on-surface), .1);
    height: calc(56px + env(safe-area-inset-bottom, 0px)) !important;
}

.lin-bottom-nav :deep(.v-bottom-navigation__content) {
    padding-bottom: env(safe-area-inset-bottom, 0px);
}
</style>
