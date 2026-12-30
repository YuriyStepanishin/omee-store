import {useId} from 'react';
import {BRAND} from '@/constants/brand';
import css from './BrandLogo.module.css';
export default function BrandLogo({className=''}:{className?:string}){
 const filterId=`brand-ink-${useId().replace(/[^a-zA-Z0-9_-]/g,'')}`;
 return <svg className={`${css.logo} ${className}`} viewBox="0 0 918 366" role="img" aria-label={BRAND.name} focusable="false">
  <defs>
   <filter id={filterId} colorInterpolationFilters="sRGB" x="0" y="0" width="100%" height="100%">
    <feFlood floodColor="currentColor" result="ink"/>
    <feComposite in="ink" in2="SourceAlpha" operator="in"/>
   </filter>
  </defs>
  <image href={BRAND.logo} width="918" height="366" filter={`url(#${filterId})`}/>
 </svg>;
}
