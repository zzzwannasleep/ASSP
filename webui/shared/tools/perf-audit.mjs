/**
 * WebUI 性能与视觉合成自动化验收脚本。
 *
 *   pnpm run build:all -- --demo               # 先构建演示产物（审计的是真实 dist 产物）
 *   pnpm run test:perf                         # 跑全部预设 × dark/light 双模式
 *   node shared/tools/perf-audit.mjs acg       # 只跑 acg 预设
 *   node shared/tools/perf-audit.mjs acg --json  # 输出机器可读 JSON 报告
 *
 * 覆盖六大硬性性能与合成防回归闸门（桌面 1440×900，dark + light 双模式）：
 *   1. Backdrop-Filter 预算与零嵌套守卫（/subscriptions、/dashboard、/settings/download）
 *   2. 设置页侧栏合成安全边距防黑边回归（3σ < gap、isolation/contain、展开面板与下拉零模糊）
 *   3. 订阅卡 DOM 复杂度与浅色模式操作按钮对比度巡检
 *   4. CSS 无限高耗能动画与 Hover 布局属性过渡反模式审计
 *   5. 订阅页 12 步滚动性能基准 + <keep-alive> 跨页滚动监听泄漏检测
 *   6. 点击订阅卡弹出编辑框交互延迟基准（tRaf1 / tRaf2 / RecalcStyle / Layout / 弹窗零模糊）
 *
 * 没装 Chrome / Edge 时跳过并退出 0：辅助工具不阻断无浏览器环境构建。
 */

import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {existsSync, mkdtempSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join, extname, normalize, dirname, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawn} from 'node:child_process'

const HERE = dirname(fileURLToPath(import.meta.url))
const DIST = resolve(HERE, '../../dist')

/* 端口避开 9222 及既有审计脚本占用的 4173-4177 / 9273-9277 */
const PORT = 4178
const CDP_PORT = 9278

/* 款式清单统一从 ids.ts 读取，避免硬编码漏款 */
const IDS_TS = await readFile(resolve(HERE, '../../src/presets/ids.ts'), 'utf8')
const ALL_PRESETS = [...IDS_TS.match(/PRESET_IDS\s*=\s*\[([^\]]*)]/)[1].matchAll(/'([^']+)'/g)].map(m => m[1])

/* ── CLI 参数解析 ── */
const rawArgs = process.argv.slice(2)
const JSON_MODE = rawArgs.includes('--json')
const presetArgs = rawArgs.filter(a => !a.startsWith('--'))
const PRESETS = presetArgs.length ? presetArgs : ALL_PRESETS
const MODES = ['dark', 'light']

/* 预设分级：acg 为现代严苛档，其余历史预设放宽部分单卡节点与历史弹窗延迟硬闸，避免误杀未改旧款 */
const STRICT_PRESETS = new Set(['acg'])

const THRESHOLDS = {
    backdrop: {
        '/subscriptions': {maxActive: 10, maxNested: 0},
        '/dashboard': {maxActive: 10, maxNested: 0},
        '/settings/download': {maxActive: 6, maxNested: 0},
    },
    settingsSeam: {
        maxBlurWithoutSelectPx: 12,
        blurOutsetMultiplier: 3,
    },
    cardDom: {
        strictWarn: 24,
        strictMax: 28,
        legacyWarn: 65,
    },
    scroll: {
        maxLayoutCount: 4,
        maxRecalcStyleMs: 35,
        maxLayoutMs: 25,
        maxAvgFrameMs: 34,
    },
    cardClick: {
        maxRecalcStyleMs: 45,
        maxLayoutMs: 28,
        maxTRaf1Ms: 80,
        maxTRaf2Ms: 140,
    },
}

const CANDIDATES = [
    process.env.CHROME_PATH,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean)

const browser = CANDIDATES.find(p => existsSync(p))
if (!browser) {
    const msg = '没找到 Chrome / Edge，跳过性能审计（设 CHROME_PATH 可指定）'
    if (JSON_MODE) {
        console.log(JSON.stringify({skipped: true, reason: msg}, null, 2))
    } else {
        console.log(msg)
    }
    process.exit(0)
}

for (const p of PRESETS) {
    if (!existsSync(join(DIST, p))) {
        console.error(`dist/${p} 不存在，请先运行 pnpm run build:all -- --demo`)
        process.exit(1)
    }
}

const TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.webp': 'image/webp',
    '.woff2': 'font/woff2',
    '.ico': 'image/x-icon',
}

const sleep = ms => new Promise(r => setTimeout(r, ms))
const round1 = n => (typeof n === 'number' && Number.isFinite(n) ? Math.round(n * 10) / 10 : null)
const log = (...args) => { if (!JSON_MODE) console.log(...args) }

/* ── 内置静态资源服务器（屏蔽 /sw.js，按 preset 切换根目录）── */
let currentPreset = PRESETS[0]
const server = createServer(async (req, res) => {
    const p = decodeURIComponent((req.url || '/').split('?')[0])
    if (p === '/sw.js') {
        res.writeHead(404)
        return res.end('no sw')
    }
    const root = join(DIST, currentPreset)
    try {
        const buf = await readFile(join(root, normalize(p)))
        res.writeHead(200, {'content-type': TYPES[extname(p)] || 'application/octet-stream'})
        res.end(buf)
    } catch {
        if (res.headersSent) return res.end()
        try {
            res.writeHead(200, {'content-type': 'text/html; charset=utf-8'})
            res.end(await readFile(join(root, 'index.html')))
        } catch {
            if (!res.headersSent) res.writeHead(404)
            res.end('not found')
        }
    }
})
await new Promise(r => server.listen(PORT, '127.0.0.1', r))

