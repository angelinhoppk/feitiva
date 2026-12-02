// Gallery upload rules (client side; the rn-gallery bucket enforces the same type and 5 MB limit server side).
export const MAX = 5 * 1024 * 1024;
export const TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

export function validateUpload(file: { type: string; size: number } | undefined, alt: string): { file?: string; alt?: string } {
  const e: { file?: string; alt?: string } = {};
  if (!file) e.file = 'Escolha uma imagem.';
  else if (!(file.type in TYPES)) e.file = 'Formato não aceito. Envie JPG, PNG ou WebP.';
  else if (file.size > MAX) e.file = 'A imagem passa de 5 MB. Reduza e tente de novo.';
  else if (file.size === 0) e.file = 'O arquivo está vazio.';
  const a = alt.trim(); if (a.length < 5) e.alt = 'Descreva a imagem em pelo menos 5 caracteres (texto alternativo).'; else if (a.length > 200) e.alt = 'Use no máximo 200 caracteres.';
  return e;
}

