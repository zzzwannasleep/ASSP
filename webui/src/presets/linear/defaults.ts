import type {ThemeDefinition} from 'vuetify'

/** Linear 配色：极深黑 #010102 画布 + 炭灰面板 #0f1011 + 唯一主色薰衣草紫 #5e6ad2 */
export const light: ThemeDefinition = {
    dark: false,
    colors: {
        background: '#ffffff', surface: '#f6f7f7', 'surface-variant': '#eceeef',
        primary: '#5e6ad2', secondary: '#62666d', success: '#27a644',
        warning: '#d97706', error: '#dc2626', info: '#5e6ad2',
    },
}

export const dark: ThemeDefinition = {
    dark: true,
    colors: {
        background: '#010102', surface: '#0f1011', 'surface-variant': '#18191a',
        primary: '#5e6ad2', secondary: '#8a8f98', success: '#27a644',
        warning: '#f2994a', error: '#eb5757', info: '#7a7fad',
        'on-primary': '#ffffff',
    },
}

export const defaults = {
    VTextField: {variant: 'outlined' as const, density: 'compact' as const, rounded: 'md' as const, hideDetails: 'auto' as const},
    VCombobox: {variant: 'outlined' as const, density: 'compact' as const, rounded: 'md' as const, hideDetails: 'auto' as const},
    VFileInput: {variant: 'outlined' as const, density: 'compact' as const, rounded: 'md' as const, hideDetails: 'auto' as const},
    VSelect: {variant: 'outlined' as const, density: 'compact' as const, rounded: 'md' as const, hideDetails: 'auto' as const},
    VTextarea: {variant: 'outlined' as const, density: 'compact' as const, rounded: 'md' as const, hideDetails: 'auto' as const},
    VNumberInput: {variant: 'outlined' as const, density: 'compact' as const, rounded: 'md' as const, hideDetails: 'auto' as const},
    VBtn: {variant: 'flat' as const, rounded: 'md' as const},
    VCard: {rounded: 'lg' as const, flat: true},
    VChip: {rounded: 'sm' as const},
}
