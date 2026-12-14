<script setup lang="ts">
import {computed, ref, watch} from 'vue'
import {clearableText} from '@/composables/clearableText'
import {useDisplay} from 'vuetify'
import type {
  Ani, GroupRegexRegexItem, RssSourceCatalogSeason, RssSourceGroup,
} from '@shared/types'
import * as api from '@shared/api'
import {posterUrl, proxyImage} from '@shared/http'
import {formatSize, formatTime, fromNow} from '@shared/format'
import {useUiStore} from '@/stores/ui'
import {useAniStore} from '@/stores/ani'
import type {PickedGroup} from './batch'

/**
 * 番剧浏览器 —— 「按星期看这一季在播什么」。
 *
 * 上游 Mikan.vue / AniBT.vue / AnimeGarden.vue 是三份 400~500 行、彼此复制的文件。
 * 三个接口返回的其实是同一个形状（季度 + 按星期分的番剧 + 每部番的字幕组），
 * 只是字段名各叫各的，所以这里只写一份，靠下面这张适配表把三家归一。
 *
 * 在这之前，「添加订阅」里这三个来源要人手填 Bangumi 条目 ID —— 谁记得住条目 ID。
 */

const model = defineModel<boolean>({required: true})
const props = defineProps<{
  source: 'mikan' | 'anibt' | 'garden'
  /**
   * 带着一条订阅打开：直接定位到这部番，而不是从整季列表从头翻。
   * 「换个字幕组」是编辑订阅里的常规动作，让人重新搜一遍番名等于没做。
   */
  preset?: Ani
}>()
const emit = defineEmits<{
    pick: [{url: string; bgmUrl?: string; subgroup?: string; match: string[]}]
    /**
     * 篮子里的全部选择。
     *
     * 以前这里是**就地入库**：勾几个组、点批量添加、进度条跑完 location.reload()。
     * 中间什么都看不见 —— 哪条解析失败、规则挑对没有，要回列表里才发现。
     * 现在只把选择交出去，由调用方排进「确认订阅信息」那个弹窗逐条过。
     */
    pickMany: [PickedGroup[]]
}>()

const ui = useUiStore()
const aniStore = useAniStore()
const {mobile} = useDisplay()

/* ── 归一后的模型 ── */
interface Item {
  /** 取字幕组时要回传的键：mikan 是番剧页 url，另外两家是番剧 id */
  key: string
  title: string
  cover?: string
  score?: number
  exists?: boolean
  bgmUrl?: string
  /** 番剧详情外链，没有就不给跳 */
  link?: string
}

interface Week {label: string; items: Item[]}

interface Group {
  label: string
  rss: string
  bgmUrl?: string
  /** 同番剧合并分组键（后端统一给出，缺失时退回 item.key） */
  animeKey?: string
  /** 副标题：更新日 / 最近更新 */
  sub?: string
  tags?: string[]
  /** 匹配规则候选，选中一组会拼成 {{字幕组}}:正则 */
  regexList: GroupRegexRegexItem[][]
  /** 这个组最近发过的资源。订之前看一眼命名和体积，比订完再来预览省事 */
  items: Res[]
}

/** 三家的资源项字段名不同，取出来的就这几样 */
interface Res {
  title: string
  size: string
  time: string
  magnet?: string
  torrent?: string
}

const SOURCES = {
  mikan: {code: 'mikan', name: 'Mikan', searchable: true, seasons: true},
  anibt: {code: 'anibt', name: 'AniBT', searchable: true, seasons: true},
  garden: {code: 'ag', name: 'AnimeGarden', searchable: false, seasons: false},
} as const

const meta = computed(() => SOURCES[props.source])

/*
 * 封面走 api/proxyImage：番剧源给的是站外地址，直连会碰上防盗链和 CORS，
 * 后端那一跳还能顺带走代理。
 * 演示构建例外 —— 演示是靠替换 fetch 伪造后端的，而 <img src> 不走 fetch，
 * 拦不住，只能让地址直接用。
 *
 * 先过一道 posterUrl：Mikan 发的地址自带「裁成正方形」的缩放参数，
 * 不摘掉的话它先裁一刀、我们的封面框再裁一刀，剩不下半张海报。
 */
const coverOf = (url?: string) =>
  !url ? '' : __DEMO__ ? url : proxyImage(posterUrl(url))

/* ── 视图模式（海报墙 / 列表） ── */
type ViewMode = 'poster' | 'list'
const VIEW_MODE_KEY = 'ani-rss-source-view-mode'

function loadViewMode(): ViewMode {
  try {
    const saved = localStorage.getItem(VIEW_MODE_KEY)
    if (saved === 'poster' || saved === 'list') return saved
  } catch {
    // 隐私模式或禁用存储时静默回退默认视图
  }
  return mobile.value ? 'list' : 'poster'
}

const viewMode = ref<ViewMode>(loadViewMode())

function setViewMode(mode: ViewMode) {
  viewMode.value = mode
  try {
    localStorage.setItem(VIEW_MODE_KEY, mode)
  } catch {
    // 忽略存储写入异常
  }
}

/* ── 状态 ── */
const loading = ref(false)
const weeks = ref<Week[]>([])
const seasons = ref<RssSourceCatalogSeason[]>([])
const season = ref('')
/* clearable 清空时写回的是 null，而 @click:clear 紧接着就去 trim —— 见 clearableText */
const keyword = clearableText()
const weekTab = ref(0)
/** 加载失败的封面记录，避免出现浏览器破图图标 */
const brokenCovers = ref<Record<string, boolean>>({})

/**
 * weeks / groups / seasons 现在装的是哪一家的结果。
 *
 * 三家共用同一个组件实例（父组件是 `:source="browseSource"`，切来源只是改 prop），
 * 而 Item.key 三家语义不同：Mikan 是番剧页地址，AniBT / AnimeGarden 是番剧 id。
 * 不认这个的话，看完 Mikan 再点开 AniBT，屏幕上还是上一家的列表，
 * 点一部番就会拿 Mikan 的地址去 `api/aniBTGroup?bgmId=`，
 * 后端原样转给 anibt.net —— 那边回 400。季度标签和搜索词（Mikan 认 `id: 12345`
 * 这种写法）同样各认各的，一起作废。
 */
const loadedSource = ref('')

/** 展开中的番剧 → 它的字幕组，取过就缓存，来回点不重复请求 */
const openKey = ref('')
/** 海报墙模式下当前打开的字幕组详情子弹窗 */
const detailItem = ref<Item | null>(null)
const groups = ref<Record<string, Group[]>>({})
const groupLoadingKey = ref('')

/** 篮子，跨番剧累计。每一条带着它自己挑好的匹配规则 */
const basket = ref<{item: Item; group: Group; match: string[]}[]>([])

