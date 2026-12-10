import type { ShopState } from '../../domain/ownshop/OwnShop';

/** What the prototype keeps: the shop, and whether the pretend admin is signed in. */
export interface ShopPrototypeSave {
  shop: ShopState;
  admin: boolean;
}

/**
 * Keeps the shop prototype in this browser's localStorage (the real shop uses Supabase). Falls
 * back to memory when storage is blocked.
 */
export class LocalShopStore {
  private memory: ShopPrototypeSave | null = null;

  constructor(private readonly key = 'shop-prototype-v1') {}

  load(): ShopPrototypeSave | null {
    try {
      const raw = localStorage.getItem(this.key);
      if (raw) return JSON.parse(raw) as ShopPrototypeSave;
    } catch {
      // Storage blocked or corrupt: use memory.
    }
    return this.memory;
  }

  save(data: ShopPrototypeSave): void {
    this.memory = data;
    try {
      localStorage.setItem(this.key, JSON.stringify(data));
    } catch {
      // Memory only.
    }
  }

  clear(): void {
    this.memory = null;
    try {
      localStorage.removeItem(this.key);
    } catch {
      // Nothing to clear.
    }
  }
}
