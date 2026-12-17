<script setup lang="ts">
import {useDisplay} from 'vuetify'
import {useShell} from '@/composables/useShell'
import './preset.css'

/**
 * Claude 外壳：顶部暖羊皮纸编辑栏（放射星标 + 衬线字标 + 水平胶囊导航）+ 居中舒朗内容区。
 * 窄屏底栏承接主导航，保留温和纸感。
 */
const {mobile} = useDisplay()
const s = useShell()
</script>

<template>
  <v-app-bar :elevation="0" :height="60" class="cld-bar" color="background">
    <div class="cld-bar-inner">
      <div class="cld-brand">
        <span class="cld-spark" aria-hidden="true">✳</span>
        <span class="cld-wordmark">ANI-RSS</span>
      </div>

      <nav v-if="!mobile" class="cld-nav">
        <router-link
            v-for="n in s.nav.value"
            :key="n.to"
            :to="n.to"
            class="cld-nav-link"
            :class="{active: s.isActive(n.to)}"
        >
          <v-icon :icon="n.icon" size="16"/>
          <span>{{ n.label }}</span>
        </router-link>
      </nav>

      <v-spacer/>

      <v-text-field
          v-if="s.showSearch.value && !mobile"
          v-model="s.ani.keyword"
          class="cld-search"
          clearable
          density="compact"
          hide-details
          :placeholder="s.searchHint.value"
          prepend-inner-icon="mdi-magnify"
          rounded="pill"
          variant="outlined"
      />

      <v-btn :icon="s.themeIcon.value" :title="`主题：${s.prefs.mode}`" size="small" variant="text"
             @click="s.cycleTheme"/>
      <v-btn icon="mdi-logout" size="small" title="退出登录" variant="text" @click="s.logout"/>
    </div>
  </v-app-bar>

  <v-main :style="mobile ? {'--ani-page-bottom': 'calc(68px + env(safe-area-inset-bottom, 0px))'} : undefined">
    <div v-if="s.showSearch.value && mobile" class="px-4 pt-3">
      <v-text-field v-model="s.ani.keyword" clearable density="compact" hide-details
                    placeholder="搜索订阅" prepend-inner-icon="mdi-magnify" rounded="pill" variant="outlined"/>
    </div>
    <router-view v-slot="{Component}">
      <keep-alive :max="4">
        <component :is="Component"/>
      </keep-alive>
    </router-view>
    <div v-if="mobile" :style="{height: 'calc(68px + env(safe-area-inset-bottom, 0px))'}"/>
  </v-main>

  <v-bottom-navigation v-if="mobile" :elevation="0" class="cld-bottom" color="primary" grow>
    <v-btn v-for="n in s.nav.value" :key="n.to" :active="s.isActive(n.to)" :to="n.to" rounded="0">
      <v-icon :icon="n.icon" size="20"/>
      <span class="text-caption mt-1">{{ n.label }}</span>
    </v-btn>
  </v-bottom-navigation>
</template>

<style scoped>
.cld-bar {
    border-bottom: 1px solid rgba(var(--v-theme-on-surface), .09) !important;
}

.cld-bar-inner {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    max-width: 1280px;
    margin: 0 auto;
    padding: 0 16px;
}

.cld-brand {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
}

.cld-spark {
    color: rgb(var(--v-theme-primary));
    font-size: 1.2rem;
    line-height: 1;
}

.cld-wordmark {
    font-family: Georgia, "Times New Roman", "Songti SC", "Noto Serif SC", serif;
    font-size: 1.1rem;
    font-weight: 600;
    letter-spacing: -0.02em;
}

.cld-nav {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-left: 12px;
}

.cld-nav-link {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 6px 12px;
    border-radius: 9999px;
    font-size: .86rem;
    font-weight: 500;
    color: inherit;
    text-decoration: none;
    opacity: .72;
    transition: background-color 180ms ease, opacity 180ms ease, color 180ms ease;
}

.cld-nav-link:hover {
    opacity: 1;
    background: rgba(var(--v-theme-on-surface), .05);
}

.cld-nav-link.active {
    opacity: 1;
    background: rgba(var(--v-theme-primary), .14);
    color: rgb(var(--v-theme-primary));
}

.cld-search {
    flex: 0 1 260px;
    min-width: 140px;
}

.cld-bottom {
    border-top: 1px solid rgba(var(--v-theme-on-surface), .09);
    height: calc(58px + env(safe-area-inset-bottom, 0px)) !important;
}

.cld-bottom :deep(.v-bottom-navigation__content) {
    padding-bottom: env(safe-area-inset-bottom, 0px);
}
</style>