/** 每部番在篮子里已选了几个字幕组（O(1) 查询，给海报角标与列表状态用） */
const basketCountByKey = computed(() => {
  const counts = new Map<string, number>()
  for (const b of basket.value) {
    counts.set(b.item.key, (counts.get(b.item.key) ?? 0) + 1)
  }
  return counts
})
const basketCountOf = (it: Item) => basketCountByKey.value.get(it.key) ?? 0

/**
 * 把订阅换成一个「定位条件」。**三家收的根本不是同一样东西**，别拿一个值喂三家：
 *
 *   上游 Mikan.vue        `show(ani)`     ← 整个订阅对象，内部抠成搜索词
 *   上游 AniBT.vue        `show(bgmUrl)`  ← bgmUrl 字符串，搜索框全程留空
 *   上游 AnimeGarden.vue  `show(bgmUrl)`  ← 同上，它连搜索框都没有
 *
 * 所以：
 *  - Mikan 只有搜索框、没有 bgmUrl 入参，只能拼一个搜索词。它认 `id: 12345` 这种
 *    写法（bangumiId），抠得到就用 id，精确；抠不到退回番名，并且要先把标题里的
 *    `(2024)`、`[tmdbid=123]` 这些刮削后缀去掉 —— 带着后缀去搜是搜不到的。
 *  - AniBT / AnimeGarden 的列表接口直接收 bgmUrl，服务端自己筛，**不给搜索词**。
 *
 * 原来这里不分来源，一律返回那个搜索词，调用处又无脑 `keyword.value = text`：
 * 从编辑订阅点开 AniBT，搜索框里躺着 Mikan 的 `id: 12345`，一起发成
 * `api/aniBT {title: "id: 12345"}` —— AniBT 认的是 bgmId，按这个标题当然一部都搜不着；
 * AnimeGarden 更直接，那串字拿去本地过滤，整季列表当场被过滤成空。
 */
function locate(ani: Ani | undefined, source: 'mikan' | 'anibt' | 'garden'): {text: string; bgmUrl: string} {
  if (!ani) return {text: '', bgmUrl: ''}
  const bgmUrl = ani.bgmUrl ?? ''
  // 搜索词是 Mikan 专用的：另外两家靠 bgmUrl 定位，塞了词反而把结果筛没
  if (source !== 'mikan') return {text: '', bgmUrl}

  if (ani.url) {
    try {
      const id = new URL(ani.url).searchParams.get('bangumiId')
      if (id) return {text: `id: ${id}`, bgmUrl}
    } catch {
      // 地址不合法就当没有，退回按名字搜
    }
  }

  const title = (ani.mikanTitle || ani.title || '')
      .replace(/ ?\((19|20)\d{2}\)/g, '')
      .replace(/ ?\[tmdbid=\d+]/g, '')
      .trim()
  return {text: title.length > 2 ? title : '', bgmUrl}
}

/** 本次打开的定位条件，fetchList 要用 */
const pin = ref<{text: string; bgmUrl: string}>({text: '', bgmUrl: ''})

/* ── 已订阅 ── */

/**
 * RSS 地址归一。
 *
 * Mikan 的订阅地址带 `?bangumiId=…&subgroupid=…`，同一个组在「列表接口给的」和「订阅里存的」
 * 两条路上可能一个带尾斜杠、一个不带；host 大小写也各写各的。不归一的话标记会时有时无 ——
 * 那种「有时候显示」的 bug 最难让人相信，用户会以为功能坏了。
 *
 * 只小写 scheme + host：路径和 query 是有大小写意义的，不能一起往下压。
 */
function normRss(url?: string): string {
  const raw = (url || '').trim()
  if (!raw) return ''
  try {
    const u = new URL(raw)
    return `${u.protocol}//${u.host.toLowerCase()}${u.pathname.replace(/\/+$/, '')}${u.search}`
  } catch {
    // 不是合法地址就原样比，总比直接当成「没订过」强
    return raw.replace(/\/+$/, '')
  }
}

/**
 * 已经订过的字幕组 → 那条订阅的标题。
 *
 * **主 RSS 和备用 RSS 都算。** 同一部番挑好几个组时，第二个及以后的组是进
 * `standbyRssList` 的（见 AniBatchDialog 的合成逻辑），只比 `url` 的话这些组永远是
 * 「没订过」：界面上写着「添加」，后端入库时却判「订阅标题重复」，人还得回列表里
 * 一条条翻是哪一部。这一列存在的全部意义就是省掉那次翻找。
 */
const subscribedRss = computed(() => {
  const map = new Map<string, string>()
  for (const a of aniStore.all) {
    const name = a.title || a.mikanTitle || '已订阅'
    if (a.url) map.set(normRss(a.url), name)
    for (const s of a.standbyRssList ?? []) {
      if (s.url) map.set(normRss(s.url), name)
    }
  }
  return map
})

/** 这个组已订阅就返回订阅标题（给悬停提示用），没订返回空串 */
const subscribedBy = (g: Group) => subscribedRss.value.get(normRss(g.rss)) || ''

/* ── 统一数据源结果映射 ── */

function mapGroups(list: RssSourceGroup[]): Group[] {
  return list.map(g => {
    const raw = (g.items ?? []).slice(0, 8)
    const stamp = (v?: string | number) => (v == null || v === '' ? 0 : new Date(v).getTime() || 0)
    const last = stamp(g.lastUpdatedAt) || Math.max(0, ...raw.map(x => stamp(x.publishedAt)))
    return {
      label: g.name || '未知字幕组',
      rss: g.rss || '',
      bgmUrl: g.bgmUrl || (g.bgmId ? `https://bgm.tv/subject/${g.bgmId}` : undefined),
      animeKey: g.animeKey,
      sub: [g.updateDay, last ? `最近更新 ${fromNow(last)}` : '']
          .filter(Boolean).join(' · '),
      tags: g.groupRegex?.tags,
      regexList: g.groupRegex?.regexList ?? [],
      items: raw.map(x => {
        const ts = stamp(x.publishedAt)
        return {
          title: x.title || '',
          size: x.formatSize || (x.size ? formatSize(x.size) : ''),
          time: ts ? formatTime(ts) : '',
          magnet: x.magnet,
          torrent: x.torrent,
        }
      }),
    }
  }).filter(g => g.rss)
}

