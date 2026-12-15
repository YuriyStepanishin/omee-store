import { ArticleGrid } from '@/components/Storefront/Pagination';
import type {Metadata} from 'next';
import Link from 'next/link';
import {getArticles,getMedia} from '@/services/articles.server';
import MediaGrid from '@/components/MediaPreview/MediaGrid';
import css from './Blog.module.css';
export const dynamic='force-dynamic';
export const metadata:Metadata={ alternates: { canonical: '/blog' }, title:'Журнал',description:'Журнал omee store: відео, фото й поради з догляду за волоссям.'};
async function readSection<T>(load: () => Promise<T>) {
  try {
    return await load();
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === 'ECONNRESET') return load();
    throw error;
  }
}

export default async function Blog(){
 const [posts,photos]=await Promise.allSettled([readSection(getArticles),readSection(getMedia)]);
 if(posts.status==='rejected' && photos.status==='rejected') throw posts.reason;
 const articles=posts.status==='fulfilled'?posts.value:[];
 const media=photos.status==='fulfilled'?photos.value:[];
 return <main className={css.page}><h1>Журнал OMEE</h1><p className={css.intro}>Поради з догляду за волоссям, огляди засобів і відео від OMEE.</p>
 {posts.status==='rejected' && <p role="status">Статті тимчасово недоступні.</p>}
 {photos.status==='rejected' && <p role="status">Фото й відео тимчасово недоступні.</p>}
 {posts.status==='fulfilled'&&photos.status==='fulfilled'&&!articles.length&&!media.length&&<p>Матеріали готуються до публікації.</p>}
 <MediaGrid items={media} />
 <ArticleGrid className={css.grid}>
 {articles.map(a=><article className={css.card} key={a.id}><p className={css.eyebrow}>{a.category}</p><h2><Link href={'/blog/'+a.slug}>{a.title}</Link></h2><p>{a.excerpt}</p><time dateTime={a.date}>{new Date(a.date+'T00:00:00Z').toLocaleDateString('uk-UA',{timeZone:'UTC'})}</time><Link href={'/blog/'+a.slug} className={css.read}>Читати статтю →</Link></article>)}
 </ArticleGrid>
 <Link href="/#catalog" className={css.read}>Перейти до каталогу →</Link></main>;
}
