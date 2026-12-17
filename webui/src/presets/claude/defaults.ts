import type {ThemeDefinition} from 'vuetify'

/** Claude 配色：奶油纸感 #faf9f5 + 暖羊皮纸 #f5f0e8 + 暖陶红 #cc785c */
export const light: ThemeDefinition = {
    dark: false,
    colors: {
        background: '#faf9f5', surface: '#f5f0e8', 'surface-variant': '#efe9de',
        primary: '#cc785c', secondary: '#6c6a64', success: '#3d7a5a',
        warning: '#b8762c', error: '#c44536', info: '#5b6f82',
        'on-primary': '#ffffff',
    },
}

export const dark: ThemeDefinition = {
    dark: true,
    colors: {
        background: '#181715', surface: '#252320', 'surface-variant': '#2f2c28',
        primary: '#d98a6c', secondary: '#a09d96', success: '#6ab08a',
        warning: '#e0a558', error: '#e07265', info: '#8ba4bd',
        'on-primary': '#181715',
    },
}

export const defaults = {
    VTextField: {variant: 'outlined' as const, density: 'comfortable' as const, rounded: 'lg' as const, hideDetails: 'auto' as const},
    VCombobox: {variant: 'outlined' as const, density: 'comfortable' as const, rounded: 'lg' as const, hideDetails: 'auto' as const},
    VFileInput: {variant: 'outlined' as const, density: 'comfortable' as const, rounded: 'lg' as const, hideDetails: 'auto' as const},
    VSelect: {variant: 'outlined' as const, density: 'comfortable' as const, rounded: 'lg' as const, hideDetails: 'auto' as const},
    VTextarea: {variant: 'outlined' as const, density: 'comfortable' as const, rounded: 'lg' as const, hideDetails: 'auto' as const},
    VNumberInput: {variant: 'outlined' as const, density: 'comfortable' as const, rounded: 'lg' as const, hideDetails: 'auto' as const},
    VBtn: {variant: 'flat' as const, rounded: 'pill' as const},
    VCard: {rounded: 'lg' as const, flat: true},
    VChip: {rounded: 'pill' as const},
}