async function fetchList() {
  loading.value = true
  openKey.value = ''
  detailItem.value = null
  brokenCovers.value = {}
  try {
    const k = keyword.value.trim()
    const r = await api.rssSourceList({
      source: meta.value.code,
      text: meta.value.searchable && k ? k : undefined,
      season: meta.value.seasons && !k && season.value ? season.value : undefined,
      bgmUrl: props.source !== 'mikan' && pin.value.bgmUrl ? pin.value.bgmUrl : undefined,
    })
    // 搜索结果里不带季度列表，别让它把已有的选择器清空
    if (r.seasons?.length) {
      seasons.value = r.seasons
      if (!season.value) {
        season.value = r.currentSeason || r.seasons.find(s => s.selected)?.value || ''
      }
    }
    weeks.value = (r.weeks || []).map(w => ({
      label: w.weekLabel || '其它',
      items: (w.items || []).map(i => ({
        key: i.id || '',
        title: i.title || '',
        cover: i.cover,
        score: i.score,
        exists: i.exists,
        bgmUrl: i.bgmUrl || (i.bgmId ? `https://bgm.tv/subject/${i.bgmId}` : undefined),
        link: i.url,
      })),
    })).filter(w => w.items.length)
    if (weekTab.value >= weeks.value.length) weekTab.value = 0
    loadedSource.value = props.source
    if (!weeks.value.length) ui.warn('没有查到番剧')
    /*
     * 演示站：列表模式下默认替人展开第一个「订阅过」的番，方便直接看到组级「已订阅」角标；
     * 海报墙模式下不自动弹子弹窗，保留整墙浏览体验且避免叠加多余弹窗层。
     */
    if (__DEMO__ && viewMode.value === 'list' && weeks.value.length) {
      const withSub = weeks.value.flatMap(w => w.items).find(i => i.exists)
      const first = withSub || weeks.value[0].items[0]
      if (first) void toggleItem(first)
    }
  } finally {
    loading.value = false
  }
}

async function ensureGroups(it: Item) {
  if (groups.value[it.key]) return
  groupLoadingKey.value = it.key
  try {
    const raw = await api.rssSourceGroups(meta.value.code, it.key)
    groups.value[it.key] = mapGroups(raw)
    if (!groups.value[it.key].length) ui.warn('这部番还没有可用的字幕组 RSS')
  } finally {
    if (groupLoadingKey.value === it.key) groupLoadingKey.value = ''
  }
}

async function toggleItem(it: Item) {
  if (openKey.value === it.key) {
    openKey.value = ''
    return
  }
  openKey.value = it.key
  await ensureGroups(it)
}

async function openDetail(it: Item) {
  detailItem.value = it
  openRss.value = ''
  await ensureGroups(it)
}

function closeDetail() {
  detailItem.value = null
  openRss.value = ''
}

/** 展开中的字幕组（看它最近发了什么），一次只开一个 */
const openRss = ref('')

async function copyMagnet(magnet?: string) {
  if (!magnet) return
  try {
    await navigator.clipboard.writeText(magnet)
    ui.success('磁力链接已复制')
  } catch {
    // http 页面下 clipboard API 不可用（安全上下文限制），退回到老办法
    const el = document.createElement('textarea')
    el.value = magnet
    el.style.position = 'fixed'
    el.style.opacity = '0'
    document.body.appendChild(el)
    el.select()
    document.execCommand('copy')
    document.body.removeChild(el)
    ui.success('磁力链接已复制')
  }
}

/* ── 匹配规则选择 ── */
/**
 * 正在选匹配规则的那一组。
 *
 * `batch` 区分两种来意：勾复选框（batch=true，选完进篮子继续挑别的）和
 * 点「添加」（batch=false，选完就直接把这一条交出去）。
 * 上游 3.2.48 给批量那条路补上的正是这一步 —— 以前勾了复选框就直接进篮子，
 * 挑的规则**没有任何地方能选**，于是批量加进去的订阅一律「全部版本」，
 * 一集下好几遍；而单条添加是有这一步的，两条路的手感不一样。
 */
const matchFor = ref<{item: Item; group: Group; batch: boolean} | null>(null)
const matchPick = ref('[]')

/** 候选末尾补一个空数组当「全部」，和上游一致 */
const matchOptions = computed(() => [...(matchFor.value?.group.regexList ?? []), []])

/** 拼成上游的格式：每条是 `{{字幕组}}:正则`，前缀让后端知道这条规则属于谁 */
const parsedMatch = () => (JSON.parse(matchPick.value) as string[])
    .map(r => `{{${matchFor.value?.group.label}}}:${r}`)

function openMatch(item: Item, group: Group) {
  matchFor.value = {item, group, batch: false}
  matchPick.value = '[]'
}

function confirmMatch() {
  const cur = matchFor.value
  if (!cur) return
  const match = parsedMatch()
  matchFor.value = null

  if (cur.batch) {
    basket.value.push({item: cur.item, group: cur.group, match})
    return
  }

  emit('pick', {
    url: cur.group.rss,
    bgmUrl: cur.group.bgmUrl || cur.item.bgmUrl,
    subgroup: cur.group.label,
    match,
  })
  detailItem.value = null
  model.value = false
}

/* ── 批量：篮子 ── */
const inBasket = (g: Group) => basket.value.some(b => b.group.rss === g.rss)

/**
 * 勾 / 取消勾一个字幕组。
 *
 * 勾上时先开「选择要下载的版本」，规则确认了才进篮子 ——
 * 直接塞进篮子的话，批量那条路永远拿不到规则（见 matchFor 那段注释）。
 */
function toggleBasket(item: Item, group: Group) {
  const i = basket.value.findIndex(b => b.group.rss === group.rss)
  if (i >= 0) {
    basket.value.splice(i, 1)
    return
  }
  matchFor.value = {item, group, batch: true}
  matchPick.value = '[]'
}

/** 把篮子整个交出去。真正入库在「确认订阅信息」那个弹窗里逐条过 */
function handOffBasket() {
  const picked: PickedGroup[] = basket.value.map(b => ({
    animeKey: b.group.animeKey || b.item.key,
    animeTitle: b.item.title,
    url: b.group.rss,
    bgmUrl: b.group.bgmUrl || b.item.bgmUrl,
    subgroup: b.group.label,
    match: b.match,
  }))
  basket.value = []
  detailItem.value = null
  emit('pickMany', picked)
  model.value = false
}

/*
 * 打开时拉一次。
 * 带了 preset（从编辑订阅点进来的）就每次都重拉 —— 定位条件变了，缓存的整季列表没用；
 * 没带 preset 就沿用上次的结果，来回开关不白等。
 */
/** 换来源：上一家的东西一件都不留（为什么见 loadedSource 的注释） */
function dropList() {
  weeks.value = []
  groups.value = {}
  seasons.value = []
  season.value = ''
  keyword.value = ''
  openKey.value = ''
  detailItem.value = null
  openRss.value = ''
  brokenCovers.value = {}
  weekTab.value = 0
  loadedSource.value = ''
}

