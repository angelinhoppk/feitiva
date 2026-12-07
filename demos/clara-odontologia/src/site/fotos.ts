// Só entram fotos cuja página no Unsplash foi aberta e conferida. Sem foto confirmada: null (a Home mostra um bloco neutro).
export type Foto = { url: string; autor: string; link: string }
const u = (id: string) => `https://images.unsplash.com/photo-${id}?w=1200&q=80`

export const fotos: Record<'consultorio' | 'clareamento' | 'implante' | 'alinhadores', Foto> = {
  consultorio: { url: u('1629909613654-28e377c37b09'), autor: 'Benyamin Bohlouli', link: 'https://unsplash.com/photos/modern-dental-office-with-chair-and-equipment-e7MJLM5VGjY' },
  clareamento: { url: u('1677026010083-78ec7f1b84ed'), autor: 'Kamal Hoseinianzade', link: 'https://unsplash.com/photos/a-close-up-of-a-womans-mouth-with-white-teeth-RCQnbyQsnUg' },
  implante: { url: u('1593022356769-11f762e25ed9'), autor: 'Jonathan Borba', link: 'https://unsplash.com/photos/dental-implant-model-with-teeth-W9YEY6G8LVM' },
  alinhadores: { url: u('1609840114035-3c981b782dfe'), autor: 'Diana Polekhina', link: 'https://unsplash.com/photos/person-inserting-clear-dental-aligner-fmB7IdFjhTM' },
}
