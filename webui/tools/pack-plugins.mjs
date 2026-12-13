/**
 * 将已构建好的十一款 WebUI（及内置 webplayer）打包为 ani-rss 4.0 标准插件 JAR。
 *
 *   node --experimental-strip-types tools/pack-plugins.mjs --player ../../webplayer/dist
 *   node --experimental-strip-types tools/pack-plugins.mjs --only acg,vue --no-player
 *   node --experimental-strip-types tools/pack-plugins.mjs --player ../../webplayer/dist --source-out ../../ani-rss-plugin-source/plugins.json
 *
 * ani-rss 4.0（PluginService.java / WebMvcConfig.java）对 WebUI 插件的约定：
 *   1. 文件名以 .jar 结尾，置于 {configDir}/plugins/ 目录
 *   2. 根目录包含 plugin.json（含 id / name / author / description / owner / repo / version / filename / minVersion / type / homepage / tags）
 *   3. 前端静态资源放在 META-INF/resources/ 下（启动时优先于内置 classpath:/META-INF/resources/ 挂载）
 *
 * 本脚本使用 Node 内置 node:zlib 直接写出标准 ZIP/JAR，不依赖外部 zip/jar/mvn 工具，
 * Windows / Linux / macOS 与 GitHub Actions 行为完全一致，且确保所有条目路径使用 POSIX '/'。
 */
import {createHash} from 'node:crypto'
import {existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync} from 'node:fs'
import {dirname, posix, relative, resolve} from 'node:path'
import {crc32, deflateRawSync} from 'node:zlib'
import {PRESET_IDS} from '../src/presets/ids.ts'

const root = resolve(import.meta.dirname, '..')
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'))

const argv = process.argv.slice(2)
function opt(name, fallback = '') {
    const i = argv.indexOf(name)
    return i >= 0 && i + 1 < argv.length ? argv[i + 1] : fallback
}
const hasFlag = name => argv.includes(name)

const onlyArg = opt('--only')
const targets = onlyArg ? onlyArg.split(',').map(s => s.trim()).filter(Boolean) : [...PRESET_IDS]
for (const t of targets) {
    if (!PRESET_IDS.includes(t)) {
        console.error(`未知预设 ${t}，可选：${PRESET_IDS.join(' / ')}`)
        process.exit(1)
    }
}

const version = opt('--version', pkg.version)
const owner = opt('--owner', 'zzzwannasleep')
const author = opt('--author', owner)
const repo = opt('--repo', 'ASSP')
const minVersion = opt('--min-version', '4.0.0')
const homepage = opt('--homepage', `https://github.com/${owner}/${repo}`)
const tags = ['WEBUI', 'CSS', 'JAR']
const outDir = resolve(process.cwd(), opt('--out', resolve(root, 'dist-plugins')))
const distRoot = resolve(process.cwd(), opt('--dist', resolve(root, 'dist')))
const noPlayer = hasFlag('--no-player')
const sourceOut = opt('--source-out')

const playerCandidates = [
    opt('--player'),
    resolve(root, '../../webplayer/dist'),
    resolve(root, '../webplayer/dist'),
].filter(Boolean)
const playerDir = noPlayer ? '' : (playerCandidates.find(p => existsSync(resolve(p, 'play.html'))) || '')

if (!noPlayer && !playerDir) {
    console.error('找不到 webplayer 构建产物（缺少 play.html）。请传入 --player <webplayer/dist 路径>，或加 --no-player 跳过。')
    process.exit(1)
}

/** 从 src/presets/<id>/meta.ts 抽出展示名与简介，保持单一真源 */
function readPresetMeta(id) {
    const text = readFileSync(resolve(root, 'src/presets', id, 'meta.ts'), 'utf8')
    const pick = field => {
        const m = text.match(new RegExp(`\\b${field}:\\s*'([^']*)'`))
        return m ? m[1] : ''
    }
    const name = pick('name') || id
    const tagline = pick('tagline') || `${name} 风格替代 WebUI`
    return {name, tagline}
}

/** 递归收集目录下所有文件，返回 {relPath(POSIX), absPath} */
function collectFiles(dir, base = dir) {
    const out = []
    for (const entry of readdirSync(dir, {withFileTypes: true}).sort((a, b) => a.name.localeCompare(b.name))) {
        const abs = resolve(dir, entry.name)
        if (entry.isDirectory()) {
            out.push(...collectFiles(abs, base))
        } else if (entry.isFile()) {
            const rel = relative(base, abs).split(/[/\\]/).join('/')
            out.push({rel, abs})
        }
    }
    return out
}