watch(model, v => {
  if (!v) {
    detailItem.value = null
    matchFor.value = null
    return
  }
  basket.value = []
  /*
   * 订阅列表要在这儿补拉一次。
   * 「组名右边那颗已订阅」读的是 ani store —— 从总览页/列表页点进来时它早就加载好了，
   * 但直接刷在「添加订阅」上（或者刚登录）时 store 还是空的，标记会一片空白，
   * 看上去就像谁都没订过。失败不拦路：这只影响一个角标，别把整个列表卡住。
   */
  if (!aniStore.raw.weekList && !aniStore.loading) {
    void aniStore.reload().catch(() => undefined)
  }
  if (loadedSource.value && loadedSource.value !== props.source) dropList()
  const next = locate(props.preset, props.source)
  const changed = next.text !== pin.value.text || next.bgmUrl !== pin.value.bgmUrl
  pin.value = next
  if (props.preset) {
    keyword.value = next.text
    // 换了一部番，季度也要重挑，否则会拿上一部番的季度去筛
    if (changed) season.value = ''
    void fetchList()
    return
  }
  if (!weeks.value.length) void fetchList()
}, {immediate: true})
watch(season, (v, old) => {
  // 列表刚作废（换来源）时不管：紧接着的 fetchList 会带上新的季度
  if (!loadedSource.value) return
  if (old === '' || v === old) return
  /*
   * 「挑季度」和「定位到某一部 / 搜某个词」是两种互斥的看法，换季度就是要看整季。
   * 不清掉的话：AniBT 那边 bgmUrl 硬筛，换到哪一季都只有点进来的那一部；
   * Mikan 那边 `api.mikan(text, season)` 只要 text 非空就走搜索、季度直接被忽略 ——
   * 两种都表现成「季度选择器点了没反应」。上游换季度走的也是「不带定位条件重拉」。
   */
  pin.value = {text: '', bgmUrl: ''}
  keyword.value = ''
  void fetchList()
})

/** AnimeGarden 没有服务端搜索，本地过滤 */
const shownItems = computed(() => {
  const w = weeks.value[weekTab.value]
  if (!w) return []
  const k = keyword.value.trim().toLowerCase()
  if (!k || meta.value.searchable) return w.items
  return w.items.filter(i => i.title.toLowerCase().includes(k))
})

function search() {
  /*
   * 手动搜索 = 松开「定位到这一部」的销子。
   * AniBT 的列表接口里 bgmUrl 是硬筛：留着它，返回的永远只有点进来的那一部，
   * 搜什么都是它 —— 看着像搜索坏了。上游是同一个做法：`show(bgmUrl)` 时把 bgmUrl
   * 传给列表接口，之后回车/点搜索走的 `i()` 不带参数，bgmUrl 自然就空了。
   *
   * AnimeGarden 没有服务端搜索，平时不用重拉；但它同样会被 bgmUrl 钉住，
   * 钉着的时候列表里只有一部，本地过滤过滤个寂寞 —— 松销子这一次得回服务端要整季。
   */
  const wasPinned = !!pin.value.bgmUrl
  pin.value = {text: '', bgmUrl: ''}
  if (meta.value.searchable || wasPinned) void fetchList()
}
</script>

