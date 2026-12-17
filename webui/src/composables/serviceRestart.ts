import {setToken, toApiUrl, type Result} from '@shared/http'

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

/**
 * 静默探测后端存活状态，并读取当前进程实例标识（ani-rss 4.0.7 起 GET /api/ping 的 data 为实例 ID）。
 */
export async function probePing(timeoutMs = 3000): Promise<{ok: boolean; instanceId: string}> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
        const res = await fetch(toApiUrl('api/ping', {_: String(Date.now())}), {
            method: 'GET',
            cache: 'no-store',
            signal: controller.signal,
        })
        if (!res.ok) return {ok: false, instanceId: ''}
        const json = await res.json() as Partial<Result<unknown>>
        const ok = typeof json?.code === 'number' && json.code >= 200 && json.code < 300
        const instanceId = typeof json?.data === 'string' ? json.data : ''
        return {ok, instanceId}
    } catch {
        return {ok: false, instanceId: ''}
    } finally {
        clearTimeout(timer)
    }
}

export interface WaitForRestartOptions {
    previousInstanceId?: string
    initialDelayMs?: number
    intervalMs?: number
    timeoutMs?: number
    clearAuth?: boolean
    onRecovered?: () => void
    onTimeout?: () => void
}

/**
 * 轮询 /api/ping 等待后端重启就绪并自动刷新页面。
 *
 * 判定重启完成条件（满足其一）：
 * 1. 新响应返回了与重启前不同的 instanceId（避免命中延迟 3 秒退出的旧进程）；
 * 2. 兼容无 instanceId 的旧版后端：观察到服务断开后再次恢复响应 200。
 */
export async function waitForRestart(options: WaitForRestartOptions = {}): Promise<boolean> {
    const {
        previousInstanceId = '',
        initialDelayMs = 2000,
        intervalMs = 1500,
        timeoutMs = 120000,
        clearAuth = true,
        onRecovered,
        onTimeout,
    } = options

    const deadline = Date.now() + timeoutMs
    let sawDisconnect = false

    await sleep(initialDelayMs)

    while (Date.now() < deadline) {
        const {ok, instanceId} = await probePing()
        if (!ok) {
            sawDisconnect = true
        } else {
            const isNewInstance = Boolean(previousInstanceId && instanceId && instanceId !== previousInstanceId)
            const recoveredAfterDown = sawDisconnect && (!previousInstanceId || !instanceId || instanceId !== previousInstanceId)
            if (isNewInstance || recoveredAfterDown) {
                if (clearAuth) setToken('')
                onRecovered?.()
                await sleep(300)
                location.reload()
                return true
            }
        }
        await sleep(intervalMs)
    }

    onTimeout?.()
    return false
}

export interface RunAndWaitOptions extends Omit<WaitForRestartOptions, 'previousInstanceId'> {
    shouldWait?: (res: Result<void>) => boolean
    onStarted?: (message: string) => void
    onRejected?: (message: string) => void
}

/**
 * 执行会触发服务端重启的操作（如重启服务、执行程序更新），并在新实例恢复后自动刷新页面。
 */
export async function runAndWaitForRestart(
    action: () => Promise<Result<void>>,
    options: RunAndWaitOptions = {},
): Promise<boolean> {
    const {shouldWait = () => true, onStarted, onRejected, ...waitOptions} = options
    const {ok, instanceId: previousInstanceId} = await probePing(2000)
    const res = await action()
    if (!shouldWait(res)) {
        onRejected?.(res.message || '操作失败')
        return false
    }
    onStarted?.(res.message || '')
    return await waitForRestart({
        previousInstanceId: ok ? previousInstanceId : '',
        ...waitOptions,
    })
}