/* ── 启动无头 Chromium 并接管生命周期清理 ── */
const userDataDir = mkdtempSync(join(tmpdir(), 'ani-rss-perf-audit-'))
const proc = spawn(browser, [
    '--headless=new',
    `--remote-debugging-port=${CDP_PORT}`,
    `--user-data-dir=${userDataDir}`,
    '--no-first-run',
    ...(process.env.PERF_DISABLE_GPU === '1' ? ['--disable-gpu'] : []),
    '--hide-scrollbars',
    '--disable-extensions',
    '--no-proxy-server',
    '--disable-background-networking',
    '--disable-sync',
    '--disable-features=Translate,MediaRouter',
    'about:blank',
], {stdio: 'ignore'})

let ws = null
let cleaned = false
function cleanupSync() {
    if (cleaned) return
    cleaned = true
    try { ws?.close() } catch { /* ignore */ }
    try { server.close() } catch { /* ignore */ }
    try { proc.kill() } catch { /* ignore */ }
    try { rmSync(userDataDir, {recursive: true, force: true}) } catch { /* ignore */ }
}

async function cleanup() {
    if (cleaned) return
    cleaned = true
    try { ws?.close() } catch { /* ignore */ }
    try { server.close() } catch { /* ignore */ }
    try { proc.kill() } catch { /* ignore */ }
    await sleep(150)
    try { rmSync(userDataDir, {recursive: true, force: true}) } catch { /* ignore */ }
}

process.on('SIGINT', () => { cleanupSync(); process.exit(130) })
process.on('SIGTERM', () => { cleanupSync(); process.exit(143) })
process.on('exit', cleanupSync)