<template>
  <v-dialog
      v-model="model"
      :fullscreen="mobile"
      :max-width="mobile ? undefined : 1440"
      :width="mobile ? undefined : '94vw'"
      scrollable>
    <v-card class="browser">
      <v-card-title class="d-flex align-center ga-3 py-4">
        <v-icon icon="mdi-calendar-week" size="22"/>
        <span>{{ meta.name }} 番剧列表</span>
        <v-spacer/>
        <v-btn aria-label="关闭" icon="mdi-close" size="small" variant="text" @click="model = false"/>
      </v-card-title>

      <!-- 工具条：搜索 + 季度 + 搜索按钮 + 视图切换 -->
      <div class="toolbar">
        <v-text-field
            v-model="keyword" :placeholder="meta.searchable ? '搜索番剧名' : '在本季结果里过滤'"
            class="tool-search" clearable density="comfortable" flat hide-details
            prepend-inner-icon="mdi-magnify" variant="solo-filled"
            @click:clear="search" @keyup.enter="search"/>
        <v-select
            v-if="meta.seasons && seasons.length" v-model="season" :items="seasons"
            item-title="label" item-value="value"
            class="tool-season" density="comfortable" flat hide-details label="季度" variant="solo-filled"/>
        <v-btn v-if="meta.searchable" :loading="loading" class="tool-btn" color="primary"
               prepend-icon="mdi-magnify" variant="tonal" @click="search">
          搜索
        </v-btn>
        <div aria-label="视图模式" class="view-switch" role="group">
          <span
              :class="{'is-list': viewMode === 'list'}"
              aria-hidden="true"
              class="view-switch-thumb"
          />
          <button
              :aria-pressed="viewMode === 'poster'"
              :class="{'is-active': viewMode === 'poster'}"
              aria-label="海报墙模式"
              class="view-switch-btn"
              type="button"
              @click="setViewMode('poster')"
          >
            <v-icon icon="mdi-view-grid-outline" size="18"/>
            <span>海报墙</span>
          </button>
          <button
              :aria-pressed="viewMode === 'list'"
              :class="{'is-active': viewMode === 'list'}"
              aria-label="列表模式"
              class="view-switch-btn"
              type="button"
              @click="setViewMode('list')"
          >
            <v-icon icon="mdi-view-list-outline" size="18"/>
            <span>列表</span>
          </button>
        </div>
      </div>

      <!-- 星期条：这就是「一键按星期看」。今天排在最前，后端已经排好序 -->
      <v-tabs v-if="weeks.length" v-model="weekTab" class="weekbar" density="comfortable" show-arrows>
        <v-tab v-for="(w, i) in weeks" :key="w.label" :value="i">
          {{ w.label }}
          <v-chip class="ml-2" size="x-small" variant="tonal">{{ w.items.length }}</v-chip>
        </v-tab>
      </v-tabs>
      <v-divider/>

      <v-card-text class="body">
        <!-- 骨架屏：按当前视图形态占位，切视图或加载时不跳动 -->
        <div v-if="loading && viewMode === 'poster'" class="poster-grid">
          <div v-for="i in 12" :key="i" class="poster-skeleton">
            <div class="sk poster-skeleton-img"/>
            <div class="poster-skeleton-info">
              <div class="sk poster-skeleton-line"/>
              <div class="sk poster-skeleton-line poster-skeleton-line--short"/>
            </div>
          </div>
        </div>

        <div v-else-if="loading" class="grid">
          <v-skeleton-loader v-for="i in 8" :key="i" class="rounded-lg" type="list-item-avatar-two-line"/>
        </div>

        <v-empty-state v-else-if="!weeks.length" icon="mdi-calendar-remove"
                       text="换个关键词或季度再试" title="这里还没有番剧"/>

        <Transition v-else mode="out-in" name="view-fade">
          <!-- ── 海报墙模式（PC 大海报墙，点开走宽敞的字幕组详情子弹窗） ── -->
          <div v-if="viewMode === 'poster'" key="poster" class="poster-grid">
          <div
              v-for="it in shownItems"
              :key="it.key"
              :class="['poster-card', 'tile', {open: detailItem?.key === it.key, 'has-basket': basketCountOf(it) > 0}]">
            <button class="poster-btn tile-head" type="button" @click="openDetail(it)">
              <div class="poster-media">
                <img
                    v-if="it.cover && !brokenCovers[it.key]"
                    :alt="it.title"
                    :src="coverOf(it.cover)"
                    class="poster-img"
                    decoding="async"
                    loading="lazy"
                    @error="brokenCovers[it.key] = true"/>
                <div v-else class="poster-ph">
                  <v-icon icon="mdi-television-classic" size="36"/>
                </div>

                <!-- 左上角标：已订阅 / 篮子已选数量 -->
                <div v-if="it.exists || basketCountOf(it) > 0" class="poster-badges-left">
                  <span v-if="it.exists" class="poster-pill poster-pill--sub">已订阅</span>
                  <span v-if="basketCountOf(it) > 0" class="poster-pill poster-pill--picked">
                    已选 {{ basketCountOf(it) }}
                  </span>
                </div>

                <!-- 右上角标：金星评分 -->
                <span v-if="it.score" class="poster-pill poster-pill--score">
                  ★ {{ it.score.toFixed(1) }}
                </span>
              </div>

              <div class="poster-info">
                <div :title="it.title" class="poster-title">{{ it.title }}</div>
                <div class="poster-cue-row">
                  <span v-if="basketCountOf(it) > 0" class="poster-cue poster-cue--picked">
                    已选 {{ basketCountOf(it) }} 个字幕组
                  </span>
                  <span v-else class="poster-cue">选择字幕组 →</span>
                </div>
              </div>
            </button>
          </div>
        </div>

          <!-- ── 列表模式（单列快速内联展开） ── -->
          <div v-else key="list" class="grid">
          <div v-for="it in shownItems" :key="it.key" :class="{open: openKey === it.key}" class="tile">
            <button class="tile-head" type="button" @click="toggleItem(it)">
              <div class="cover">
                <img
                    v-if="it.cover && !brokenCovers[it.key]"
                    :alt="it.title"
                    :src="coverOf(it.cover)"
                    class="cover-img"
                    decoding="async"
                    loading="lazy"
                    @error="brokenCovers[it.key] = true"/>
                <div v-else class="cover-ph">
                  <v-icon icon="mdi-television-classic" size="24"/>
                </div>
                <span v-if="it.exists" class="flag">已订阅</span>
              </div>
              <div class="tile-meta">
                <div class="tile-title">{{ it.title }}</div>
                <!-- 展不展开右边那颗箭头已经说清楚了，不用再写一遍「看字幕组」 -->
                <div v-if="it.score || basketCountOf(it) > 0" class="tile-sub">
                  <span v-if="it.score" class="score">★ {{ it.score.toFixed(1) }}</span>
                  <span v-if="basketCountOf(it) > 0" class="tile-picked-badge">已选 {{ basketCountOf(it) }}</span>
                </div>
              </div>
              <v-icon :class="{flip: openKey === it.key}" class="chev" icon="mdi-chevron-down" size="20"/>
            </button>

            <v-expand-transition>
              <div v-if="openKey === it.key" class="groups">
                <div v-if="groupLoadingKey === it.key" class="groups-load">
                  <v-progress-circular indeterminate size="22" width="2"/>
                </div>
                <template v-else>
                  <div v-for="g in groups[it.key] || []" :key="g.rss">
                    <div class="group">
                      <v-checkbox-btn :model-value="inBasket(g)" density="compact"
                                      @update:model-value="toggleBasket(it, g)"/>
                      <div class="group-meta">
                        <!-- 已订阅就挂在组名右边：挑组的时候要的就是「这一部、这个组，我订过没有」 -->
                        <div class="group-title">
                          <span class="group-name">{{ g.label }}</span>
                          <v-chip
                              v-if="subscribedBy(g)" class="group-flag" color="success" size="x-small"
                              :title="`已订阅：${subscribedBy(g)}`" variant="tonal">
                            已订阅
                          </v-chip>
                        </div>
                        <div v-if="g.sub" class="group-sub">{{ g.sub }}</div>
                        <div v-if="g.tags?.length" class="group-tags">
                          <v-chip v-for="t in g.tags" :key="t" size="x-small" variant="tonal">{{ t }}</v-chip>
                        </div>
                      </div>
                      <v-btn color="primary" prepend-icon="mdi-plus" size="small" variant="tonal"
                             :title="subscribedBy(g) ? `这个组已经在订阅「${subscribedBy(g)}」里，再添加会撞名` : '添加这条订阅'"
                             @click="openMatch(it, g)">
                        添加
                      </v-btn>
                      <!-- 展开看这个组最近发了什么：命名、体积、发布时间，
                           订之前扫一眼就知道这个组合不合适 -->
                      <v-btn v-if="g.items.length" :icon="openRss === g.rss ? 'mdi-chevron-up' : 'mdi-chevron-down'"
                             :title="openRss === g.rss ? '收起最近资源' : '看最近资源'" size="small" variant="text"
                             @click="openRss = openRss === g.rss ? '' : g.rss"/>
                    </div>

                    <v-expand-transition>
                      <div v-if="openRss === g.rss" class="res">
                        <div v-for="(r, ri) in g.items" :key="ri" class="res-row">
                          <div class="res-meta">
                            <div class="res-title">{{ r.title }}</div>
                            <div class="res-sub">{{ [r.size, r.time].filter(Boolean).join(' · ') }}</div>
                          </div>
                          <v-btn v-if="r.magnet" icon="mdi-magnet" size="x-small" title="复制磁力链接"
                                 variant="text" @click="copyMagnet(r.magnet)"/>
                          <v-btn v-if="r.torrent" :href="r.torrent" icon="mdi-download-outline" rel="noopener"
                                 size="x-small" target="_blank" title="下载种子" variant="text"/>
                        </div>
                      </div>
                    </v-expand-transition>
                  </div>
                  <a v-if="it.link" :href="it.link" class="group-link touch-link" rel="noopener" target="_blank">
                    在 {{ meta.name }} 打开
                    <v-icon icon="mdi-open-in-new" size="13"/>
                  </a>
                </template>
              </div>
            </v-expand-transition>
          </div>
        </div>
        </Transition>
      </v-card-text>

      <!-- 选了才出现：没选东西时摆一条灰工具条只会让人以为坏了 -->
      <v-slide-y-reverse-transition>
        <div v-if="basket.length" class="basket">
          <span class="text-body-2">已选 {{ basket.length }} 个字幕组</span>
          <v-spacer/>
          <v-btn size="small" variant="text" @click="basket = []">清空</v-btn>
          <v-btn color="primary" prepend-icon="mdi-playlist-plus" size="small" variant="flat"
                 @click="handOffBasket">
            下一步（{{ basket.length }}）
          </v-btn>
        </div>
      </v-slide-y-reverse-transition>
    </v-card>
  </v-dialog>

  <!-- 海报墙模式：独立的宽敞字幕组选择子弹窗（不往 180px 窄列里硬塞种子名） -->
  <v-dialog
      :fullscreen="mobile"
      :max-width="mobile ? undefined : 820"
      :model-value="!!detailItem"
      scroll-strategy="none"
      scrollable
      @update:model-value="v => { if (!v) closeDetail() }">
    <v-card v-if="detailItem" class="detail-card">
      <div class="detail-head">
        <div class="detail-cover">
          <img
              v-if="detailItem.cover && !brokenCovers[detailItem.key]"
              :alt="detailItem.title"
              :src="coverOf(detailItem.cover)"
              class="detail-cover-img"
              decoding="async"
              @error="brokenCovers[detailItem.key] = true"/>
          <div v-else class="cover-ph">
            <v-icon icon="mdi-television-classic" size="26"/>
          </div>
        </div>

        <div class="detail-meta">
          <div class="detail-title">{{ detailItem.title }}</div>
          <div class="detail-badges">
            <span v-if="detailItem.score" class="detail-score">★ {{ detailItem.score.toFixed(1) }}</span>
            <v-chip v-if="detailItem.exists" color="success" size="x-small" variant="tonal">已订阅</v-chip>
            <v-chip v-if="basketCountOf(detailItem) > 0" color="primary" size="x-small" variant="flat">
              已选 {{ basketCountOf(detailItem) }}
            </v-chip>
            <a v-if="detailItem.link" :href="detailItem.link" class="detail-link touch-link"
               rel="noopener" target="_blank">
              在 {{ meta.name }} 打开
              <v-icon icon="mdi-open-in-new" size="13"/>
            </a>
          </div>
        </div>

        <v-btn aria-label="关闭" class="detail-close" icon="mdi-close" size="small" variant="text"
               @click="closeDetail"/>
      </div>

      <v-divider/>

      <v-card-text class="detail-body">
        <div v-if="groupLoadingKey === detailItem.key" class="groups-load">
          <v-progress-circular indeterminate size="26" width="2"/>
        </div>
        <div v-else-if="!(groups[detailItem.key]?.length)" class="detail-empty">
          这部番还没有可用的字幕组 RSS
        </div>
        <div v-else class="detail-groups">
          <div v-for="g in groups[detailItem.key] || []" :key="g.rss">
            <div class="group">
              <v-checkbox-btn :model-value="inBasket(g)" density="compact"
                              @update:model-value="toggleBasket(detailItem, g)"/>
              <div class="group-meta">
                <div class="group-title">
                  <span class="group-name">{{ g.label }}</span>
                  <v-chip
                      v-if="subscribedBy(g)" class="group-flag" color="success" size="x-small"
                      :title="`已订阅：${subscribedBy(g)}`" variant="tonal">
                    已订阅
                  </v-chip>
                </div>
                <div v-if="g.sub" class="group-sub">{{ g.sub }}</div>
                <div v-if="g.tags?.length" class="group-tags">
                  <v-chip v-for="t in g.tags" :key="t" size="x-small" variant="tonal">{{ t }}</v-chip>
                </div>
              </div>
              <v-btn color="primary" prepend-icon="mdi-plus" size="small" variant="tonal"
                     :title="subscribedBy(g) ? `这个组已经在订阅「${subscribedBy(g)}」里，再添加会撞名` : '添加这条订阅'"
                     @click="openMatch(detailItem, g)">
                添加
              </v-btn>
              <v-btn v-if="g.items.length" :icon="openRss === g.rss ? 'mdi-chevron-up' : 'mdi-chevron-down'"
                     :title="openRss === g.rss ? '收起最近资源' : '看最近资源'" size="small" variant="text"
                     @click="openRss = openRss === g.rss ? '' : g.rss"/>
            </div>

            <v-expand-transition>
              <div v-if="openRss === g.rss" class="res">
                <div v-for="(r, ri) in g.items" :key="ri" class="res-row">
                  <div class="res-meta">
                    <div class="res-title">{{ r.title }}</div>
                    <div class="res-sub">{{ [r.size, r.time].filter(Boolean).join(' · ') }}</div>
                  </div>
                  <v-btn v-if="r.magnet" icon="mdi-magnet" size="x-small" title="复制磁力链接"
                         variant="text" @click="copyMagnet(r.magnet)"/>
                  <v-btn v-if="r.torrent" :href="r.torrent" icon="mdi-download-outline" rel="noopener"
                         size="x-small" target="_blank" title="下载种子" variant="text"/>
                </div>
              </div>
            </v-expand-transition>
          </div>
        </div>
      </v-card-text>

      <v-slide-y-reverse-transition>
        <div v-if="basket.length" class="basket">
          <span class="text-body-2">已选 {{ basket.length }} 个字幕组</span>
          <v-spacer/>
          <v-btn size="small" variant="text" @click="closeDetail">继续浏览</v-btn>
          <v-btn color="primary" prepend-icon="mdi-playlist-plus" size="small" variant="flat"
                 @click="handOffBasket">
            下一步（{{ basket.length }}）
          </v-btn>
        </div>
      </v-slide-y-reverse-transition>
    </v-card>
  </v-dialog>

  <!-- 匹配规则：一个字幕组常常同时发简繁 / 多分辨率，不挑就会一集下好几遍 -->
  <v-dialog :model-value="!!matchFor" max-width="520" scroll-strategy="none" @update:model-value="matchFor = null">
    <v-card v-if="matchFor">
      <v-card-title class="pt-4">选择要下载的版本</v-card-title>
      <v-card-subtitle class="pb-4">{{ matchFor.group.label }} · {{ matchFor.item.title }}</v-card-subtitle>
      <v-divider/>
      <v-card-text class="py-3">
        <v-radio-group v-model="matchPick" hide-details>
          <v-radio v-for="(opt, i) in matchOptions" :key="i" :value="JSON.stringify(opt.map(o => o.regex))">
            <template #label>
              <div class="d-flex flex-wrap ga-2 py-1">
                <v-chip v-for="o in opt" :key="o.regex" size="small" variant="tonal">{{ o.label }}</v-chip>
                <v-chip v-if="!opt.length" color="success" size="small" variant="tonal">全部</v-chip>
              </div>
            </template>
          </v-radio>
        </v-radio-group>
      </v-card-text>
      <v-divider/>
      <v-card-actions class="pa-3">
        <v-spacer/>
        <v-btn variant="text" @click="matchFor = null">取消</v-btn>
        <v-btn color="primary" variant="flat" @click="confirmMatch">确定</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.browser {
    display: flex;
    flex-direction: column;
}

