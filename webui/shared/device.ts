/**
 * 移动端 / PC 端设备判定。
 *
 * 为什么不能只看窗口宽度（Vuetify 默认 mobileBreakpoint: 'lg' = 1280px）：
 * PC 上开启 Windows 125%/150% DPI 缩放、浏览器放大页面（Ctrl + '+'）或半屏分屏时，
 * window.innerWidth 很容易跌破 1280px，整套界面就会突然切进移动端底部导航和全屏弹窗，
 * 桌面体验割裂。
 *
 * 判定顺序：
 *  1. Client Hints `navigator.userAgentData.mobile` 明确为 true → 移动端
 *  2. User-Agent 命中常见移动设备标识（Android / iPhone / iPod / iPad / HarmonyOS / Mobile …）→ 移动端
 *  3. iPadOS 13+ 桌面模式伪装成 MacIntel 但带多点触控 → 移动端
 *  4. 纯触屏无悬停设备（`(pointer: coarse) and (hover: none)`），同时覆盖无头移动端模拟体检，
 *     而带鼠标/触控板的 PC（含触屏笔记本）主指针为 fine + hover，不会误判。
 *  其余一律按 PC 端布局处理，无论页面缩放多少倍都不会跳成移动端界面。
 */

const MOBILE_UA_RE = /Android|webOS|iPhone|iPod|iPad|BlackBerry|IEMobile|Opera Mini|HarmonyOS|Mobi/i

export interface DeviceEnv {
    userAgent?: string
    platform?: string
    maxTouchPoints?: number
    userAgentData?: {mobile?: boolean}
    matchMedia?: (query: string) => {matches: boolean}
}

export function isMobileDevice(env?: DeviceEnv): boolean {
    const nav = env ?? (typeof navigator !== 'undefined'
        ? (navigator as unknown as DeviceEnv)
        : undefined)
    if (!nav) return false

    if (nav.userAgentData?.mobile === true) return true

    const ua = nav.userAgent || ''
    if (MOBILE_UA_RE.test(ua)) return true

    // iPadOS 13+ Safari 默认上报 Macintosh UA，靠多点触控识别
    if (nav.platform === 'MacIntel' && (nav.maxTouchPoints ?? 0) > 1) return true

    const mm = env?.matchMedia ?? (typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia.bind(window)
        : undefined)
    if (mm && mm('(pointer: coarse) and (hover: none)').matches) return true

    return false
}
