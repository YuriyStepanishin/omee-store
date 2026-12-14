'use client';
import Image from 'next/image';
import { useQuery } from '@tanstack/react-query';
import { http } from '@/services/http';
import styles from './LiqPayLogo.module.css';

const marks = [
  ['card','visa','Visa',44,26],
  ['card','mastercard','Mastercard',44,26],
  ['apay','apple-pay','Apple Pay',41,26],
  // The original Google SVG includes its own clear space around the 400-unit mark.
  ['gpay','google-pay','Google Pay',71,48],
] as const;

type Options = {enabled:boolean; methods?:string[]};
export function usePaymentOptions(enabled = true) {
  return useQuery({
    queryKey: ['payment-options'], enabled, retry:false,
    queryFn: async () => (await http.get<Options>('/liqpay')).data,
  });
}

export function PaymentMarks({methods}:{methods?:readonly string[]}) {
  if (!methods?.length) return null;
  return <span className={styles.marks}>
    {marks.map(([method,file,label,width,height])=>methods.includes(method) &&
      <Image key={file} src={`/payments/${file}.svg`} alt={label} width={width} height={height} unoptimized />)}
  </span>;
}

export function ActivePaymentMarks() {
  const {data,isError}=usePaymentOptions();
  return data?.enabled && !isError ? <PaymentMarks methods={data.methods}/> : null;
}