/* 工具条：搜索 + 季度 + 按钮 + 视图切换；窄屏自动换行避免横向溢出 */
.toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
    padding: 0 20px 16px;
}

.tool-search {
    flex: 1 1 240px;
    min-width: 0;
}

.tool-season {
    flex: 0 1 170px;
    min-width: 140px;
}

/* 和 comfortable 的输入框同高，并排放着才像一排 */
.tool-btn {
    height: 48px;
    border-radius: var(--acg-r-md, 10px);
}

.view-switch {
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

.view-switch-thumb {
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

.view-switch-thumb.is-list {
    transform: translate3d(100%, 0, 0);
}

.view-switch-btn {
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

.view-switch-btn:hover:not(.is-active) {
    color: rgb(var(--v-theme-on-surface));
}

.view-switch-btn:active {
    transform: scale(0.96);
}

.view-switch-btn.is-active {
    color: rgb(var(--v-theme-primary));
}

.view-switch-btn:focus-visible {
    outline: 2px solid rgb(var(--v-theme-primary));
    outline-offset: -2px;
}

.view-fade-enter-active,
.view-fade-leave-active {
    transition:
        opacity 160ms cubic-bezier(0.22, 1, 0.36, 1),
        transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
}

.view-fade-enter-from {
    opacity: 0;
    transform: translate3d(0, 6px, 0);
}

.view-fade-leave-to {
    opacity: 0;
    transform: translate3d(0, -4px, 0);
}

.weekbar {
    padding: 0 12px;
}

.body {
    padding: 20px;
}

/* ══════════ 海报墙模式（PC 宽屏大海报，60fps 合成器动效） ══════════ */
.poster-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(176px, 1fr));
    gap: 16px;
    align-items: start;
}

.poster-card {
    border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
    border-radius: var(--acg-r-lg, 14px);
    background: rgba(var(--v-theme-on-surface), .025);
    overflow: hidden;
    content-visibility: auto;
    contain-intrinsic-size: auto 310px;
    transition:
        transform var(--m-dur, 200ms) var(--m-ease, ease),
        border-color var(--m-dur, 200ms) var(--m-ease, ease);
}

.poster-card.has-basket,
.poster-card.open {
    border-color: rgba(var(--v-theme-primary), .65);
}

.poster-btn {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 0;
    width: 100%;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    text-align: left;
    cursor: pointer;
}

.poster-media {
    position: relative;
    width: 100%;
    aspect-ratio: 2 / 3;
    overflow: hidden;
    background: rgba(var(--v-theme-on-surface), .07);
}

.poster-img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    transition: transform var(--m-dur, 220ms) var(--m-ease, ease);
}