let target = null
for (let i = 0; i < 80; i++) {
    try {
        const ver = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`)).json()
        if (!/Headless/i.test(ver['User-Agent'] || '')) {
            console.error(`127.0.0.1:${CDP_PORT} 上不是无头浏览器（${ver.Browser}），中止执行`)
            await cleanup()
            process.exit(1)
        }
        const list = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json()
        target = list.find(t => t.type === 'page')
        if (target) break
    } catch { /* 等待启动 */ }
    await sleep(250)
}
if (!target) {
    console.error('无头浏览器启动失败')
    await cleanup()
    process.exit(1)
}

ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('CDP 调试端口连接超时')), 15000)
    ws.addEventListener('open', () => { clearTimeout(t); res() }, {once: true})
    ws.addEventListener('error', () => { clearTimeout(t); rej(new Error('CDP 调试端口连接错误')) }, {once: true})
}).catch(async e => {
    console.error(e.message)
    await cleanup()
    process.exit(1)
})

let seq = 0
const pending = new Map()
ws.addEventListener('message', e => {
    const m = JSON.parse(e.data)
    if (m.id && pending.has(m.id)) {
        pending.get(m.id)(m)
        pending.delete(m.id)
    }
})

const send = (method, params = {}, timeoutMs = 25000) => new Promise((res, rej) => {
    const id = ++seq
    const timer = setTimeout(() => {
        pending.delete(id)
        rej(new Error(`${method} 超时 (${timeoutMs}ms)`))
    }, timeoutMs)
    pending.set(id, m => {
        clearTimeout(timer)
        m.error ? rej(new Error(`${method}: ${m.error.message}`)) : res(m.result)
    })
    ws.send(JSON.stringify({id, method, params}))
})

const run = async (expression, timeoutMs = 25000) => {
    const r = await send('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true}, timeoutMs)
    if (r.exceptionDetails) {
        throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text || '页面探针执行失败')
    }
    return r.result?.value
}

await send('Page.enable')
await send('Runtime.enable')
await send('Network.enable')
await send('Network.setCacheDisabled', {cacheDisabled: true})
await send('Performance.enable', {timeDomain: 'timeTicks'})
await send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
})
/* 强制 no-preference，避免无头默认 reduced-motion 把动画与过渡隐藏掉 */
await send('Emulation.setEmulatedMedia', {
    features: [{name: 'prefers-reduced-motion', value: 'no-preference'}],
})

async function getPerfMetrics() {
    const {metrics} = await send('Performance.getMetrics')
    const map = {}
    for (const m of metrics) map[m.name] = m.value
    return map
}

function diffPerf(before, after) {
    return {
        layoutCount: Math.round((after.LayoutCount ?? 0) - (before.LayoutCount ?? 0)),
        layoutMs: round1(((after.LayoutDuration ?? 0) - (before.LayoutDuration ?? 0)) * 1000),
        recalcStyleMs: round1(((after.RecalcStyleDuration ?? 0) - (before.RecalcStyleDuration ?? 0)) * 1000),
        scriptMs: round1(((after.ScriptDuration ?? 0) - (before.ScriptDuration ?? 0)) * 1000),
    }
}

let modeScriptId = null
async function bootPresetRoute(presetName, mode, route) {
    currentPreset = presetName
    if (modeScriptId) {
        await send('Page.removeScriptToEvaluateOnNewDocument', {identifier: modeScriptId}).catch(() => {})
        modeScriptId = null
    }
    await send('Emulation.setEmulatedMedia', {
        features: [
            {name: 'prefers-reduced-motion', value: 'no-preference'},
            {name: 'prefers-color-scheme', value: mode},
        ],
    })
    /* 每次换款或换色前清空同源 localStorage，再写入目标明暗模式，确保不串用上一款的皮肤配置 */
    const added = await send('Page.addScriptToEvaluateOnNewDocument', {
        source: `
          try {
            if (location.origin === 'http://127.0.0.1:${PORT}') {
              localStorage.clear();
              localStorage.setItem('ani-webui-theme', ${JSON.stringify(mode)});
            }
          } catch {}
        `,
    })
    modeScriptId = added.identifier

    await send('Page.navigate', {url: 'about:blank'})
    await sleep(120)
    await send('Page.navigate', {url: `http://127.0.0.1:${PORT}/#${route}`})
    await sleep(1400)
    await waitForAppReady()
}

async function navigateHash(route, settleMs = 750) {
    await run(`location.hash = ${JSON.stringify(route)}`)
    await sleep(settleMs)
    await waitForAppReady()
}

async function waitForAppReady() {
    await run(`(async () => {
        const start = performance.now();
        while (performance.now() - start < 4000) {
            const app = document.querySelector('#app .v-application, #app main, #app > *');
            if (app && app.getBoundingClientRect().height > 100) break;
            await new Promise(r => setTimeout(r, 80));
        }
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    })()`)
}

/* ══════════════════════════════════════════════════════════════
   页面探针（注入浏览器执行的纯函数表达式）
   ══════════════════════════════════════════════════════════════ */

const PROBE_BACKDROP_AND_ANIMS = `(() => {
    const desc = el => {
        const tag = el.tagName.toLowerCase();
        const cls = typeof el.className === 'string'
            ? el.className.trim().split(/\\s+/).filter(Boolean).slice(0, 3).map(c => '.' + c).join('')
            : '';
        return tag + cls;
    };

    const activeEls = [];
    const activeSet = new Set();
    for (const el of document.querySelectorAll('*')) {
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        const bf = (cs.backdropFilter || cs.webkitBackdropFilter || 'none').trim();
        if (!bf || bf === 'none') continue;
        const r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;
        activeSet.add(el);
        activeEls.push({el: desc(el), backdropFilter: bf});
    }

    const nested = [];
    for (const el of activeSet) {
        let p = el.parentElement;
        while (p) {
            if (activeSet.has(p)) {
                nested.push({
                    child: desc(el),
                    parent: desc(p),
                    childFilter: getComputedStyle(el).backdropFilter || getComputedStyle(el).webkitBackdropFilter,
                    parentFilter: getComputedStyle(p).backdropFilter || getComputedStyle(p).webkitBackdropFilter,
                });
                break;
            }
            p = p.parentElement;
        }
    }

    /* 无限高耗能属性动画审计 */
    const HEAVY_PROPS = new Set([
        'boxShadow', 'width', 'height',
        'padding', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
        'margin', 'marginTop', 'marginRight', 'marginBottom', 'marginLeft',
        'top', 'left', 'right', 'bottom',
        'backgroundPosition', 'backgroundPositionX', 'backgroundPositionY',
    ]);
    const heavyInfiniteAnims = [];
    for (const anim of document.getAnimations()) {
        if (anim.playState !== 'running') continue;
        const timing = anim.effect?.getTiming?.();
        if (!timing || timing.iterations !== Infinity) continue;
        const kfs = anim.effect?.getKeyframes?.() || [];
        const hitProps = new Set();
        for (const kf of kfs) {
            for (const prop of HEAVY_PROPS) {
                if (kf[prop] !== undefined && kf[prop] !== null) hitProps.add(prop);
            }
        }
        if (hitProps.size) {
            const target = anim.effect?.target;
            heavyInfiniteAnims.push({
                target: target ? desc(target) : 'unknown',
                animationName: anim.animationName || anim.id || 'css-anim',
                properties: [...hitProps],
            });
        }
    }

    return {
        actualMode: document.documentElement.dataset.aniMode || null,
        backdropCount: activeEls.length,
        nestedCount: nested.length,
        activeSample: activeEls.slice(0, 15),
        nestedSample: nested.slice(0, 10),
        heavyInfiniteAnims,
    };
})()`

const PROBE_SUBS_DOM_CONTRAST_TRANSITION = `(() => {
    const desc = el => {
        const tag = el.tagName.toLowerCase();
        const cls = typeof el.className === 'string'
            ? el.className.trim().split(/\\s+/).filter(Boolean).slice(0, 3).map(c => '.' + c).join('')
            : '';
        return tag + cls;
    };

    const cardSelectors = ['.acg-poster', '.ani-card', '.poster-wall > *'];
    let cardSelector = null;
    let cards = [];
    for (const sel of cardSelectors) {
        const found = [...document.querySelectorAll(sel)].filter(el => {
            const r = el.getBoundingClientRect();
            return r.width > 40 && r.height > 40;
        });
        if (found.length) {
            cardSelector = sel;
            cards = found;
            break;
        }
    }

    let avgCardNodes = null;
    let maxCardNodes = null;
    if (cards.length) {
        const counts = cards.map(c => c.querySelectorAll('*').length);
        const sum = counts.reduce((a, b) => a + b, 0);
        avgCardNodes = Math.round((sum / cards.length) * 10) / 10;
        maxCardNodes = Math.max(...counts);
    }

    /* Hover / Transition 反模式检测（仅检查 duration > 0 的有效过渡） */
    const FORBIDDEN_TRANSITIONS = new Set([
        'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
        'height', 'width',
        'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
        'all',
    ]);
    const parseDurationMs = s => {
        const t = String(s || '0s').trim();
        if (t.endsWith('ms')) return parseFloat(t) || 0;
        if (t.endsWith('s')) return (parseFloat(t) || 0) * 1000;
        return 0;
    };
    const badTransitions = [];
    const checkedEls = new Set([
        ...cards.slice(0, 6),
        ...[...document.querySelectorAll('.acg-poster .veil, .ani-card .veil, .veil')].slice(0, 6),
    ]);
    for (const el of checkedEls) {
        const cs = getComputedStyle(el);
        const props = cs.transitionProperty.split(',').map(s => s.trim().toLowerCase());
        const durs = cs.transitionDuration.split(',').map(parseDurationMs);
        const hits = [];
        props.forEach((prop, i) => {
            const dur = durs[i % durs.length] ?? 0;
            if (dur > 0 && FORBIDDEN_TRANSITIONS.has(prop)) hits.push(prop);
        });
        if (hits.length) {
            badTransitions.push({el: desc(el), properties: [...new Set(hits)]});
        }
    }

    /* 浅色模式卡片操作按钮对比度检测（防止白字配白底） */
    const parseRgba = str => {
        const m = String(str || '').match(/rgba?\\(\\s*([\\d.]+)[,\\s]+([\\d.]+)[,\\s]+([\\d.]+)(?:[,\\/\\s]+([\\d.]+))?\\s*\\)/i);
        if (!m) return {r: 0, g: 0, b: 0, a: 0};
        return {r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4]};
    };
    const composite = (fg, bg) => {
        const a = fg.a + bg.a * (1 - fg.a);
        if (a <= 0) return {r: 255, g: 255, b: 255, a: 0};
        return {
            r: (fg.r * fg.a + bg.r * bg.a * (1 - fg.a)) / a,
            g: (fg.g * fg.a + bg.g * bg.a * (1 - fg.a)) / a,
            b: (fg.b * fg.a + bg.b * bg.a * (1 - fg.a)) / a,
            a,
        };
    };
    const luminance = c => {
        const chan = v => {
            const s = v / 255;
            return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        };
        return 0.2126 * chan(c.r) + 0.7152 * chan(c.g) + 0.0722 * chan(c.b);
    };
    const contrastRatio = (c1, c2) => {
        const l1 = luminance(c1), l2 = luminance(c2);
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };

    const actualMode = document.documentElement.dataset.aniMode || 'dark';
    const contrastIssues = [];
    if (actualMode === 'light') {
        const actBtns = [...document.querySelectorAll('.acg-poster .act-btn, .ani-card .act-btn, .act-btn')].slice(0, 12);
        const canvas = {r: 255, g: 255, b: 255, a: 1};
        for (const btn of actBtns) {
            const cs = getComputedStyle(btn);
            if (cs.display === 'none' || cs.visibility === 'hidden') continue;
            const fg = parseRgba(cs.color);
            const layers = [];
            let cur = btn;
            for (let depth = 0; cur && depth < 6; depth++, cur = cur.parentElement) {
                const bg = parseRgba(getComputedStyle(cur).backgroundColor);
                if (bg.a > 0.01) layers.push(bg);
                if (bg.a >= 0.99) break;
            }
            let effectiveBg = canvas;
            for (let i = layers.length - 1; i >= 0; i--) {
                effectiveBg = composite(layers[i], effectiveBg);
            }
            const lFg = luminance(fg);
            const lBg = luminance(effectiveBg);
            const ratio = Math.round(contrastRatio(fg, effectiveBg) * 100) / 100;
            if ((lFg > 0.70 && lBg > 0.65) || ratio < 3.0) {
                contrastIssues.push({
                    el: desc(btn),
                    color: cs.color,
                    effectiveBg: 'rgb(' + Math.round(effectiveBg.r) + ',' + Math.round(effectiveBg.g) + ',' + Math.round(effectiveBg.b) + ')',
                    contrastRatio: ratio,
                });
            }
        }
    }

    return {
        cardSelector,
        cardCount: cards.length,
        avgCardNodes,
        maxCardNodes,
        badTransitions,
        contrastIssues,
    };
})()`

const PROBE_SETTINGS_SEAM = `(async () => {
    const desc = el => {
        const tag = el.tagName.toLowerCase();
        const cls = typeof el.className === 'string'
            ? el.className.trim().split(/\\s+/).filter(Boolean).slice(0, 3).map(c => '.' + c).join('')
            : '';
        return tag + cls;
    };
    const getBf = el => {
        const cs = getComputedStyle(el);
        return (cs.backdropFilter || cs.webkitBackdropFilter || 'none').trim();
    };
    const parseBlurPx = bf => {
        if (!bf || bf === 'none') return 0;
        let max = 0;
        for (const m of bf.matchAll(/blur\\(([\\d.]+)px\\)/gi)) {
            const v = parseFloat(m[1]);
            if (Number.isFinite(v) && v > max) max = v;
        }
        return max;
    };

    /* 1. 展开面板与提示条必须无 backdrop-filter */
    const panelBlurs = [];
    for (const el of document.querySelectorAll('.v-expansion-panel, .v-alert')) {
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        const bf = getBf(el);
        if (bf !== 'none') panelBlurs.push({el: desc(el), backdropFilter: bf});
    }

    /* 2. 点开第一个可见 <v-select> 下拉框，检查菜单节点无模糊并测量左侧坐标 */
    let selectOpened = false;
    let selectRect = null;
    const menuBlurs = [];
    const selects = [...document.querySelectorAll('.v-select')].filter(el => {
        const r = el.getBoundingClientRect();
        return r.width > 30 && r.height > 20;
    });
    if (selects.length) {
        const targetSelect = selects[0];
        targetSelect.scrollIntoView({block: 'center', behavior: 'instant'});
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        const hit = targetSelect.querySelector('.v-field') || targetSelect;
        hit.dispatchEvent(new MouseEvent('mousedown', {bubbles: true, cancelable: true, view: window}));
        hit.dispatchEvent(new MouseEvent('mouseup', {bubbles: true, cancelable: true, view: window}));
        hit.click();
        const deadline = performance.now() + 1200;
        let menuEl = null;
        while (performance.now() < deadline) {
            const candidates = [...document.querySelectorAll('.v-menu .v-overlay__content')].filter(el => {
                const cs = getComputedStyle(el);
                const r = el.getBoundingClientRect();
                return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 40 && r.height > 20;
            });
            if (candidates.length) {
                menuEl = candidates[candidates.length - 1];
                break;
            }
            await new Promise(r => setTimeout(r, 50));
        }
        if (menuEl) {
            selectOpened = true;
            const r = menuEl.getBoundingClientRect();
            selectRect = {left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width)};
            const nodes = [menuEl, ...menuEl.querySelectorAll('*')];
            for (const n of nodes) {
                const cs = getComputedStyle(n);
                if (cs.display === 'none' || cs.visibility === 'hidden') continue;
                const bf = getBf(n);
                if (bf !== 'none') menuBlurs.push({el: desc(n), backdropFilter: bf});
            }
        }
    }

    /* 3. 侧栏模糊溢出安全边距检查：3 * blurPx < (selectRect.left - drawerRect.right) */
    let drawer = null;
    const drawers = [...document.querySelectorAll('.v-navigation-drawer')].filter(el => {
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 20 && r.left <= 8;
    });
    if (drawers.length) {
        const d = drawers[0];
        const cs = getComputedStyle(d);
        const r = d.getBoundingClientRect();
        const bf = getBf(d);
        const blurPx = parseBlurPx(bf);
        const gapPx = selectRect ? Math.round((selectRect.left - r.right) * 10) / 10 : null;
        drawer = {
            el: desc(d),
            right: Math.round(r.right),
            backdropFilter: bf,
            blurPx,
            outset3xPx: Math.round(blurPx * 3 * 10) / 10,
            gapPx,
            isolation: cs.isolation,
            contain: cs.contain,
            hasIsolationOrContain: cs.isolation === 'isolate' || (cs.contain && cs.contain !== 'none'),
        };
    }

    /* 收尾：关闭已展开的下拉框 */
    if (selectOpened) {
        document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
        document.body.click();
        await new Promise(r => setTimeout(r, 120));
    }

    return {panelBlurs, selectOpened, selectRect, menuBlurs, drawer};
})()`

async function runScrollBenchmark() {
    /* 回到顶部并让页面静置两帧 */
    await run(`(async () => {
        window.scrollTo({top: 0, behavior: 'instant'});
        for (const el of document.querySelectorAll('.v-main, .subs-wrap, main')) {
            if (el.scrollTop) el.scrollTop = 0;
        }
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    })()`)

    /* 识别实际可滚动目标并计算 12 步目标位置 */
    const scrollInfo = await run(`(() => {
        const docEl = document.scrollingElement || document.documentElement;
        if (docEl.scrollHeight > window.innerHeight + 60) {
            return {mode: 'window', maxScroll: docEl.scrollHeight - window.innerHeight};
        }
        let best = null;
        for (const el of document.querySelectorAll('*')) {
            const cs = getComputedStyle(el);
            if (!/(auto|scroll)/.test(cs.overflowY)) continue;
            const max = el.scrollHeight - el.clientHeight;
            if (max > 60 && (!best || max > best.max)) {
                best = {el, max};
            }
        }
        if (best) {
            best.el.dataset.perfScrollTarget = '1';
            return {mode: 'container', maxScroll: best.max};
        }
        return {mode: 'none', maxScroll: 0};
    })()`)

    const before = await getPerfMetrics()

    const frames = await run(`(async () => {
        const mode = ${JSON.stringify(scrollInfo.mode)};
        const maxScroll = ${JSON.stringify(scrollInfo.maxScroll)};
        const target = mode === 'container'
            ? document.querySelector('[data-perf-scroll-target="1"]')
            : null;
        const STEPS = 12;
        const deltas = [];
        let running = true;
        let last = performance.now();

        function tick(now) {
            deltas.push(now - last);
            last = now;
            if (running) requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick);

        const setPos = y => {
            if (mode === 'window') {
                window.scrollTo({top: y, behavior: 'instant'});
            } else if (target) {
                target.scrollTop = y;
                target.dispatchEvent(new Event('scroll'));
            }
        };

        /* 前 8 步向下平滑扫过，后 4 步回滚，模拟真实浏览折返 */
        const seq = [];
        for (let i = 1; i <= 8; i++) seq.push(Math.round((maxScroll * i) / 8));
        for (let i = 3; i >= 0; i--) seq.push(Math.round((maxScroll * i) / 4));

        for (let i = 0; i < STEPS; i++) {
            setPos(seq[i]);
            await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        }

        running = false;
        await new Promise(r => requestAnimationFrame(r));
        if (target) delete target.dataset.perfScrollTarget;

        /* 去掉第一帧启动间隔，计算 avg / p95 / max */
        const samples = deltas.slice(1).filter(d => d > 0 && d < 2000);
        if (!samples.length) return {count: 0, avgFrameMs: 0, p95FrameMs: 0, maxFrameMs: 0};
        const sorted = [...samples].sort((a, b) => a - b);
        const avg = samples.reduce((a, b) => a + b, 0) / samples.length;
        const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
        const max = sorted[sorted.length - 1];
        return {
            count: samples.length,
            avgFrameMs: Math.round(avg * 10) / 10,
            p95FrameMs: Math.round(p95 * 10) / 10,
            maxFrameMs: Math.round(max * 10) / 10,
        };
    })()`)

    const after = await getPerfMetrics()
    const perf = diffPerf(before, after)

    return {
        scrollable: scrollInfo.mode !== 'none',
        scrollMode: scrollInfo.mode,
        maxScrollPx: Math.round(scrollInfo.maxScroll),
        ...perf,
        ...frames,
    }
}

async function runScrollSpyLeakCheck() {
    /* 必须用 SPA hash 跳转保留 <keep-alive> 实例，严禁回 about:blank */
    await navigateHash('/settings/download', 650)
    return await run(`(async () => {
        const errors = [];
        const onErr = e => errors.push(String(e.message || e.error || 'error'));
        const onRej = e => errors.push(String(e.reason || 'rejection'));
        window.addEventListener('error', onErr);
        window.addEventListener('unhandledrejection', onRej);

        const origRect = Element.prototype.getBoundingClientRect;
        let unintendedSubsDomReads = 0;
        const readSamples = [];

        Element.prototype.getBoundingClientRect = function (...args) {
            try {
                const subsRoot = this.closest?.('.subs-wrap');
                const inInactiveSubs = Boolean(subsRoot) && (!this.isConnected || this.offsetParent === null);
                if (inInactiveSubs) {
                    unintendedSubsDomReads++;
                    if (readSamples.length < 5) {
                        readSamples.push(this.tagName.toLowerCase() + (this.className ? '.' + String(this.className).trim().split(/\\s+/)[0] : ''));
                    }
                }
            } catch { /* ignore */ }
            return origRect.apply(this, args);
        };

        try {
            const body = document.querySelector('.settings-body');
            for (let i = 1; i <= 6; i++) {
                if (body && body.scrollHeight > body.clientHeight) {
                    body.scrollTop = i * 120;
                    body.dispatchEvent(new Event('scroll'));
                }
                window.scrollTo({top: i * 120, behavior: 'instant'});
                window.dispatchEvent(new Event('scroll'));
                await new Promise(r => requestAnimationFrame(r));
            }
            window.scrollTo({top: 0, behavior: 'instant'});
            if (body) body.scrollTop = 0;
            await new Promise(r => requestAnimationFrame(r));
        } finally {
            Element.prototype.getBoundingClientRect = origRect;
            window.removeEventListener('error', onErr);
            window.removeEventListener('unhandledrejection', onRej);
        }

        return {errors, unintendedSubsDomReads, readSamples};
    })()`)
}

async function runCardClickBenchmark() {
    /* 准备第一张可见卡片，静置两帧 */
    const prepared = await run(`(async () => {
        window.scrollTo({top: 0, behavior: 'instant'});
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        const selectors = [
            '.acg-poster',
            '.ani-card',
            '.cover-hit',
            '.poster-wall > *',
            '.subs-wrap .v-card',
            'main .v-card',
        ];
        for (const sel of selectors) {
            const el = [...document.querySelectorAll(sel)].find(n => {
                const r = n.getBoundingClientRect();
                return r.width > 40 && r.height > 40;
            });
            if (el) {
                el.dataset.perfClickTarget = '1';
                el.scrollIntoView({block: 'center', behavior: 'instant'});
                await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
                return {found: true, selector: sel};
            }
        }
        return {found: false, selector: null};
    })()`)

    if (!prepared.found) {
        return {found: false, dialogOpened: false}
    }

    const before = await getPerfMetrics()

    const clickRes = await run(`(async () => {
        const target = document.querySelector('[data-perf-click-target="1"]');
        if (!target) return {dialogOpened: false};
        delete target.dataset.perfClickTarget;

        const t0 = performance.now();
        target.click();

        const tRaf1Ms = await new Promise(res => requestAnimationFrame(() => res(performance.now() - t0)));
        const tRaf2Ms = await new Promise(res => requestAnimationFrame(() => res(performance.now() - t0)));

        /* 确认弹窗挂载（若因动画延迟多等至多 1500ms） */
        const findDialogCard = () => {
            const overlays = [...document.querySelectorAll('.v-dialog .v-overlay__content')].filter(el => {
                const cs = getComputedStyle(el);
                const r = el.getBoundingClientRect();
                return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 120 && r.height > 80;
            });
            const overlay = overlays[overlays.length - 1];
            if (!overlay) return null;
            return overlay.querySelector(':scope > .v-card') || overlay.querySelector('.v-card') || overlay;
        };

        let card = findDialogCard();
        const deadline = performance.now() + 1500;
        while (!card && performance.now() < deadline) {
            await new Promise(r => setTimeout(r, 30));
            card = findDialogCard();
        }

        let dialogBackdropFilter = 'none';
        if (card) {
            const cs = getComputedStyle(card);
            dialogBackdropFilter = (cs.backdropFilter || cs.webkitBackdropFilter || 'none').trim();
        }

        return {
            dialogOpened: Boolean(card),
            tRaf1Ms: Math.round(tRaf1Ms * 10) / 10,
            tRaf2Ms: Math.round(tRaf2Ms * 10) / 10,
            dialogBackdropFilter,
        };
    })()`)

    const after = await getPerfMetrics()
    const perf = diffPerf(before, after)

    /* 关闭弹窗 */
    if (clickRes.dialogOpened) {
        await send('Input.dispatchKeyEvent', {type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27})
        await send('Input.dispatchKeyEvent', {type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27})
        await sleep(220)
    }

    return {
        found: true,
        selector: prepared.selector,
        ...clickRes,
        ...perf,
    }
}

/* ══════════════════════════════════════════════════════════════
   主审计流程：PRESETS × MODES (dark / light)
   ══════════════════════════════════════════════════════════════ */

const results = []
let totalFailures = 0
let totalWarnings = 0

log(`性能与合成自动化验收（桌面 1440×900，预设：${PRESETS.join(', ')}）\n`)

for (const preset of PRESETS) {
    const isStrict = STRICT_PRESETS.has(preset)
    for (const mode of MODES) {
        const failures = []
        const warnings = []
        const fail = msg => failures.push(msg)
        const warn = msg => warnings.push(msg)

        const record = {
            preset,
            tier: isStrict ? 'strict' : 'standard',
            requestedMode: mode,
            actualMode: mode,
            gates: {},
            failures,
            warnings,
        }

        try {
            /* ── 1) /subscriptions：Backdrop + 动画 + DOM/对比度/过渡 + 滚动 + 点击弹窗 ── */
            await bootPresetRoute(preset, mode, '/subscriptions')
            const currentHash = await run('location.hash')
            if (/^#\/login/i.test(String(currentHash || ''))) {
                fail(`[Precheck] dist/${preset} 未启用演示构建（页面跳转至 ${currentHash}），请先运行 pnpm run build:all -- --demo`)
                throw new Error('__NON_DEMO_SKIP__')
            }
            const subsSnap = await run(PROBE_BACKDROP_AND_ANIMS)
            record.actualMode = subsSnap.actualMode || mode

            const subsDom = await run(PROBE_SUBS_DOM_CONTRAST_TRANSITION)
            const scrollBench = await runScrollBenchmark()
            const clickBench = await runCardClickBenchmark()

            /* ── 2) SPA 跳至 /settings/download：检测 <keep-alive> 滚动监听泄漏 + Backdrop + 侧栏合成边距 ── */
            const leakCheck = await runScrollSpyLeakCheck()
            const settingsSnap = await run(PROBE_BACKDROP_AND_ANIMS)
            const seamCheck = await run(PROBE_SETTINGS_SEAM)

            /* ── 3) /dashboard：Backdrop + 动画 ── */
            await navigateHash('/dashboard', 800)
            const dashSnap = await run(PROBE_BACKDROP_AND_ANIMS)

            record.gates = {
                backdrop: {
                    '/subscriptions': {count: subsSnap.backdropCount, nested: subsSnap.nestedCount},
                    '/dashboard': {count: dashSnap.backdropCount, nested: dashSnap.nestedCount},
                    '/settings/download': {count: settingsSnap.backdropCount, nested: settingsSnap.nestedCount},
                },
                settingsSeam: seamCheck,
                domAndContrast: subsDom,
                animations: {
                    heavyInfiniteCount:
                        subsSnap.heavyInfiniteAnims.length
                        + dashSnap.heavyInfiniteAnims.length
                        + settingsSnap.heavyInfiniteAnims.length,
                    samples: [
                        ...subsSnap.heavyInfiniteAnims,
                        ...dashSnap.heavyInfiniteAnims,
                        ...settingsSnap.heavyInfiniteAnims,
                    ].slice(0, 6),
                    badTransitions: subsDom.badTransitions,
                },
                scroll: {...scrollBench, leakCheck},
                cardClick: clickBench,
            }

            /* ── 闸门 1：Backdrop-Filter 预算与零嵌套（通用硬闸）── */
            for (const [route, snap] of [
                ['/subscriptions', subsSnap],
                ['/dashboard', dashSnap],
                ['/settings/download', settingsSnap],
            ]) {
                const limit = THRESHOLDS.backdrop[route]
                if (snap.backdropCount > limit.maxActive) {
                    fail(`[Gate1] ${route} active backdrop-filter=${snap.backdropCount} > ${limit.maxActive}`)
                }
                if (snap.nestedCount > limit.maxNested) {
                    const ex = snap.nestedSample[0]
                    fail(`[Gate1] ${route} 存在嵌套 backdrop-filter (${snap.nestedCount} 处，如 ${ex?.child} ⊂ ${ex?.parent})`)
                }
            }

            /* ── 闸门 2：设置页侧栏合成边距防黑边回归（通用硬闸）── */
            if (seamCheck.panelBlurs.length) {
                fail(`[Gate2] /settings/download 展开面板/提示条存在 backdrop-filter (${seamCheck.panelBlurs.length} 处：${seamCheck.panelBlurs[0].el})`)
            }
            if (seamCheck.menuBlurs.length) {
                fail(`[Gate2] /settings/download 下拉菜单存在 backdrop-filter (${seamCheck.menuBlurs.length} 处：${seamCheck.menuBlurs[0].el})`)
            }
            if (seamCheck.drawer && seamCheck.drawer.blurPx > 0) {
                const d = seamCheck.drawer
                if (seamCheck.selectOpened && d.gapPx !== null) {
                    if (d.outset3xPx >= d.gapPx) {
                        fail(`[Gate2] 侧栏模糊溢出侵入下拉菜单：3×${d.blurPx}px=${d.outset3xPx}px >= gap ${d.gapPx}px`)
                    }
                } else if (d.blurPx > THRESHOLDS.settingsSeam.maxBlurWithoutSelectPx) {
                    fail(`[Gate2] 侧栏 blur=${d.blurPx}px > ${THRESHOLDS.settingsSeam.maxBlurWithoutSelectPx}px`)
                }
                if (!d.hasIsolationOrContain) {
                    fail(`[Gate2] 模糊侧栏缺少 isolation: isolate 或 contain 合成隔离 (isolation=${d.isolation}, contain=${d.contain})`)
                }
            }

            /* ── 闸门 3：DOM 复杂度与浅色对比度 ── */
            if (subsDom.avgCardNodes !== null) {
                if (isStrict) {
                    if (subsDom.avgCardNodes > THRESHOLDS.cardDom.strictMax) {
                        fail(`[Gate3] 订阅卡平均节点数 ${subsDom.avgCardNodes} > ${THRESHOLDS.cardDom.strictMax} (${subsDom.cardSelector})`)
                    } else if (subsDom.avgCardNodes > THRESHOLDS.cardDom.strictWarn) {
                        warn(`[Gate3] 订阅卡平均节点数 ${subsDom.avgCardNodes} > 预警线 ${THRESHOLDS.cardDom.strictWarn}`)
                    }
                } else if (subsDom.avgCardNodes > THRESHOLDS.cardDom.legacyWarn) {
                    warn(`[Gate3] 订阅卡平均节点数 ${subsDom.avgCardNodes} > 旧款参考线 ${THRESHOLDS.cardDom.legacyWarn}`)
                }
            }
            if (subsDom.contrastIssues.length) {
                const c = subsDom.contrastIssues[0]
                fail(`[Gate3] 浅色模式操作按钮对比度异常 (${subsDom.contrastIssues.length} 处，如 ${c.el} ${c.color} on ${c.effectiveBg}, ratio=${c.contrastRatio})`)
            }

            /* ── 闸门 4：CSS 动画与 Hover 过渡反模式（通用硬闸）── */
            if (record.gates.animations.heavyInfiniteCount > 0) {
                const a = record.gates.animations.samples[0]
                fail(`[Gate4] 存在无限高耗能属性动画 (${record.gates.animations.heavyInfiniteCount} 个，如 ${a.target} 动画 ${a.properties.join(',')})`)
            }
            if (subsDom.badTransitions.length) {
                const t = subsDom.badTransitions[0]
                fail(`[Gate4] 订阅卡存在布局/全属性过渡 (${t.el}: ${t.properties.join(',')})`)
            }

            /* ── 闸门 5：滚动性能基准 + Scroll-Spy 泄漏检测 ── */
            if (scrollBench.scrollable) {
                if (scrollBench.layoutCount > THRESHOLDS.scroll.maxLayoutCount) {
                    fail(`[Gate5] 滚动期间 LayoutCount=${scrollBench.layoutCount} > ${THRESHOLDS.scroll.maxLayoutCount}`)
                }
                if (scrollBench.recalcStyleMs > THRESHOLDS.scroll.maxRecalcStyleMs) {
                    fail(`[Gate5] 滚动期间 RecalcStyle=${scrollBench.recalcStyleMs}ms > ${THRESHOLDS.scroll.maxRecalcStyleMs}ms`)
                }
                if (scrollBench.layoutMs > THRESHOLDS.scroll.maxLayoutMs) {
                    fail(`[Gate5] 滚动期间 Layout=${scrollBench.layoutMs}ms > ${THRESHOLDS.scroll.maxLayoutMs}ms`)
                }
                if (scrollBench.avgFrameMs > THRESHOLDS.scroll.maxAvgFrameMs) {
                    fail(`[Gate5] 滚动平均帧耗时 ${scrollBench.avgFrameMs}ms > ${THRESHOLDS.scroll.maxAvgFrameMs}ms`)
                }
            }
            if (leakCheck.errors.length) {
                fail(`[Gate5] 切至设置页滚动报错：${leakCheck.errors[0]}`)
            }
            if (leakCheck.unintendedSubsDomReads > 0) {
                fail(`[Gate5] <keep-alive> 滚动监听泄漏：设置页滚动触发了 ${leakCheck.unintendedSubsDomReads} 次离屏订阅页 DOM 读取 (${leakCheck.readSamples.join(', ')})`)
            }

            /* ── 闸门 6：点击卡片弹窗延迟基准 ── */
            if (clickBench.dialogOpened) {
                if (clickBench.dialogBackdropFilter && clickBench.dialogBackdropFilter !== 'none') {
                    fail(`[Gate6] 编辑弹窗卡片存在 backdrop-filter: ${clickBench.dialogBackdropFilter}`)
                }
                if (isStrict) {
                    if (clickBench.recalcStyleMs > THRESHOLDS.cardClick.maxRecalcStyleMs) {
                        fail(`[Gate6] 点击卡片 RecalcStyle=${clickBench.recalcStyleMs}ms > ${THRESHOLDS.cardClick.maxRecalcStyleMs}ms`)
                    }
                    if (clickBench.layoutMs > THRESHOLDS.cardClick.maxLayoutMs) {
                        fail(`[Gate6] 点击卡片 Layout=${clickBench.layoutMs}ms > ${THRESHOLDS.cardClick.maxLayoutMs}ms`)
                    }
                    if (clickBench.tRaf1Ms > THRESHOLDS.cardClick.maxTRaf1Ms) {
                        fail(`[Gate6] 点击卡片 tRaf1=${clickBench.tRaf1Ms}ms > ${THRESHOLDS.cardClick.maxTRaf1Ms}ms`)
                    }
                    if (clickBench.tRaf2Ms > THRESHOLDS.cardClick.maxTRaf2Ms) {
                        fail(`[Gate6] 点击卡片 tRaf2=${clickBench.tRaf2Ms}ms > ${THRESHOLDS.cardClick.maxTRaf2Ms}ms`)
                    }
                }
            } else if (isStrict) {
                fail('[Gate6] 点击订阅卡未能打开编辑弹窗')
            }
        } catch (err) {
            if (err.message !== '__NON_DEMO_SKIP__') {
                fail(`[Runtime] 审计异常：${err.message}`)
            }
        }

        totalFailures += failures.length
        totalWarnings += warnings.length
        results.push(record)

        const mark = failures.length ? '✗' : (warnings.length ? '!' : '✓')
        const g = record.gates
        const bfStr = g.backdrop
            ? `bf(sub:${g.backdrop['/subscriptions'].count}/${g.backdrop['/subscriptions'].nested} dash:${g.backdrop['/dashboard'].count}/${g.backdrop['/dashboard'].nested} set:${g.backdrop['/settings/download'].count}/${g.backdrop['/settings/download'].nested})`
            : 'bf(n/a)'
        const domStr = g.domAndContrast?.avgCardNodes != null ? `nodes:${g.domAndContrast.avgCardNodes}` : 'nodes:-'
        const scrStr = g.scroll
            ? `scroll(lay#${g.scroll.layoutCount} rec:${g.scroll.recalcStyleMs}ms lay:${g.scroll.layoutMs}ms avg/p95/max:${g.scroll.avgFrameMs}/${g.scroll.p95FrameMs}/${g.scroll.maxFrameMs}ms)`
            : 'scroll(n/a)'
        const clkStr = g.cardClick?.dialogOpened
            ? `click(r1:${g.cardClick.tRaf1Ms}ms r2:${g.cardClick.tRaf2Ms}ms rec:${g.cardClick.recalcStyleMs}ms lay:${g.cardClick.layoutMs}ms)`
            : 'click(-)'

        log(`${mark} ${preset.padEnd(12)} [${mode.padEnd(5)}→${String(record.actualMode).padEnd(5)}] ${bfStr} | ${domStr} | ${scrStr} | ${clkStr}`)
        for (const w of warnings) log(`    ! ${w}`)
        for (const f of failures) log(`    ✗ ${f}`)
    }
}

await cleanup()

const summary = {
    presetsAudited: PRESETS.length,
    runs: results.length,
    passed: results.filter(r => r.failures.length === 0).length,
    failed: results.filter(r => r.failures.length > 0).length,
    totalFailures,
    totalWarnings,
}

if (JSON_MODE) {
    console.log(JSON.stringify({
        timestamp: new Date().toISOString(),
        presets: PRESETS,
        thresholds: THRESHOLDS,
        summary,
        results,
    }, null, 2))
} else {
    log('')
    log(totalFailures
        ? `✗ 性能验收未通过：${summary.failed}/${summary.runs} 组存在硬闸失败（共 ${totalFailures} 项失败，${totalWarnings} 项预警）`
        : `✓ 性能验收全部通过：${summary.runs}/${summary.runs} 组满足所有硬性指标（${totalWarnings} 项预警）`)
}

process.exit(totalFailures ? 1 : 0)
