import Image from 'next/image';
import css from './LiqPayLogo.module.css';

export default function LiqPayLogo() {
  return (
    <span className={css.badge}>
      <Image className={css.light} src="/payments/liqpay-light.svg" width={100} height={21} alt="LiqPay" unoptimized />
      <Image className={css.dark} src="/payments/liqpay-dark.svg" width={100} height={21} alt="LiqPay" unoptimized />
    </span>
  );
}
