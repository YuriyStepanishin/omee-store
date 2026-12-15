import type { MetadataRoute } from 'next';
import { siteOrigin } from '@/constants/site';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/api/', '/admin', '/profile', '/login', '/register', '/forgot-password', '/reset-password'],
    },
    sitemap: siteOrigin + '/sitemap.xml',
  };
}
