// Presentation data for service categories (identity v2 section 3). Text of services/prices comes from the database.
export type CatArt = { slug: string; par: string; photo: string | null; intro: string; verb: string };
export const categoryArt: Record<string, CatArt> = {
  'Mãos': { slug: 'maos', par: 'feira', photo: '02', intro: 'Do básico ao gel, sempre com cutilagem cuidadosa.', verb: 'Agendar mãos' },
  'Pés': { slug: 'pes', par: 'beira', photo: null, intro: 'Pés leves para a semana.', verb: 'Agendar pés' },
  'Alongamentos': { slug: 'alongamentos', par: 'atelie', photo: '04', intro: 'Comprimento e formato sob medida.', verb: 'Agendar alongamento' },
  'Nail art': { slug: 'nail-art', par: 'cacau', photo: '10', intro: 'Detalhes desenhados à mão, de uma unha a todas.', verb: 'Agendar nail art' },
};
export const fallbackArt = (name: string): CatArt => categoryArt[name] ?? { slug: name.toLowerCase().replace(/\W+/g, '-'), par: 'rose', photo: null, intro: '', verb: `Agendar ${name.toLowerCase()}` };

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
