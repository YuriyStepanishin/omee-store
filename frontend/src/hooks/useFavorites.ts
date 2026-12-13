'use client';
import { createContext, useContext, useMemo } from 'react';
import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query';
import {useAuthStore} from '@/store/auth';
import {http} from '@/services/http';
export const FavoritesContext = createContext<ReturnType<typeof useFavoriteIds> | null>(null);

export function useFavorites() {
  const favorites = useContext(FavoritesContext);
  if (!favorites) throw new Error('Missing favorites provider');
  return favorites;
}

export function useFavoriteIds() {
  const user=useAuthStore(state=>state.user);
  const query=useQuery({queryKey:['favorites',user?.id,'ids'],enabled:Boolean(user),queryFn:async()=>(await http.get<{ids:string[]}>('/account/favorites/ids')).data.ids});
  const { data, isPending, isError } = query;
  return useMemo(() => ({
    userId: user?.id,
    ids: new Set(user ? data : undefined),
    isPending, isError,
  }), [user?.id, data, isPending, isError]);
}

export function useFavoriteMutation(userId: string) {
  const client = useQueryClient();
  return useMutation({mutationFn:async({productId,saved}:{productId:string;saved:boolean})=>{
    if(saved)await http.delete(`/account/favorites/${productId}`);
    else await http.put(`/account/favorites/${productId}`);
  },onSuccess:async()=>{await client.invalidateQueries({queryKey:['favorites',userId]});}});
}
