'use client';

import { useQuery } from '@tanstack/react-query';
import { useAuthStore } from '@/store/auth';
import { http } from '@/services/http';

type Tracking = { status: string; checkedAt: string };
type Props = { orderId: string; number: string; admin?: boolean };

export default function NovaTrackingStatus({ orderId, number, admin = false }: Props) {
  const userId = useAuthStore(state => state.user?.id);
  const base = admin ? '/admin/orders/' : '/account/orders/';
  const query = useQuery({
    queryKey: ['nova-tracking', admin, userId, orderId, number],
    queryFn: async ({ signal }) => (await http.get<Tracking>(
      base + encodeURIComponent(orderId) + '/nova/tracking', { signal }
    )).data,
    enabled: Boolean(userId) && /^\d{14}$/.test(number),
    retry: false,
    staleTime: 60_000,
    refetchInterval: 120_000,
  });
  if (!userId || !/^\d{14}$/.test(number)) return null;
  return <div>
    {query.data ? <p aria-live="polite">
      <strong>Статус Нової пошти:</strong> {query.data.status}
      {' · '}{new Date(query.data.checkedAt).toLocaleTimeString('uk-UA',{hour:'2-digit',minute:'2-digit'})}
    </p> : query.isPending ? <p role="status">Перевіряємо статус Нової пошти…</p> : null}
    {query.isError && <p role="status">Не вдалося отримати статус Нової пошти. Спробуйте ще раз або відкрийте трекінг перевізника.</p>}
    <button type="button" disabled={query.isFetching} onClick={() => void query.refetch()}>
      Оновити статус Нової пошти
    </button>
  </div>;
}

