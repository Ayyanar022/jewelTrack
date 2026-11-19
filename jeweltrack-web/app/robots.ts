import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: [
        '/dashboard/',
        '/admin/',
        '/print/',
        '/api/',
      ],
    },
    sitemap: 'https://jeweltrack.in/sitemap.xml',
  };
}
