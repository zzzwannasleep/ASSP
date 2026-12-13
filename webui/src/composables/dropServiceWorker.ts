/**
 * 卸载当前源注册的 Service Worker 并清理缓存。
 *
 * WebUI 插件安装、切换或卸载后重启服务，新页面对应的静态资源会整套变化；
 * 如果旧的 sw.js 仍留在浏览器里拦截请求，刷新时可能继续返回缓存里的旧 index.html。
 */
export async function dropServiceWorker(): Promise<void> {
    try {
        if ('serviceWorker' in navigator) {
            const regs = await navigator.serviceWorker.getRegistrations()
            await Promise.all(regs.map(r => r.unregister()))
        }
        if ('caches' in window) {
            const keys = await caches.keys()
            await Promise.all(keys.map(k => caches.delete(k)))
        }
    } catch {
        // 清理失败不应阻塞重启或刷新流程
    }
}
