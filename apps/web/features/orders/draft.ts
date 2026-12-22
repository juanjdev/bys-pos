'use client';

import { newId } from '@bys/core';
import type { LineInput } from '@bys/core';

// The order being built, persisted locally so a reload or a brief network drop never loses it
// (plan step 6: "the draft is persisted locally"). One draft per station at a time, matching how
// a single cashier works: one order builder on screen.

export interface OrderDraft {
  orderId: string;
  roundId: string;
  type: 'takeaway' | 'dine_in';
  tableNumber: number | null;
  lines: LineInput[];
}

const STORAGE_KEY = 'bys-order-draft';

export function emptyDraft(): OrderDraft {
  return { orderId: newId(), roundId: newId(), type: 'takeaway', tableNumber: null, lines: [] };
}

export function loadDraft(): OrderDraft | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as OrderDraft;
  } catch {
    return null;
  }
}

export function saveDraft(draft: OrderDraft): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // localStorage can be unavailable (private mode, quota); the in-memory draft still works.
  }
}

export function clearDraft(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // see above
  }
}
