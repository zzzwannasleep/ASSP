<script setup lang="ts">
import {computed, ref} from 'vue'
import {useDisplay} from 'vuetify'
import {useShell} from '@/composables/useShell'
import './preset.css'

/**
 * 文档站外壳：顶部一条细导航栏 + 左侧分组侧栏 + 居中正文。
 * 与别款侧栏的分别在于「分组」——导航按「追番 / 系统」分节，像文档的目录，
 * 而不是一串平铺的图标。
 */
const {mobile} = useDisplay()
const s = useShell()
const drawer = ref(!mobile.value)
const groups = ['追番', '系统'] as const

/*
 * 收起来只在桌面成立。
 * 窄屏的这个抽屉本来就是盖上来的临时层，收成一条 72px 的窄条既挡内容又没得点。
 */
const collapsed = computed(() => s.prefs.sidebarCollapsed && !mobile.value)
</script>

<template>
  <v-app-bar :elevation="0" class="doc-bar" density="comfortable">
    <v-app-bar-nav-icon v-if="mobile" @click="drawer = !drawer"/>

    <!-- 品牌名右边的留白窄屏减半：360px 上这条顶栏要塞下汉堡键、品牌名、搜索框和两颗图标，
         24px 的余量一让出来，搜索框的占位文字才写得下（test:mobile 量的就是这个） -->
    <v-app-bar-title :class="mobile ? 'mr-3' : 'mr-6'" class="title-fit">
      <span class="brand">ANI<span class="text-primary">-RSS</span></span>
    </v-app-bar-title>

    <v-text-field
        v-if="s.showSearch.value"
        v-model="s.ani.keyword"
        class="search"
        clearable
        density="compact"
        hide-details
        :placeholder="s.searchHint.value"
        prepend-inner-icon="mdi-magnify"
        variant="outlined"
    />

    <v-spacer/>

    <v-btn :icon="s.themeIcon.value" :title="`主题：${s.prefs.mode}`" variant="text" @click="s.cycleTheme"/>
    <v-btn icon="mdi-logout" title="退出登录" variant="text" @click="s.logout"/>
  </v-app-bar>

  <v-navigation-drawer v-model="drawer" :elevation="0" :permanent="!mobile" :rail="collapsed" :temporary="mobile"
                       class="doc-drawer" rail-width="72" width="240">
    <div :class="['doc-drawer-head', {collapsed}]">
      <div v-if="!collapsed" class="text-caption text-medium-emphasis">
        {{ s.ani.enabledCount }} / {{ s.ani.total }} 启用
      </div>
      <v-btn
          v-if="!mobile"
          :aria-expanded="!s.prefs.sidebarCollapsed"
          :icon="collapsed ? 'mdi-chevron-right' : 'mdi-chevron-left'"
          :title="collapsed ? '展开侧栏' : '收起侧栏'"
          class="doc-collapse-btn"
          density="comfortable"
          size="small"
          variant="text"
          @click="s.prefs.sidebarCollapsed = !s.prefs.sidebarCollapsed"
      />
    </div>

    <template v-for="g in groups" :key="g">
      <!-- 收起来时分组名藏掉：72px 的窄条里「追番」两个字要么换行要么截断，
           而收起来之后本来也只剩五个图标，不需要再分节 -->
      <div v-if="!collapsed" class="group-title">{{ g }}</div>
      <v-list class="pt-0" density="comfortable" nav>
        <v-list-item
            v-for="n in s.nav.value.filter(i => i.group === g)"
            :key="n.to"
            :active="s.isActive(n.to)"
            :prepend-icon="collapsed ? n.icon : undefined"
            :title="n.label"
            :to="n.to"
            class="doc-item"
        >
          <template v-if="n.badge() && !collapsed" #append>
            <span class="text-caption text-medium-emphasis">{{ n.badge() }}</span>
          </template>
        </v-list-item>
      </v-list>
    </template>
  </v-navigation-drawer>

  <v-main>
    <!-- 文档站正文都有最大宽度：满屏铺开的长行读起来很累 -->
    <div class="doc-content mx-auto">
      <!-- keep-alive：切走再切回来不重新挂载 —— 列表不重新渲染、滚动位置还在、
           日志和下载器也不必重新拉一遍。4 个刚好装下总览/订阅/下载器/日志。

           没有套 <transition>：它和 keep-alive 一起用会死锁 —— 离场的组件被
           移进 keep-alive 的隐藏容器，leave 过渡永远收不到结束事件，
           out-in 就一直等在那儿，整个路由卡死在上一页。页面自己的入场动效还在。 -->
      <router-view v-slot="{Component}">
        <keep-alive :max="4">
          <component :is="Component"/>
        </keep-alive>
      </router-view>
    </div>
  </v-main>
</template>

<style scoped>
/*
 * Vuetify 的 .v-toolbar-title 是 flex: 1 1（basis 为 0）且 overflow:hidden，
 * 单加 flex-grow-0 会让它宽度直接塌成 0，标题整块消失 —— 必须把 basis 也改成 auto。
 */
.title-fit {
    /* 0 1 而不是 0 0：不跟着抢宽度，但窄屏必须能让 —— 不让的话品牌名会把搜索框顶出顶栏 */
    flex: 0 1 auto;
    min-width: 0;
}

.brand {
    font-weight: 700;
    letter-spacing: -.02em;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.doc-bar {
    border-bottom: 1px solid rgba(128, 128, 128, .22);
}

.search {
    flex: 1 1 180px;
    min-width: 0;
    max-width: 380px;
}

.doc-drawer-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 44px;
    padding: 8px 10px 4px 20px;
}

.doc-drawer-head.collapsed {
    justify-content: center;
    padding: 8px 0 4px;
}

.group-title {
    padding: 12px 20px 4px;
    font-size: .75rem;
    font-weight: 600;
    letter-spacing: .04em;
    opacity: .72;
}

/* 文档式导航：柔和的 8px 圆角胶囊，当前态样式在 preset.css 中压过主题基线 */
.doc-item {
    border-radius: 8px !important;
    transition: background-color var(--m-dur) var(--m-ease), color var(--m-dur) var(--m-ease);
}

.doc-content {
    max-width: 1152px;
}
</style>
