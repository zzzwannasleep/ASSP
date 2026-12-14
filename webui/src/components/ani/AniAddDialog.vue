<script setup lang="ts">
import {computed, ref} from 'vue'
import {useDisplay} from 'vuetify'
import type {BgmInfo} from '@shared/types'
import * as api from '@shared/api'
import {proxyImage} from '@shared/http'
import {useUiStore} from '@/stores/ui'
import type {AniScreen} from '@/composables/useAniScreen'
import SourceBrowserDialog from './SourceBrowserDialog.vue'
import {groupPicked, type BatchRequest, type PickedGroup} from './batch'

const model = defineModel<boolean>({required: true})
const props = defineProps<{s: AniScreen}>()

const ui = useUiStore()
const {mobile} = useDisplay()

const busy = ref(false)

/**
 * 三个番剧源的形式完全一样：填一个 RSS 地址，或者打开番剧列表按星期挑。
 * 差别只有 placeholder 和列表接口，所以共用一套表单。
 */
const SOURCES = [
  {
    id: 'mikan', name: 'Mikan', type: 'mikan',
    ph: 'https://mikanani.me/RSS/Bangumi?bangumiId=xxx&subgroupid=xxx',
  },
  {
    id: 'anibt', name: 'AniBT', type: 'ani-bt',
    ph: 'https://anibt.net/rss/anime.xml?bgmId=xxx&groupSlug=xxx',
  },
  {
    id: 'garden', name: 'AnimeGarden', type: 'anime-garden',
    ph: 'https://api.animes.garden/feed.xml?subject=xxx&fansub=xxx',
  },
] as const

type SourceId = typeof SOURCES[number]['id']

const tab = ref<SourceId | 'other' | 'bgm'>('mikan')
const browsing = ref(false)
const browseSource = ref<SourceId>('mikan')

/** 各来源各记各的地址，切标签页时不会被别的来源覆盖掉 */
const urls = ref<Record<string, string>>({mikan: '', anibt: '', garden: '', other: ''})

const current = computed(() => SOURCES.find(s => s.id === tab.value))

function openBrowser(id: SourceId) {
  browseSource.value = id
  browsing.value = true
}

/**
 * 交给「确认订阅信息」队列。
 *
 * 这里**不再自己解析、也不再自己弹编辑框**：解析、过目、入库三步全在队列那个弹窗里，
 * 手填 RSS / Bangumi 搜索 / 番剧列表三处共用同一套（上游 3.2.48 起也是这么收口的）。
 * 先把自己这层收掉 —— 队列弹窗是同级的一层遮罩，两层叠着会互相抢 Esc 和背景点击。
 */
function handOff(requests: BatchRequest[]) {
  model.value = false
  props.s.openBatch(requests)
}

/** 番剧列表里点「添加」挑回来的一条 */
function onPicked(v: {url: string; bgmUrl?: string; subgroup?: string; match: string[]}) {
  handOff([{
    label: v.subgroup || '订阅',
    dto: {url: v.url, bgmUrl: v.bgmUrl, subgroup: v.subgroup, enable: true},
    match: v.match,
  }])
}

/** 番剧列表里勾了一篮子再点「下一步」：同一部番的多个字幕组会合成一条（其余进备用） */
function onPickedMany(list: PickedGroup[]) {
  handOff(groupPicked(list))
}

/* ── 手填 / 回填的 RSS ── */
/* 只留 BgmUrl：RssToAniDTO 根本没有 title 字段，标题是后端从 Bgm 条目上取的，
   再摆一个「番剧名称」输入框只会让人以为填了有用 */
const otherBgmUrl = ref('')

