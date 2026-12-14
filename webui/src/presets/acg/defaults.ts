import type {ThemeDefinition} from 'vuetify'
import './preset.css'

/**
 * 二次元（ACG）预设配色与组件默认值。
 *
 * 色彩基调：清透天空靛蓝 + 高透磨砂玻璃。
 * 浅色模式下呈现清亮通透的冰玻质感；深色模式下呈现静谧深空玻璃与柔和微光高光边。
 */
export const light: ThemeDefinition = {
    dark: false,
    colors: {
        background: '#eef2ff',
        surface: '#ffffff',
        'surface-variant': '#e5ecfa',
        primary: '#4668e6',
        secondary: '#5b6789',
        success: '#1e8e5a',
        warning: '#b86e00',
        error: '#d63348',
        info: '#2b7de9',
    },
}

export const dark: ThemeDefinition = {
    dark: true,
    colors: {
        background: '#0b101c',
        surface: '#131b2c',
        'surface-variant': '#1d2840',
        primary: '#7ea6ff',
        secondary: '#9aaad0',
        success: '#4fd196',
        warning: '#f2be5c',
        error: '#ff7a85',
        info: '#6cb6ff',
        'on-primary': '#0c1c45',
        'on-success': '#0c3522',
        'on-warning': '#422c04',
        'on-info': '#082545',
    },
}

export const defaults = {
    /* 表单控件统一走 solo-filled + flat；圆角完全由 preset.css 的 14px / 10px / 6px 三级圆角体系控制，
       不在此处注入 rounded-* 工具类（带 !important），避免胶囊/圆角冲突。 */
    VTextField: {variant: 'solo-filled' as const, density: 'comfortable' as const, hideDetails: 'auto' as const, flat: true},
    VCombobox: {variant: 'solo-filled' as const, density: 'comfortable' as const, hideDetails: 'auto' as const, flat: true},
    VFileInput: {variant: 'solo-filled' as const, density: 'comfortable' as const, hideDetails: 'auto' as const, flat: true},
    VSelect: {variant: 'solo-filled' as const, density: 'comfortable' as const, hideDetails: 'auto' as const, flat: true},
    VTextarea: {variant: 'solo-filled' as const, density: 'comfortable' as const, hideDetails: 'auto' as const, flat: true},
    VNumberInput: {variant: 'solo-filled' as const, density: 'comfortable' as const, hideDetails: 'auto' as const, flat: true},
    VBtn: {variant: 'flat' as const},
    VTab: {},
}
