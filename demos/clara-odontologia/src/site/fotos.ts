// Só entram fotos cuja página no Unsplash foi aberta e conferida. Sem foto confirmada: null (a Home mostra um bloco neutro).
export type Foto = { width: number; height: number; url: string; autor: string; link: string }

export const fotos: Record<'consultorio' | 'clareamento' | 'implante' | 'alinhadores', Foto> = {
  consultorio: { width: 1500, height: 1003, url: '/consultorio.webp', autor: 'Benyamin Bohlouli', link: 'https://unsplash.com/photos/modern-dental-office-with-chair-and-equipment-e7MJLM5VGjY' },
  clareamento: { width: 800, height: 533, url: '/clareamento.webp', autor: 'Kamal Hoseinianzade', link: 'https://unsplash.com/photos/a-close-up-of-a-womans-mouth-with-white-teeth-RCQnbyQsnUg' },
  implante: { width: 800, height: 533, url: '/implante.webp', autor: 'Jonathan Borba', link: 'https://unsplash.com/photos/dental-implant-model-with-teeth-W9YEY6G8LVM' },
  alinhadores: { width: 800, height: 533, url: '/alinhadores.webp', autor: 'Diana Polekhina', link: 'https://unsplash.com/photos/person-inserting-clear-dental-aligner-fmB7IdFjhTM' },
}