function parse() {
  const isOther = tab.value === 'other'
  const url = (isOther ? urls.value.other : urls.value[tab.value]).trim()
  if (!url) return ui.error('请填写 RSS 地址')
  if (isOther && !otherBgmUrl.value.trim()) {
    // 上游在这一步就拦：没有 Bgm 条目后端认不出番剧名、季度、总集数
    return ui.error('请填写 BgmUrl，或先用搜索选一个 Bangumi 条目')
  }

  handOff([{
    label: '订阅',
    dto: {
      url,
      /* type 必须带上：AniUtil.getAni 里 type 空着就当 mikan 处理，
         会去 MikanService.getSubgroupId(url) 抠 subgroupId —— AniBT / AnimeGarden 的
         地址里没这个参数，直接抛「获取失败」。取值是后端那个 switch 认的字面量。 */
      type: isOther ? 'other' : current.value!.type,
      bgmUrl: isOther ? otherBgmUrl.value.trim() : undefined,
      enable: true,
    },
  }])
}

/* ── Bangumi 搜索：选中条目后后端直接给订阅对象，不经过 RSS ── */
type BgmViewMode = 'poster' | 'list'
const BGM_VIEW_MODE_KEY = 'ani-rss-bgm-view-mode'

function loadBgmViewMode(): BgmViewMode {
  try {
    const saved = localStorage.getItem(BGM_VIEW_MODE_KEY)
    if (saved === 'poster' || saved === 'list') return saved
  } catch {
    // 忽略存储读取异常
  }
  return mobile.value ? 'list' : 'poster'
}

const bgmViewMode = ref<BgmViewMode>(loadBgmViewMode())

function setBgmViewMode(mode: BgmViewMode) {
  bgmViewMode.value = mode
  try {
    localStorage.setItem(BGM_VIEW_MODE_KEY, mode)
  } catch {
    // 忽略存储写入异常
  }
}

const bgmKeyword = ref('')
const bgmResults = ref<BgmInfo[]>([])
const brokenBgmCovers = ref<Record<string, boolean>>({})

function bgmCoverOf(b: BgmInfo): string {
  const raw = b.images?.large || b.images?.common || b.images?.medium || b.images?.grid || b.images?.small || ''
  if (!raw) return ''
  return __DEMO__ ? raw : proxyImage(raw)
}

async function searchBgm() {
  const k = bgmKeyword.value.trim()
  if (!k) return
  busy.value = true
  brokenBgmCovers.value = {}
  try {
    bgmResults.value = await api.searchBgm(k)
    if (!bgmResults.value.length) ui.warn('没有搜到条目')
  } finally {
    busy.value = false
  }
}

async function pickBgm(b: BgmInfo) {
  busy.value = true
  try {
    const a = await api.getAniBySubjectId(String(b.id))
    handOff([{ani: a, label: a.title || b.nameCn || b.name || '订阅'}])
  } finally {
    busy.value = false
  }
}

function reset() {
  urls.value = {mikan: '', anibt: '', garden: '', other: ''}
  otherBgmUrl.value = ''
  bgmKeyword.value = ''
  bgmResults.value = []
  brokenBgmCovers.value = {}
}
</script>