const STORE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.woff2', '.ico', '.mp4', '.gz', '.br', '.zip'])

/** 构造固定 DOS 时间戳（让同输入产物可复现） */
function dosDateTime(date = new Date()) {
    const year = Math.max(1980, date.getFullYear())
    const dosTime = ((date.getHours() & 0x1f) << 11) | ((date.getMinutes() & 0x3f) << 5) | ((date.getSeconds() >> 1) & 0x1f)
    const dosDate = (((year - 1980) & 0x7f) << 9) | (((date.getMonth() + 1) & 0x0f) << 5) | (date.getDate() & 0x1f)
    return {dosTime, dosDate}
}

/**
 * 极简标准 ZIP/JAR 打包器（DEFLATE + UTF-8 文件名标记 0x0800）
 * @param {Array<{name: string, data: Buffer}>} entries
 */
function buildZip(entries) {
    const {dosTime, dosDate} = dosDateTime()
    const localParts = []
    const centralParts = []
    let offset = 0

    for (const entry of entries) {
        const nameBuf = Buffer.from(entry.name, 'utf8')
        const raw = entry.data
        const ext = posix.extname(entry.name).toLowerCase()
        const shouldStore = raw.length === 0 || STORE_EXTS.has(ext)
        const deflated = shouldStore ? raw : deflateRawSync(raw, {level: 6})
        const useStore = shouldStore || deflated.length >= raw.length
        const body = useStore ? raw : deflated
        const method = useStore ? 0 : 8
        const crc = crc32(raw) >>> 0

        const localHeader = Buffer.alloc(30)
        localHeader.writeUInt32LE(0x04034b50, 0)      // Local file header signature
        localHeader.writeUInt16LE(20, 4)              // Version needed to extract (2.0)
        localHeader.writeUInt16LE(0x0800, 6)          // General purpose bit flag (UTF-8)
        localHeader.writeUInt16LE(method, 8)          // Compression method
        localHeader.writeUInt16LE(dosTime, 10)
        localHeader.writeUInt16LE(dosDate, 12)
        localHeader.writeUInt32LE(crc, 14)
        localHeader.writeUInt32LE(body.length, 18)
        localHeader.writeUInt32LE(raw.length, 22)
        localHeader.writeUInt16LE(nameBuf.length, 26)
        localHeader.writeUInt16LE(0, 28)              // Extra field length

        localParts.push(localHeader, nameBuf, body)

        const centralHeader = Buffer.alloc(46)
        centralHeader.writeUInt32LE(0x02014b50, 0)    // Central directory header signature
        centralHeader.writeUInt16LE(20, 4)            // Version made by
        centralHeader.writeUInt16LE(20, 6)            // Version needed
        centralHeader.writeUInt16LE(0x0800, 8)        // UTF-8 flag
        centralHeader.writeUInt16LE(method, 10)
        centralHeader.writeUInt16LE(dosTime, 12)
        centralHeader.writeUInt16LE(dosDate, 14)
        centralHeader.writeUInt32LE(crc, 16)
        centralHeader.writeUInt32LE(body.length, 20)
        centralHeader.writeUInt32LE(raw.length, 24)
        centralHeader.writeUInt16LE(nameBuf.length, 28)
        centralHeader.writeUInt16LE(0, 30)            // Extra length
        centralHeader.writeUInt16LE(0, 32)            // Comment length
        centralHeader.writeUInt16LE(0, 34)            // Disk number start
        centralHeader.writeUInt16LE(0, 36)            // Internal file attrs
        centralHeader.writeUInt32LE(0, 38)            // External file attrs
        centralHeader.writeUInt32LE(offset, 42)       // Relative offset of local header

        centralParts.push(centralHeader, nameBuf)
        offset += localHeader.length + nameBuf.length + body.length
    }

    const centralBuf = Buffer.concat(centralParts)
    const eocd = Buffer.alloc(22)
    eocd.writeUInt32LE(0x06054b50, 0)                 // End of central dir signature
    eocd.writeUInt16LE(0, 4)                          // Disk number
    eocd.writeUInt16LE(0, 6)                          // Start disk
    eocd.writeUInt16LE(entries.length, 8)             // Entries on this disk
    eocd.writeUInt16LE(entries.length, 10)            // Total entries
    eocd.writeUInt32LE(centralBuf.length, 12)         // Size of central directory
    eocd.writeUInt32LE(offset, 16)                    // Offset of central directory
    eocd.writeUInt16LE(0, 20)                         // Comment length

    return Buffer.concat([...localParts, centralBuf, eocd])
}

