import type { ImgHTMLAttributes } from 'react';

export function thumbnailProps(src: string, sizes: string): ImgHTMLAttributes<HTMLImageElement> {
  const local = /^\/new-gallery-images\/(banquet-hall|dining|outdoor|corporate-event)\.png$/.test(src);
  const storage = /^https:\/\/[^/]+\.supabase\.co\/storage\/v1\/object\/public\//.test(src);
  if (!local && !storage) return { src };
  function variant(width: number) {
    if (local) return src.replace('.png', '-' + width + '.webp');
    const url = new URL(src);
    url.pathname = url.pathname.replace('/object/public/', '/render/image/public/');
    url.searchParams.set('width', String(width));
    url.searchParams.set('quality', '78');
    return url.href;
  }
  return {
    src, sizes, srcSet: [480, 960].map(w => variant(w) + ' ' + w + 'w').join(', '),
    onError: ({ currentTarget }) => {
      if (currentTarget.hasAttribute('srcset')) {
        currentTarget.removeAttribute('srcset');
        currentTarget.src = src;
      }
    },
  };
}