<template>
  <v-dialog v-model="model" :fullscreen="mobile" :max-width="mobile ? undefined : 960" scrollable @after-leave="reset">
    <v-card>
      <v-card-title class="d-flex align-center py-4">
        添加订阅
        <v-spacer/>
        <v-btn icon="mdi-close" size="small" variant="text" @click="model = false"/>
      </v-card-title>

      <v-tabs v-model="tab" density="comfortable" show-arrows>
        <v-tab v-for="s in SOURCES" :key="s.id" :value="s.id">{{ s.name }}</v-tab>
        <v-tab value="other">其它 RSS</v-tab>
        <v-tab value="bgm">Bangumi</v-tab>
      </v-tabs>
      <v-divider/>

      <v-card-text class="pane">
        <v-tabs-window v-model="tab">
          <!-- ── 三个番剧源共用一套表单 ── -->
          <v-tabs-window-item v-for="s in SOURCES" :key="s.id" :value="s.id">
            <!--
              把「浏览番剧列表」摆在最上面，比 RSS 输入框还显眼：
              没人记得住 bangumiId，正常路径就是按星期翻着挑。
            -->
            <button class="browse" type="button" @click="openBrowser(s.id)">
              <v-icon icon="mdi-calendar-week" size="26"/>
              <span class="browse-text">
                <b>浏览 {{ s.name }} 番剧列表</b>
                <em>按星期看这一季在播什么，挑字幕组和版本</em>
              </span>
              <v-icon icon="mdi-arrow-right" size="20"/>
            </button>

            <div class="or">或者直接填地址</div>

            <v-textarea
                v-model="urls[s.id]" :placeholder="s.ph" auto-grow label="RSS 地址" rows="2"
                persistent-hint hint="不支持聚合订阅：一次更新太多会漏集"/>

            <v-btn class="mt-5" color="primary" prepend-icon="mdi-arrow-right" variant="flat"
                   @click="parse">
              解析
            </v-btn>
          </v-tabs-window-item>

          <!-- ── 其它 RSS ── -->
          <v-tabs-window-item value="other">
            <v-text-field v-model="otherBgmUrl" class="mb-1" label="BgmUrl"
                          placeholder="https://bgm.tv/subject/123456"
                          persistent-hint hint="后端靠它认番剧名、季度和总集数，留空会解析失败">
              <template #append>
                <v-btn icon="mdi-magnify" size="small" variant="tonal" @click="tab = 'bgm'"/>
              </template>
            </v-text-field>
            <v-textarea v-model="urls.other" auto-grow label="RSS 地址" placeholder="https://xxxx.com/a.xml" rows="2"
                        persistent-hint hint="dmhy 等只给磁力链接的 RSS 不支持 Aria2"/>
            <v-btn class="mt-5" color="primary" prepend-icon="mdi-arrow-right" variant="flat"
                   @click="parse">
              解析
            </v-btn>
          </v-tabs-window-item>

          <!-- ── Bangumi ── -->
          <v-tabs-window-item value="bgm">
            <div class="bgm-toolbar">
              <v-text-field
                  v-model="bgmKeyword"
                  append-inner-icon="mdi-magnify"
                  class="bgm-search"
                  hint="选中条目后由后端直接建订阅，不需要 RSS 地址"
                  label="番剧名称"
                  persistent-hint
                  @click:append-inner="searchBgm"
                  @keyup.enter="searchBgm"/>
              <div aria-label="视图模式" class="bgm-view-switch" role="group">
                <span
                    :class="{'is-list': bgmViewMode === 'list'}"
                    aria-hidden="true"
                    class="bgm-view-thumb"
                />
                <button
                    :aria-pressed="bgmViewMode === 'poster'"
                    :class="{'is-active': bgmViewMode === 'poster'}"
                    aria-label="海报墙模式"
                    class="bgm-view-btn"
                    type="button"
                    @click="setBgmViewMode('poster')"
                >
                  <v-icon icon="mdi-view-grid-outline" size="18"/>
                  <span>海报墙</span>
                </button>
                <button
                    :aria-pressed="bgmViewMode === 'list'"
                    :class="{'is-active': bgmViewMode === 'list'}"
                    aria-label="列表模式"
                    class="bgm-view-btn"
                    type="button"
                    @click="setBgmViewMode('list')"
                >
                  <v-icon icon="mdi-view-list-outline" size="18"/>
                  <span>列表</span>
                </button>
              </div>
            </div>

            <Transition v-if="bgmResults.length" mode="out-in" name="bgm-view-fade">
              <!-- 海报墙模式 -->
              <div v-if="bgmViewMode === 'poster'" key="poster" class="bgm-poster-grid">
              <button
                  v-for="b in bgmResults"
                  :key="b.id"
                  class="bgm-poster-card"
                  type="button"
                  @click="pickBgm(b)">
                <div class="bgm-poster-media">
                  <img
                      v-if="bgmCoverOf(b) && !brokenBgmCovers[String(b.id)]"
                      :alt="b.nameCn || b.name || ''"
                      :src="bgmCoverOf(b)"
                      class="bgm-poster-img"
                      decoding="async"
                      loading="lazy"
                      @error="brokenBgmCovers[String(b.id)] = true"/>
                  <div v-else class="bgm-poster-ph">
                    <v-icon icon="mdi-television-classic" size="32"/>
                  </div>
                  <span v-if="b.rating?.score" class="bgm-poster-score">
                    ★ {{ b.rating.score.toFixed(1) }}
                  </span>
                </div>
                <div class="bgm-poster-info">
                  <div :title="b.nameCn || b.name" class="bgm-poster-title">
                    {{ b.nameCn || b.name }}
                  </div>
                  <div v-if="b.nameCn && b.name && b.name !== b.nameCn" :title="b.name" class="bgm-poster-orig">
                    {{ b.name }}
                  </div>
                  <div v-if="b.date" class="bgm-poster-date">{{ b.date }}</div>
                </div>
              </button>
            </div>

              <!-- 列表模式 -->
              <div v-else key="list" class="bgm-list">
              <button
                  v-for="b in bgmResults"
                  :key="b.id"
                  class="bgm-list-item"
                  type="button"
                  @click="pickBgm(b)">
                <div class="bgm-list-cover">
                  <img
                      v-if="bgmCoverOf(b) && !brokenBgmCovers[String(b.id)]"
                      :alt="b.nameCn || b.name || ''"
                      :src="bgmCoverOf(b)"
                      class="bgm-list-cover-img"
                      decoding="async"
                      loading="lazy"
                      @error="brokenBgmCovers[String(b.id)] = true"/>
                  <div v-else class="bgm-poster-ph">
                    <v-icon icon="mdi-television-classic" size="20"/>
                  </div>
                </div>
                <div class="bgm-list-meta">
                  <div class="bgm-list-title">{{ b.nameCn || b.name }}</div>
                  <div v-if="b.nameCn && b.name && b.name !== b.nameCn" class="bgm-list-orig">
                    {{ b.name }}
                  </div>
                  <div v-if="b.date || b.rating?.score" class="bgm-list-sub">
                    <span v-if="b.rating?.score" class="bgm-list-score">★ {{ b.rating.score.toFixed(1) }}</span>
                    <span v-if="b.date">{{ b.date }}</span>
                  </div>
                </div>
                <v-icon class="bgm-list-chev" icon="mdi-chevron-right" size="20"/>
              </button>
            </div>
            </Transition>
          </v-tabs-window-item>
        </v-tabs-window>

        <v-overlay :model-value="busy" class="align-center justify-center" contained persistent>
          <v-progress-circular indeterminate/>
        </v-overlay>
      </v-card-text>
    </v-card>
  </v-dialog>

  <!--
    浏览番剧列表：按需挂载，点开「浏览 ... 番剧列表」前不预热挂载整套浏览器组件；
    单条「添加」和勾一篮子「下一步」都从这里出去，真正入库在「确认订阅信息」那个队列弹窗里逐条过。
  -->
  <SourceBrowserDialog v-if="browsing" v-model="browsing" :source="browseSource"
                       @pick="onPicked" @pick-many="onPickedMany"/>
