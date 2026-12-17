<script setup lang="ts">
import {useDisplay} from 'vuetify'
import {useShell} from '@/composables/useShell'
import './preset.css'

/**
 * Nintendo 2001 外壳：碳黑网点主机顶栏 + 任天堂红跑道徽章 + 琥珀金硬件导航键。
 */
const {mobile} = useDisplay()
const s = useShell()
</script>

<template>
  <v-app-bar :elevation="0" :height="58" class="ntd-bar">
    <div class="ntd-bar-inner">
      <div class="ntd-racetrack">ANI-RSS</div>

      <nav v-if="!mobile" class="ntd-nav">
        <router-link
            v-for="n in s.nav.value"
            :key="n.to"
            :to="n.to"
            class="ntd-tab"
            :class="{active: s.isActive(n.to)}"
        >
          <v-icon :icon="n.icon" size="15"/>
          <span>{{ n.label }}</span>
        </router-link>
      </nav>

      <v-spacer/>

      <v-text-field
          v-if="s.showSearch.value && !mobile"
          v-model="s.ani.keyword"
          class="ntd-search"
          clearable
          density="compact"
          hide-details
          :placeholder="s.searchHint.value"
          prepend-inner-icon="mdi-magnify"
          theme="dark"
          variant="outlined"
      />

      <v-btn :icon="s.themeIcon.value" :title="`主题：${s.prefs.mode}`" class="ntd-ctrl" size="small" variant="text"
             @click="s.cycleTheme"/>
      <v-btn icon="mdi-logout" class="ntd-ctrl" size="small" title="退出登录" variant="text" @click="s.logout"/>
    </div>
  </v-app-bar>

  <v-main :style="mobile ? {'--ani-page-bottom': 'calc(66px + env(safe-area-inset-bottom, 0px))'} : undefined">
    <div v-if="s.showSearch.value && mobile" class="px-3 pt-3">
      <v-text-field v-model="s.ani.keyword" bg-color="surface" clearable density="compact" hide-details
                    placeholder="搜索订阅" prepend-inner-icon="mdi-magnify" variant="outlined"/>
    </div>
    <router-view v-slot="{Component}">
      <keep-alive :max="4">
        <component :is="Component"/>
      </keep-alive>
    </router-view>
    <div v-if="mobile" :style="{height: 'calc(66px + env(safe-area-inset-bottom, 0px))'}"/>
  </v-main>

  <v-bottom-navigation v-if="mobile" :elevation="0" class="ntd-bottom" grow>
    <v-btn v-for="n in s.nav.value" :key="n.to" :active="s.isActive(n.to)" :to="n.to" class="ntd-bottom-btn"
           rounded="0">
      <v-icon :icon="n.icon" size="20"/>
      <span class="text-caption mt-1">{{ n.label }}</span>
    </v-btn>
  </v-bottom-navigation>
</template>

<style scoped>
.ntd-bar {
    background-color: #21242e !important;
    background-image: radial-gradient(rgba(159, 190, 231, .16) 1px, transparent 1px) !important;
    background-size: 6px 6px !important;
    border-bottom: 3px solid #3d4f97 !important;
    color: #ffffff !important;
}

.ntd-bar-inner {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    max-width: 1320px;
    margin: 0 auto;
    padding: 0 14px;
}

.ntd-racetrack {
    flex-shrink: 0;
    padding: 3px 12px;
    border-radius: 9999px;
    border: 2px solid #ffffff;
    background: #e60012;
    color: #ffffff;
    font-size: .78rem;
    font-weight: 800;
    letter-spacing: .08em;
    box-shadow: 0 2px 0 rgba(0, 0, 0, .45);
}

.ntd-nav {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-left: 8px;
}

.ntd-tab {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 5px 11px;
    border-radius: 3px;
    border: 1px solid #5a5f8c;
    background: #2c3142;
    color: #ecab37;
    font-size: .78rem;
    font-weight: 700;
    text-decoration: none;
    box-shadow: inset 1px 1px 0 rgba(255, 255, 255, .18);
    transition: background-color 120ms ease, color 120ms ease;
}

.ntd-tab:hover {
    background: #3a425e;
    color: #ffd066;
}

.ntd-tab.active {
    background: #f68d1f;
    border-color: #ffd066;
    color: #21242e;
    box-shadow: inset 1px 1px 0 rgba(255, 255, 255, .55);
}

.ntd-search {
    flex: 0 1 230px;
    min-width: 130px;
}

.ntd-ctrl {
    color: #ecab37 !important;
}

.ntd-bottom {
    background: #21242e !important;
    border-top: 3px solid #3d4f97;
    height: calc(58px + env(safe-area-inset-bottom, 0px)) !important;
}

.ntd-bottom-btn {
    color: #9fbee7 !important;
}

.ntd-bottom-btn.v-btn--active {
    color: #f68d1f !important;
}

.ntd-bottom :deep(.v-bottom-navigation__content) {
    padding-bottom: env(safe-area-inset-bottom, 0px);
}
</style>
