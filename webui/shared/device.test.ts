import assert from 'node:assert/strict'
import {isMobileDevice} from './device.ts'

const desktopMM = () => ({matches: false})
const mobileMM = () => ({matches: true})

// Windows / macOS / Linux PC（即便视口缩小或浏览器缩放也必须保持 PC 布局）
assert.equal(isMobileDevice({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
    platform: 'Win32',
    maxTouchPoints: 0,
    userAgentData: {mobile: false},
    matchMedia: desktopMM,
}), false)

assert.equal(isMobileDevice({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15',
    platform: 'MacIntel',
    maxTouchPoints: 0,
    matchMedia: desktopMM,
}), false)

// 触屏 Windows 笔记本（主指针仍是鼠标/触控板，不切移动端）
assert.equal(isMobileDevice({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
    platform: 'Win32',
    maxTouchPoints: 10,
    userAgentData: {mobile: false},
    matchMedia: desktopMM,
}), false)

// iPhone / Android / HarmonyOS / iPadOS
assert.equal(isMobileDevice({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',
    platform: 'iPhone',
    maxTouchPoints: 5,
    matchMedia: mobileMM,
}), true)

assert.equal(isMobileDevice({
    userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36',
    platform: 'Linux armv8l',
    maxTouchPoints: 5,
    userAgentData: {mobile: true},
    matchMedia: mobileMM,
}), true)

assert.equal(isMobileDevice({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15',
    platform: 'MacIntel',
    maxTouchPoints: 5,
    matchMedia: mobileMM,
}), true)

// 无头移动端模拟（CDP Emulation 开启 touch + mobile，pointer:coarse & hover:none）
assert.equal(isMobileDevice({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) HeadlessChrome/131.0.0.0 Safari/537.36',
    platform: 'Win32',
    maxTouchPoints: 5,
    matchMedia: mobileMM,
}), true)

console.log('✓ device.test.ts 全过')