</template>

<style scoped>
/* 表单本身给足留白：上面是 tab，下面是按钮，挤在一起点着容易点错 */
.pane {
    min-height: 380px;
    padding: 24px 24px 28px;
}

.browse {
    display: flex;
    align-items: center;
    gap: 14px;
    width: 100%;
    padding: 14px 18px;
    border: 1px solid rgba(var(--v-theme-primary), .35);
    border-radius: 14px;
    background: rgba(var(--v-theme-primary), .07);
    color: rgb(var(--v-theme-primary));
    text-align: left;
    cursor: pointer;
    transition: background .18s, border-color .18s, transform .18s cubic-bezier(.2, .7, .3, 1);
}

.browse:hover {
    transform: translateY(-1px);
    border-color: rgba(var(--v-theme-primary), .6);
    background: rgba(var(--v-theme-primary), .12);
}

.browse:active {
    transform: none;
}

.browse-text {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
}

.browse-text b {
    font-size: 14.5px;
    font-weight: 650;
}

/* 说明文字用正文色而不是主色的半透明：主色压淡后在浅底上到不了 4.5:1 */
.browse-text em {
    font-size: 11.5px;
    font-style: normal;
    color: rgba(var(--v-theme-on-surface), .68);
}

/* 「或者」分隔线：两侧各画一条，中间留字 */
.or {
    display: flex;
    align-items: center;
    gap: 12px;
    margin: 20px 0 16px;
    font-size: 12px;
    color: rgba(var(--v-theme-on-surface), .55);
}

