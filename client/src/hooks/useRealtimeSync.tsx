import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { realtimeClient } from '../lib/realtime';
import { useAuthStore } from '../stores/authStore';

// Real-time events carry only "data changed" metadata; receiving one marks the
// affected query prefixes stale so the UI re-fetches the authoritative data
// from the backend through the normal RBAC-enforced API.
const KEYS_ON_SALE = ['sales', 'reports', 'products', 'inventory', 'notifications'];
const KEYS_ON_INVENTORY = ['products', 'inventory', 'reports', 'notifications'];
const KEYS_ON_PRODUCT = ['products', 'categories', 'brands', 'suppliers', 'inventory'];
const KEYS_ON_RETURN = ['sales', 'inventory', 'reports', 'products'];
const KEYS_ON_PURCHASE = ['purchases', 'inventory', 'reports'];
const KEYS_ON_CONNECT = [
  'sales',
  'reports',
  'products',
  'inventory',
  'notifications',
  'categories',
  'brands',
  'suppliers',
  'purchases',
];

function useRealtimeSync(): void {
  const queryClient = useQueryClient();
  const token = useAuthStore((s) => s.token);

  useEffect(() => {
    if (!token) {
      realtimeClient.stop();
      return;
    }

    const invalidate = (keys: string[]) => {
      for (const key of keys) {
        queryClient.invalidateQueries({ queryKey: [key] }).catch(() => {});
      }
    };

    const offSale = realtimeClient.on('sale', () => invalidate(KEYS_ON_SALE));
    const offInventory = realtimeClient.on('inventory', () => invalidate(KEYS_ON_INVENTORY));
    const offProduct = realtimeClient.on('product', () => invalidate(KEYS_ON_PRODUCT));
    const offReturn = realtimeClient.on('return', () => invalidate(KEYS_ON_RETURN));
    const offPurchase = realtimeClient.on('purchase', () => invalidate(KEYS_ON_PURCHASE));

    // Full resync whenever the channel connects or reconnects so the UI always
    // matches the database after a drop.
    const offStatus = realtimeClient.onStatus((status) => {
      if (status === 'connected') invalidate(KEYS_ON_CONNECT);
    });

    realtimeClient.start();

    return () => {
      offSale();
      offInventory();
      offProduct();
      offReturn();
      offPurchase();
      offStatus();
      realtimeClient.stop();
    };
  }, [queryClient, token]);
}

export function RealtimeSync() {
  useRealtimeSync();
  return null;
}
