// Presentation data for service categories (identity v3). Text of services/prices comes from the database.
export type CatArt = { slug: string; photo: string | null; pos: string; intro: string };
export const categoryArt: Record<string, CatArt> = {
  'Mãos': { slug: 'maos', photo: '02', pos: '50% 30%', intro: 'Do básico ao gel, sempre com cutilagem cuidadosa.' },
  'Pés': { slug: 'pes', photo: '19', pos: '45% 68%', intro: 'Pés leves para a semana.' },
  'Alongamentos': { slug: 'alongamentos', photo: '04', pos: '50% 25%', intro: 'Comprimento e formato sob medida. Valor final combinado no atendimento.' },
  'Nail art': { slug: 'nail-art', photo: '10', pos: '50% 40%', intro: 'Detalhes desenhados à mão, de uma unha a todas.' },
};
/** unknown categories get no artwork (never an illustration placeholder) */
export const fallbackArt = (name: string): CatArt => categoryArt[name] ?? { slug: name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\W+/g, '-'), photo: null, pos: '50% 50%', intro: '' };

// Add-ons: price only. The booking RPC reserves one service, so add-ons travel in the booking note and do not change the reserved time.
export type Addon = { id: string; name: string; cents: number };
export const addons: Addon[] = [
  { id: 'spray', name: 'Spray secante', cents: 800 },
  { id: 'hidratacao', name: 'Hidratação das mãos', cents: 1500 },
  { id: 'importada', name: 'Esmaltação importada', cents: 1200 },
  { id: 'epilacao', name: 'Epilação da falange', cents: 1000 },
  { id: 'reparo', name: 'Reparo de unha quebrada', cents: 1500 },
];
export const SAMPLE_NOTE = 'Conteúdo de exemplo — projeto conceito. Preços e durações ilustrativos.';