.or::before,
.or::after {
    content: '';
    flex: 1 1 auto;
    height: 1px;
    background: rgba(var(--v-border-color), var(--v-border-opacity));
}

/* ── Bangumi 搜索工具条 + 海报墙 / 列表双视图 ── */
.bgm-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 12px;
}

.bgm-search {
    flex: 1 1 260px;
    min-width: 0;
}

.bgm-view-switch {
    position: relative;
    flex: 0 0 auto;
    display: inline-grid;
    grid-template-columns: 1fr 1fr;
    align-items: stretch;
    height: 48px;
    padding: 3px;
    border-radius: var(--acg-r-md, 10px);
    border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
    background: rgba(var(--v-theme-on-surface), .04);
    isolation: isolate;
}

.bgm-view-thumb {
    position: absolute;
    top: 3px;
    bottom: 3px;
    left: 3px;
    z-index: 0;
    width: calc(50% - 3px);
    border-radius: calc(var(--acg-r-md, 10px) - 2px);
    background: linear-gradient(
        180deg,
        rgba(var(--v-theme-primary), .22) 0%,
        rgba(var(--v-theme-primary), .13) 100%
    );
    border: 1px solid rgba(var(--v-theme-primary), .42);
    box-shadow:
        inset 0 1px 0 rgba(255, 255, 255, .2),
        0 2px 8px rgba(var(--v-theme-primary), .18);
    pointer-events: none;
    transform: translate3d(0, 0, 0);
    transition: transform 260ms cubic-bezier(0.22, 1, 0.36, 1);
    will-change: transform;
}

.bgm-view-thumb.is-list {
    transform: translate3d(100%, 0, 0);
}

.bgm-view-btn {
    position: relative;
    z-index: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-width: 36px;
    min-height: 36px;
    padding: 0 14px;
    border: 0;
    border-radius: calc(var(--acg-r-md, 10px) - 2px);
    background: transparent;
    color: rgba(var(--v-theme-on-surface), .74);
    font-size: 13px;
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
    user-select: none;
    transition:
        color 200ms cubic-bezier(0.22, 1, 0.36, 1),
        transform 180ms cubic-bezier(0.34, 1.56, 0.64, 1);
}

.bgm-view-btn:hover:not(.is-active) {
    color: rgb(var(--v-theme-on-surface));
}

.bgm-view-btn:active {
    transform: scale(0.96);
}

.bgm-view-btn.is-active {
    color: rgb(var(--v-theme-primary));
}

.bgm-view-btn:focus-visible {
    outline: 2px solid rgb(var(--v-theme-primary));
    outline-offset: -2px;
}

.bgm-view-fade-enter-active,
.bgm-view-fade-leave-active {
    transition:
        opacity 160ms cubic-bezier(0.22, 1, 0.36, 1),
        transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
}

.bgm-view-fade-enter-from {
    opacity: 0;
    transform: translate3d(0, 6px, 0);
}

.bgm-view-fade-leave-to {
    opacity: 0;
    transform: translate3d(0, -4px, 0);
}

.bgm-poster-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(148px, 1fr));
    gap: 14px;
    margin-top: 16px;
}

.bgm-poster-card {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    width: 100%;
    padding: 0;
    border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
    border-radius: var(--acg-r-lg, 14px);
    background: rgba(var(--v-theme-on-surface), .025);
    color: inherit;
    text-align: left;
    overflow: hidden;
    cursor: pointer;
    content-visibility: auto;
    contain-intrinsic-size: auto 280px;
    transition:
        transform var(--m-dur, 200ms) var(--m-ease, ease),
        border-color var(--m-dur, 200ms) var(--m-ease, ease);
}

