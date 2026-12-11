// State lives in the browser's localStorage under one key. JSON has no
// Infinity, so non-perishable batches are stored with expires = null.

import { PRODUCTS } from './data'
import type { GameState } from './sim'

export const STORAGE_KEY = 'kiosk-to-chain:v1'

export function serialize(s: GameState): string {
  return JSON.stringify(s, (_k, v) => (v === Infinity ? null : v))
}

export function deserialize(raw: string): GameState | null {
  try {
    const s = JSON.parse(raw) as GameState
    if (s?.version !== 1 || !s.model || !s.inventory) return null
    for (const p of PRODUCTS) {
      for (const b of s.inventory[p.id] ?? []) if (b.expires === null) b.expires = Infinity
    }
    return s
  } catch {
    return null
  }
}

export function load(): GameState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? deserialize(raw) : null
  } catch {
    return null
  }
}

export function save(s: GameState): void {
  try {
    localStorage.setItem(STORAGE_KEY, serialize(s))
  } catch {
    /* private mode or full storage: the game still runs, it just won't persist */
  }
}

export function clear(): void {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    /* ignore */
  }
}
