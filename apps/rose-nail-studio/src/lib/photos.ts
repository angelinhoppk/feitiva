// Approved free-licence photos (Unsplash / Pexels), responsive webp in /img. Credits + alt: plan/references.md. Sample content.
export type Photo = { n: string; w: number; h: number; alt: string; credit: string; source: 'Unsplash' | 'Pexels'; url: string; cat: 'Formato' | 'Acabamento' | 'Nail art'; caption: string; pos?: string };
const U = 'https://unsplash.com/photos/';
export const photos: Record<string, Photo> = {
  '01': { n: '01', w: 1200, h: 1800, alt: 'Mão com unhas pretas e tartaruga, com anel dourado', credit: 'Bryony Elena', source: 'Unsplash', url: U + '1604654894610-df63bc536371', cat: 'Nail art', caption: 'Preto · tartaruga' },
  '02': { n: '02', w: 1200, h: 1800, alt: 'Mão com francesinha clássica segurando uma flor pequena', credit: 'Anna Meshkov', source: 'Unsplash', url: U + '1762373349045-c2decd4ec3f3', cat: 'Acabamento', caption: 'Francesinha clássica' },
  '03': { n: '03', w: 1200, h: 799, alt: 'Manicure em andamento: mãos com unhas sendo pintadas, em close', credit: 'Stefan Lehner', source: 'Unsplash', url: U + '1659391542239-9648f307c0b1', cat: 'Formato', caption: 'Atendimento' },
  '04': { n: '04', w: 1200, h: 1800, alt: 'Mão com unhas longas em formato amendoado', credit: 'Galina Bogdanova', source: 'Unsplash', url: U + '1772983166346-93afb9898264', cat: 'Formato', caption: 'Amendoada longa' },
  '05': { n: '05', w: 1200, h: 1800, alt: 'Mão de unhas longas com um anel', credit: 'Galina Bogdanova', source: 'Unsplash', url: U + '1772983149677-3b47a14f2fe9', cat: 'Formato', caption: 'Longa · nude' },
  '06': { n: '06', w: 1200, h: 1800, alt: 'Mão com unhas amendoadas douradas', credit: 'Caroline Badran', source: 'Unsplash', url: U + '1770210257340-dc2b0f44642a', cat: 'Nail art', caption: 'Amendoada · dourado' },
  '08': { n: '08', w: 1200, h: 2133, alt: 'Mão com francesinha e detalhes em glitter', credit: 'Margarita Yutsaytis', source: 'Unsplash', url: U + '1772322586754-34c9e6f5be6f', cat: 'Acabamento', caption: 'Francesinha · glitter' },
  '09': { n: '09', w: 1200, h: 2133, alt: 'Unhas brancas com pontas marmorizadas em roxo e preto', credit: 'Margarita Yutsaytis', source: 'Unsplash', url: U + '1772322586785-3a34772cbc61', cat: 'Nail art', caption: 'Marmorizado' },
  '10': { n: '10', w: 1200, h: 1500, alt: 'Mãos com unhas decoradas em marinho, dourado e branco', credit: 'Ari Kurniawan', source: 'Unsplash', url: U + '1754799670312-8e7da8e40ad7', cat: 'Nail art', caption: 'Marinho · dourado' },
  '11': { n: '11', w: 1200, h: 1800, alt: 'Unhas bem feitas em close', credit: 'Budka Damdinsuren', source: 'Unsplash', url: U + '1571290274554-6a2eaa771e5f', cat: 'Formato', caption: 'Acabamento em close' },
  '12': { n: '12', w: 1200, h: 1600, alt: 'Seis cores de esmalte sobre superfície branca', credit: 'Jenn Causing', source: 'Unsplash', url: U + '1696342003838-4a8f9f36588c', cat: 'Acabamento', caption: 'Cores de esmalte' },
  '13': { n: '13', w: 1200, h: 882, alt: 'Cinco esmaltes de cores diferentes enfileirados', credit: 'Maria Lupan', source: 'Unsplash', url: U + '1636019411401-82485711b6ba', cat: 'Acabamento', caption: 'Esmaltes' },
  '14': { n: '14', w: 1200, h: 1800, alt: 'Frascos de esmalte em prateleiras douradas', credit: 'H&CO', source: 'Unsplash', url: U + '1619607146034-5a05296c8f9a', cat: 'Acabamento', caption: 'Prateleira de esmaltes' },
  '15': { n: '15', w: 1200, h: 1800, alt: 'Unhas vermelhas bem feitas durante sessão no salão', credit: 'cottonbro studio', source: 'Pexels', url: 'https://www.pexels.com/photo/3997381/', cat: 'Acabamento', caption: 'Vermelho clássico' },
  '16': { n: '16', w: 1200, h: 800, alt: 'Mão com nail art geométrica sobre colagem de papel amarelo e preto', credit: 'cottonbro studio', source: 'Pexels', url: 'https://www.pexels.com/photo/4965824/', cat: 'Nail art', caption: 'Geométrico' },
  '17': { n: '17', w: 1200, h: 1600, alt: 'Mão bem cuidada com anéis dourados sobre fundo branco', credit: 'Moo Lens', source: 'Pexels', url: 'https://www.pexels.com/photo/34373400/', cat: 'Acabamento', caption: 'Natural · brilho' },
  '18': { n: '18', w: 1200, h: 1798, alt: 'Manicure aplicando esmalte durante atendimento no salão', credit: 'Leeloo The First', source: 'Pexels', url: 'https://www.pexels.com/photo/4677846/', cat: 'Formato', caption: 'Processo' },
  '19': { n: '19', w: 1200, h: 1800, alt: 'Pé com esmalte vermelho clássico saindo de lençóis brancos', credit: 'Karola G', source: 'Pexels', url: 'https://www.pexels.com/photo/6660617/', cat: 'Acabamento', caption: 'Pedicure' },
};
// photo 07 (pink-dominant) is not used; it only exists in the design comparison.
export const homeGallery = ['01', '08', '17'];
export const fullGallery = ['01', '10', '11', '15', '09', '17', '02', '04', '05', '06', '08', '12'];

const base = import.meta.env.BASE_URL;
export const src = (p: Photo, w: 480 | 800 | 1200) => `${base}img/p${p.n}-${w}.webp`;
export const srcset = (p: Photo) => `${src(p, 480)} 480w, ${src(p, 800)} 800w, ${src(p, 1200)} 1200w`;

/** <img> with explicit dimensions, srcset, lazy loading below the fold (priority = hero) */
export function imgTag(id: string, o: { sizes: string; priority?: boolean; cls?: string; pos?: string } ): string {
  const p = photos[id];
  const pos = o.pos ? ` style="object-position:${o.pos}"` : '';
  return `<img${o.cls ? ` class="${o.cls}"` : ''} src="${src(p, 800)}" srcset="${srcset(p)}" sizes="${o.sizes}" width="${p.w}" height="${p.h}" alt="${p.alt.replace(/"/g, '&quot;')}"${pos} ${o.priority ? 'fetchpriority="high" decoding="async"' : 'loading="lazy" decoding="async"'}>`;
}
