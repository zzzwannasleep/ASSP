import type {ThemeDefinition} from 'vuetify'

/** M3 基线配色（Material Theme Builder 的默认种子 #6750A4） */
export const light: ThemeDefinition = {
    dark: false,
    colors: {
        background: '#fef7ff', surface: '#fffbfe', 'surface-variant': '#e7e0ec',
        primary: '#6750a4', secondary: '#625b71', success: '#386a20',
        warning: '#7d5260', error: '#b3261e', info: '#49454f',
    },
}

export const dark: ThemeDefinition = {
    dark: true,
    colors: {
        background: '#1c1b1f', surface: '#211f26', 'surface-variant': '#49454f',
        primary: '#d0bcff', secondary: '#ccc2dc', success: '#b7f397',
        warning: '#efb8c8', error: '#f2b8b5', info: '#cac4d0',
    },
}

export const defaults = {
    /* M3 圆角 tonal 容器输入控件，与药丸按钮和大圆角卡片保持一致 */
    VTextField: {variant: 'solo-filled' as const, flat: true, rounded: 'lg' as const, density: 'comfortable' as const, hideDetails: 'auto' as const},
    /* VCombobox / VFileInput 跟着 VTextField 走，保证筛选栏、设置页、弹窗里的输入形态统一。 */
    VCombobox: {variant: 'solo-filled' as const, flat: true, rounded: 'lg' as const, density: 'comfortable' as const, hideDetails: 'auto' as const},
    VFileInput: {variant: 'solo-filled' as const, flat: true, rounded: 'lg' as const, density: 'comfortable' as const, hideDetails: 'auto' as const},
    VSelect: {variant: 'solo-filled' as const, flat: true, rounded: 'lg' as const, density: 'comfortable' as const, hideDetails: 'auto' as const},
    VTextarea: {variant: 'solo-filled' as const, flat: true, rounded: 'lg' as const, density: 'comfortable' as const, hideDetails: 'auto' as const},
    VNumberInput: {variant: 'solo-filled' as const, flat: true, rounded: 'lg' as const, density: 'comfortable' as const, hideDetails: 'auto' as const},
    VBtn: {variant: 'flat' as const, rounded: 'pill'},
    VTab: {rounded: 'pill' as const},
    VCard: {rounded: 'xl', flat: true},
    VChip: {rounded: 'md'},
}
