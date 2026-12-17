import type {ThemeDefinition} from 'vuetify'

/** Apple 配色：羊皮灰 #f5f5f7 + 纯白瓷砖 / 纯黑 #000000 + 深灰瓷砖 + Action Blue #0066cc */
export const light: ThemeDefinition = {
    dark: false,
    colors: {
        background: '#f5f5f7', surface: '#ffffff', 'surface-variant': '#fafafc',
        primary: '#0066cc', secondary: '#6e6e73', success: '#248a3d',
        warning: '#c93400', error: '#d70015', info: '#0066cc',
        'on-primary': '#ffffff',
    },
}

export const dark: ThemeDefinition = {
    dark: true,
    colors: {
        background: '#000000', surface: '#1d1d1f', 'surface-variant': '#272729',
        primary: '#2997ff', secondary: '#a1a1a6', success: '#30d158',
        warning: '#ff9f0a', error: '#ff453a', info: '#2997ff',
        'on-primary': '#ffffff',
    },
}

export const defaults = {
    VTextField: {variant: 'solo-filled' as const, flat: true, rounded: 'lg' as const, density: 'comfortable' as const, hideDetails: 'auto' as const},
    VCombobox: {variant: 'solo-filled' as const, flat: true, rounded: 'lg' as const, density: 'comfortable' as const, hideDetails: 'auto' as const},
    VFileInput: {variant: 'solo-filled' as const, flat: true, rounded: 'lg' as const, density: 'comfortable' as const, hideDetails: 'auto' as const},
    VSelect: {variant: 'solo-filled' as const, flat: true, rounded: 'lg' as const, density: 'comfortable' as const, hideDetails: 'auto' as const},
    VTextarea: {variant: 'solo-filled' as const, flat: true, rounded: 'lg' as const, density: 'comfortable' as const, hideDetails: 'auto' as const},
    VNumberInput: {variant: 'solo-filled' as const, flat: true, rounded: 'lg' as const, density: 'comfortable' as const, hideDetails: 'auto' as const},
    VBtn: {variant: 'flat' as const, rounded: 'pill' as const},
    VCard: {rounded: 'xl' as const, flat: true},
    VChip: {rounded: 'pill' as const},
}