.poster-ph {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 100%;
    color: rgba(var(--v-theme-on-surface), .35);
}

/* 角标：纯半透明深底/实色胶囊，严禁 backdrop-filter，保证 60+ 番剧滚动 60fps */
.poster-badges-left {
    position: absolute;
    top: 8px;
    left: 8px;
    z-index: 1;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 5px;
    pointer-events: none;
}

.poster-pill {
    display: inline-flex;
    align-items: center;
    padding: 2px 7px;
    border-radius: var(--acg-r-sm, 6px);
    font-size: 11px;
    font-weight: 600;
    line-height: 1.45;
    letter-spacing: .01em;
    pointer-events: none;
}

.poster-pill--sub {
    background: rgba(16, 138, 68, .92);
    color: #fff;
}

.poster-pill--picked {
    background: rgb(var(--v-theme-primary));
    color: rgb(var(--v-theme-on-primary));
}

.poster-pill--score {
    position: absolute;
    top: 8px;
    right: 8px;
    z-index: 1;
    background: rgba(11, 16, 28, .82);
    color: #fbbf24;
}

.poster-info {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 10px 11px 11px;
}

.poster-title {
    font-size: 13.5px;
    font-weight: 600;
    line-height: 1.35;
    min-height: calc(13.5px * 1.35 * 2);
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
}

.poster-cue-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 11.5px;
}

.poster-cue {
    color: rgba(var(--v-theme-on-surface), .58);
    transition: color var(--m-dur, 180ms) var(--m-ease, ease);
}

.poster-cue--picked {
    color: rgb(var(--v-theme-primary));
    font-weight: 600;
}

@media (hover: hover) {
    .poster-card:hover {
        transform: translateY(-3px);
        border-color: rgba(var(--v-theme-primary), .55);
    }

    .poster-card:hover .poster-img {
        transform: scale(1.04);
    }

    .poster-card:hover .poster-cue {
        color: rgb(var(--v-theme-primary));
    }
}

.poster-skeleton {
    border-radius: var(--acg-r-lg, 14px);
    overflow: hidden;
    border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
    background: rgba(var(--v-theme-on-surface), .02);
}

.poster-skeleton-img {
    width: 100%;
    aspect-ratio: 2 / 3;
    border-radius: 0;
}

.poster-skeleton-info {
    display: flex;
    flex-direction: column;
    gap: 7px;
    padding: 10px 11px 12px;
}

.poster-skeleton-line {
    height: 13px;
    border-radius: var(--acg-r-sm, 6px);
}

.poster-skeleton-line--short {
    width: 62%;
}

/* ══════════ 字幕组详情子弹窗（海报墙点击打开） ══════════ */
.detail-card {
    display: flex;
    flex-direction: column;
}

.detail-head {
    display: flex;
    align-items: flex-start;
    gap: 16px;
    padding: 18px 20px;
}

.detail-cover {
    flex: 0 0 auto;
    width: 72px;
    height: 100px;
    border-radius: var(--acg-r-md, 10px);
    overflow: hidden;
    background: rgba(var(--v-theme-on-surface), .07);
}

.detail-cover-img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
}

.detail-meta {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
}

.detail-title {
    font-size: 16.5px;
    font-weight: 700;
    line-height: 1.35;
    overflow-wrap: anywhere;
}

.detail-badges {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
}

.detail-score {
    display: inline-flex;
    align-items: center;
    padding: 2px 8px;
    border-radius: var(--acg-r-sm, 6px);
    background: rgba(var(--v-theme-warning), .14);
    color: rgb(var(--v-theme-warning));
    font-size: 12px;
    font-weight: 700;
}

