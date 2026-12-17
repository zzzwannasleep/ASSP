import type {ThemeDefinition} from 'vuetify'

/** Nintendo 2001 配色：长春花蓝金属底 + 斜切白/铂金面板 + 任天堂红 #e60012 + 信号橙 #f68d1f */
export const light: ThemeDefinition = {
    dark: false,
    colors: {
        background: '#7a8aba', surface: '#ffffff', 'surface-variant': '#dedede',
        primary: '#e60012', secondary: '#3d4f97', success: '#206479',
        warning: '#f68d1f', error: '#e60012', info: '#3d4f97',
        'on-primary': '#ffffff',
    },
}

export const dark: ThemeDefinition = {
    dark: true,
    colors: {
        background: '#171a24', surface: '#21242e', 'surface-variant': '#2c3246',
        primary: '#ff3342', secondary: '#8ba1d4', success: '#3db8cc',
        warning: '#f68d1f', error: '#ff4d5a', info: '#9fbee7',
        'on-primary': '#ffffff',
    },
}

export const defaults = {
    VTextField: {variant: 'outlined' as const, density: 'compact' as const, rounded: 'sm' as const, hideDetails: 'auto' as const},
    VCombobox: {variant: 'outlined' as const, density: 'compact' as const, rounded: 'sm' as const, hideDetails: 'auto' as const},
    VFileInput: {variant: 'outlined' as const, density: 'compact' as const, rounded: 'sm' as const, hideDetails: 'auto' as const},
    VSelect: {variant: 'outlined' as const, density: 'compact' as const, rounded: 'sm' as const, hideDetails: 'auto' as const},
    VTextarea: {variant: 'outlined' as const, density: 'compact' as const, rounded: 'sm' as const, hideDetails: 'auto' as const},
    VNumberInput: {variant: 'outlined' as const, density: 'compact' as const, rounded: 'sm' as const, hideDetails: 'auto' as const},
    VBtn: {variant: 'flat' as const, rounded: 'sm' as const},
    VCard: {rounded: 'sm' as const, flat: true},
    VChip: {rounded: 'sm' as const},
}
