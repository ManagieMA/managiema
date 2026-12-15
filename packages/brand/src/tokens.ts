import tokenSource from '../tokens.json'

export const brand = tokenSource

export type BrandTokens = typeof brand
export type BrandColorName = keyof BrandTokens['colors']

export const colors = brand.colors
export const radius = brand.radius
export const shadow = brand.shadow
export const ease = brand.ease
export const duration = brand.duration
export const spacing = brand.spacing