.detail-link {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 12.5px;
    color: rgb(var(--v-theme-primary));
    text-decoration: none;
}

.detail-link:hover {
    text-decoration: underline;
}

.detail-close {
    flex: 0 0 auto;
}

.detail-body {
    padding: 14px 20px 20px;
    min-height: 180px;
}

.detail-groups > div + div {
    margin-top: 6px;
}

.detail-empty {
    padding: 36px 0;
    text-align: center;
    font-size: 13.5px;
    color: rgba(var(--v-theme-on-surface), .58);
}

/* ══════════ 列表模式（单列快速内联展开） ══════════ */
/*
 * 一行一部番，不排多列：展开后「最近资源」的种子名横向空间充足，折行可看全。
 */
.grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 10px;
    align-items: start;
}

.grid > .tile {
    border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
    border-radius: var(--acg-r-lg, 14px);
    background: rgba(var(--v-theme-on-surface), .02);
    overflow: hidden;
    transition: border-color var(--m-dur, 200ms) var(--m-ease, ease), background-color var(--m-dur, 200ms) var(--m-ease, ease);
}

.grid > .tile:hover {
    border-color: rgba(var(--v-theme-primary), .5);
    background: rgba(var(--v-theme-on-surface), .05);
}

/* 展开的那张：边框再深一点，表示「当前在看这个」 */
.grid > .tile.open {
    border-color: rgba(var(--v-theme-primary), .6);
}

.grid > .tile > .tile-head {
    display: flex;
    align-items: center;
    gap: 14px;
    width: 100%;
    padding: 10px 12px;
    text-align: left;
    background: none;
    border: 0;
    color: inherit;
    cursor: pointer;
}

.cover {
    position: relative;
    flex: 0 0 auto;
    width: 64px;
    height: 90px;
    border-radius: var(--acg-r-md, 10px);
    overflow: hidden;
    background: rgba(var(--v-theme-on-surface), .06);
}

.cover-img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
}

.cover-ph {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 100%;
    color: rgba(var(--v-theme-on-surface), .38);
}

.flag {
    position: absolute;
    inset: auto 0 0 0;
    border-radius: 0 0 var(--acg-r-md, 10px) var(--acg-r-md, 10px);
    padding: 2px 0;
    font-size: 10.5px;
    font-weight: 600;
    text-align: center;
    color: #fff;
    background: rgba(16, 138, 68, .9);
}

.tile-meta {
    flex: 1 1 auto;
    min-width: 0;
}

.tile-title {
    font-size: 14px;
    font-weight: 600;
    line-height: 1.38;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
}

.tile-sub {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-top: 6px;
    font-size: 12px;
    color: rgba(var(--v-theme-on-surface), .62);
}

.tile-picked-badge {
    display: inline-flex;
    align-items: center;
    padding: 1px 7px;
    border-radius: var(--acg-r-sm, 6px);
    background: rgba(var(--v-theme-primary), .14);
    color: rgb(var(--v-theme-primary));
    font-size: 11px;
    font-weight: 600;
}

.score {
    color: rgb(var(--v-theme-warning));
    font-weight: 600;
}

.chev {
    flex: 0 0 auto;
    color: rgba(var(--v-theme-on-surface), .5);
    transition: transform .2s;
}

.chev.flip {
    transform: rotate(180deg);
}

.groups {
    padding: 6px 12px 12px;
    border-top: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}

.groups-load {
    display: flex;
    justify-content: center;
    padding: 22px 0;
}

/* 每个字幕组一行，行与行之间 6px —— 挨着放会分不清哪个复选框管哪一行 */
.group {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 6px 8px 0;
    border-radius: var(--acg-r-md, 10px);
}

.groups > template + div,
.groups > div + div {
    margin-top: 6px;
}

.group:hover {
    background: rgba(var(--v-theme-on-surface), .04);
}

/* 复选框不许抢宽度（.v-selection-control 默认 flex: 1 0） */
.group > .v-checkbox-btn {
    flex: 0 0 auto;
}

.group-meta {
    flex: 1 1 auto;
    min-width: 0;
}

.group-title {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
}

.group-name {
    flex: 0 1 auto;
    min-width: 0;
    font-size: 13.5px;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.group-flag {
    flex: 0 0 auto;
}

.group-sub {
    margin-top: 2px;
    font-size: 11.5px;
    color: rgba(var(--v-theme-on-surface), .62);
}

.group-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-top: 6px;
}

/* 资源列表：缩进一格挂在字幕组下面，视觉上从属关系一眼看得出来 */
.res {
    margin: 4px 0 8px 34px;
    padding-left: 12px;
    border-left: 2px solid rgba(var(--v-theme-primary), .3);
}

.res-row {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 5px 0;
}

.res-row + .res-row {
    border-top: 1px solid rgba(var(--v-border-color), calc(var(--v-border-opacity) * .6));
}

.res-meta {
    flex: 1 1 auto;
    min-width: 0;
}

.res-title {
    font-size: 12px;
    line-height: 1.4;
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
}

.res-sub {
    margin-top: 1px;
    font-size: 10.5px;
    color: rgba(var(--v-theme-on-surface), .6);
}

.group-link {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    margin: 10px 0 2px 6px;
    font-size: 12px;
    color: rgb(var(--v-theme-primary));
    text-decoration: none;
}

.group-link:hover {
    text-decoration: underline;
}

.basket {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    padding: 10px 16px;
    border-top: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
    background: rgba(var(--v-theme-primary), .08);
}

@media (max-width: 599.98px) {
    .toolbar {
        padding: 0 14px 12px;
        gap: 10px;
    }

    .tool-season {
        flex: 1 1 130px;
    }

    .view-switch {
        height: 46px;
    }

    .body {
        padding: 12px 14px 16px;
    }

    .poster-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 10px;
    }

    .poster-info {
        padding: 8px 9px 9px;
    }

    .poster-title {
        font-size: 13px;
    }

    .cover {
        width: 54px;
        height: 74px;
    }

    .detail-head {
        padding: 14px 14px 12px;
        gap: 12px;
    }

    .detail-body {
        padding: 10px 14px 16px;
    }

    .res {
        margin-left: 16px;
    }
}

@media (prefers-reduced-motion: reduce) {
    .view-switch-thumb,
    .view-switch-btn,
    .view-fade-enter-active,
    .view-fade-leave-active,
    .poster-card,
    .poster-img,
    .poster-cue,
    .grid > .tile,
    .chev {
        transition: none;
    }

    .poster-card:hover,
    .poster-card:hover .poster-img {
        transform: none;
    }
}
</style>