.bgm-poster-media {
    position: relative;
    width: 100%;
    aspect-ratio: 2 / 3;
    overflow: hidden;
    background: rgba(var(--v-theme-on-surface), .07);
}

.bgm-poster-img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    transition: transform var(--m-dur, 220ms) var(--m-ease, ease);
}

.bgm-poster-ph {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 100%;
    color: rgba(var(--v-theme-on-surface), .36);
}

.bgm-poster-score {
    position: absolute;
    top: 7px;
    right: 7px;
    z-index: 1;
    padding: 2px 7px;
    border-radius: var(--acg-r-sm, 6px);
    background: rgba(11, 16, 28, .82);
    color: #fbbf24;
    font-size: 11px;
    font-weight: 600;
    line-height: 1.4;
    pointer-events: none;
}

.bgm-poster-info {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 9px 10px 10px;
}

.bgm-poster-title {
    font-size: 13px;
    font-weight: 600;
    line-height: 1.35;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
}

.bgm-poster-orig {
    font-size: 11px;
    line-height: 1.3;
    color: rgba(var(--v-theme-on-surface), .56);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.bgm-poster-date {
    margin-top: 2px;
    font-size: 11px;
    color: rgba(var(--v-theme-on-surface), .62);
}

@media (hover: hover) {
    .bgm-poster-card:hover {
        transform: translateY(-3px);
        border-color: rgba(var(--v-theme-primary), .55);
    }

    .bgm-poster-card:hover .bgm-poster-img {
        transform: scale(1.04);
    }
}

.bgm-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-top: 16px;
}

.bgm-list-item {
    display: flex;
    align-items: center;
    gap: 14px;
    width: 100%;
    padding: 9px 12px;
    border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
    border-radius: var(--acg-r-lg, 14px);
    background: rgba(var(--v-theme-on-surface), .02);
    color: inherit;
    text-align: left;
    cursor: pointer;
    transition:
        border-color var(--m-dur, 180ms) var(--m-ease, ease),
        background-color var(--m-dur, 180ms) var(--m-ease, ease);
}

.bgm-list-item:hover {
    border-color: rgba(var(--v-theme-primary), .5);
    background: rgba(var(--v-theme-on-surface), .05);
}

.bgm-list-cover {
    flex: 0 0 auto;
    width: 48px;
    height: 66px;
    border-radius: var(--acg-r-md, 10px);
    overflow: hidden;
    background: rgba(var(--v-theme-on-surface), .07);
}

.bgm-list-cover-img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
}

.bgm-list-meta {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 3px;
}

.bgm-list-title {
    font-size: 13.5px;
    font-weight: 600;
    line-height: 1.35;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
}

.bgm-list-orig {
    font-size: 11.5px;
    color: rgba(var(--v-theme-on-surface), .56);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.bgm-list-sub {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 2px;
    font-size: 11.5px;
    color: rgba(var(--v-theme-on-surface), .62);
}

.bgm-list-score {
    color: rgb(var(--v-theme-warning));
    font-weight: 600;
}

.bgm-list-chev {
    flex: 0 0 auto;
    color: rgba(var(--v-theme-on-surface), .48);
}

@media (max-width: 599.98px) {
    .pane {
        padding: 16px 14px 20px;
    }

    .bgm-view-switch {
        height: 46px;
    }

    .bgm-poster-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 10px;
    }
}

@media (prefers-reduced-motion: reduce) {
    .bgm-view-thumb,
    .bgm-view-btn,
    .bgm-view-fade-enter-active,
    .bgm-view-fade-leave-active,
    .bgm-poster-card,
    .bgm-poster-img,
    .bgm-list-item {
        transition: none;
    }

    .bgm-poster-card:hover,
    .bgm-poster-card:hover .bgm-poster-img {
        transform: none;
    }
}
</style>