mkdirSync(outDir, {recursive: true})

const playerFiles = playerDir ? collectFiles(playerDir) : []
const manifestEntries = []
const checksumLines = []

for (const id of targets) {
    const distDir = resolve(distRoot, id)
    if (!existsSync(resolve(distDir, 'index.html'))) {
        console.error(`缺少构建产物 ${distDir}/index.html，请先运行 pnpm run build:all`)
        process.exit(1)
    }

    const meta = readPresetMeta(id)
    const pluginId = `ani-rss-plugin-webui-${id}`
    const filename = `${pluginId}.jar`
    const pluginMeta = {
        id: pluginId,
        name: `${meta.name} WebUI`,
        author,
        description: `${meta.tagline}（适配 ani-rss 4.0 插件系统${playerDir ? '，内置 webplayer' : ''}）`,
        owner,
        repo,
        version,
        filename,
        minVersion,
        type: 'webui',
        homepage,
        tags,
    }

    const manifestMf = [
        'Manifest-Version: 1.0',
        'Created-By: ani-rss-themes pack-plugins',
        `Implementation-Title: ${pluginId}`,
        `Implementation-Version: ${version}`,
        '',
    ].join('\r\n')

    const entries = [
        {name: 'META-INF/MANIFEST.MF', data: Buffer.from(manifestMf, 'utf8')},
        {name: 'plugin.json', data: Buffer.from(JSON.stringify(pluginMeta, null, 2) + '\n', 'utf8')},
    ]

    for (const f of collectFiles(distDir)) {
        entries.push({
            name: `META-INF/resources/${f.rel}`,
            data: readFileSync(f.abs),
        })
    }

    for (const f of playerFiles) {
        entries.push({
            name: `META-INF/resources/player/${f.rel}`,
            data: readFileSync(f.abs),
        })
    }

    const jarBuf = buildZip(entries)
    const jarPath = resolve(outDir, filename)
    writeFileSync(jarPath, jarBuf)

    const sha256 = createHash('sha256').update(jarBuf).digest('hex')
    checksumLines.push(`${sha256}  ${filename}`)
    manifestEntries.push(pluginMeta)

    const mb = (statSync(jarPath).size / 1024 / 1024).toFixed(2)
    console.log(`✓ ${filename}  (${mb} MB, ${entries.length} entries)`)
}

writeFileSync(resolve(outDir, 'checksums-jar.txt'), checksumLines.join('\n') + '\n', 'utf8')
writeFileSync(resolve(outDir, 'plugins-manifest.json'), JSON.stringify(manifestEntries, null, 2) + '\n', 'utf8')

if (sourceOut) {
    const sourcePath = resolve(process.cwd(), sourceOut)
    let sourceData = {tags: [], plugins: []}
    if (existsSync(sourcePath)) {
        sourceData = JSON.parse(readFileSync(sourcePath, 'utf8'))
    }
    const tagSet = new Set(Array.isArray(sourceData.tags) ? sourceData.tags : [])
    for (const t of tags) tagSet.add(t)

    const generatedIds = new Set(manifestEntries.map(p => p.id))
    const preserved = (Array.isArray(sourceData.plugins) ? sourceData.plugins : [])
        .filter(p => !generatedIds.has(p?.id))

    const merged = {
        tags: [...tagSet],
        plugins: [...preserved, ...manifestEntries],
    }
    mkdirSync(dirname(sourcePath), {recursive: true})
    writeFileSync(sourcePath, JSON.stringify(merged, null, 2) + '\n', 'utf8')
    console.log(`✓ 已更新插件源清单：${sourcePath}（共 ${merged.plugins.length} 个插件）`)
}

console.log(`\n✓ 共打包 ${targets.length} 个 WebUI 插件 JAR -> ${outDir}`)
