export function linkWhatsApp(telefone: string, texto: string): string {
  return `https://wa.me/${telefone.replace(/\D/g, '')}?text=${encodeURIComponent(texto)}`
}
