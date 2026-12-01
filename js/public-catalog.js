const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const money = (cents) => currency.format(cents / 100);
const labels = { tamanho: 'Tamanho', recheio: 'Recheio', cobertura: 'Cobertura', decoracao: 'Decoração', outro: 'Outras opções' };
const singleChoice = new Set(['tamanho', 'recheio', 'cobertura']);

export function catalogImage(path) {
  return typeof path === 'string' && /^img\/(?:[\w-]+\/)*[\w-]+\.(?:webp|avif|png|jpe?g)$/i.test(path) ? path : null;
}

export function mountCatalog(list, productSelect, optionsBox, items) {
  const products = new Map(items.map((product) => [product.slug, product]));
  const previous = productSelect.value;
  productSelect.replaceChildren(new Option('Selecione', ''));
  list.replaceChildren();
  for (const product of products.values()) {
    productSelect.add(new Option(product.name, product.slug));
    const card = document.createElement('li');
    card.className = 'prod';
    const imagePath = catalogImage(product.image);
    if (imagePath) {
      const picture = document.createElement('div');
      picture.className = 'ph';
      const image = document.createElement('img');
      image.src = imagePath;
      image.alt = product.name;
      image.loading = 'lazy';
      image.decoding = 'async';
      picture.append(image);
      card.append(picture);
    }
    const title = document.createElement('h3');
    title.textContent = product.name;
    card.append(title);
    for (const text of [product.description, product.serves]) {
      if (!text) continue;
      const detail = document.createElement('p');
      detail.textContent = text;
      card.append(detail);
    }
    const row = document.createElement('div');
    row.className = 'row';
    const price = document.createElement('span');
    price.className = 'price';
    price.textContent = product.priceCents == null ? 'Sob orçamento' : money(product.priceCents);
    const link = document.createElement('a');
    link.href = '#encomendas';
    link.dataset.bolo = product.slug;
    link.textContent = 'Encomendar';
    link.setAttribute('aria-label', 'Encomendar ' + product.name);
    row.append(price, link);
    card.append(row);
    list.append(card);
  }
  if (products.has(previous)) productSelect.value = previous;
  const updateOptions = () => {
    const product = products.get(productSelect.value);
    optionsBox.replaceChildren();
    for (const [kind, label] of Object.entries(labels)) {
      const options = product?.options.filter((option) => option.kind === kind) ?? [];
      if (!options.length) continue;
      if (singleChoice.has(kind)) {
        const field = document.createElement('label');
        field.textContent = label;
        const select = document.createElement('select');
        select.name = 'catalogOption';
        select.add(new Option('Sem seleção', ''));
        for (const option of options) select.add(new Option(optionLabel(option), option.id));
        field.append(select);
        optionsBox.append(field);
      } else {
        const group = document.createElement('fieldset');
        const title = document.createElement('legend');
        title.textContent = label;
        group.append(title);
        for (const option of options) {
          const field = document.createElement('label');
          const input = document.createElement('input');
          input.type = 'checkbox';
          input.name = 'catalogOption';
          input.value = option.id;
          field.append(input, optionLabel(option));
          group.append(field);
        }
        optionsBox.append(group);
      }
    }
    optionsBox.hidden = !optionsBox.childElementCount;
  };
  productSelect.addEventListener('change', updateOptions);
  updateOptions();
  return products;
}

function optionLabel(option) {
  return option.label + (option.extraCents ? ' (+' + money(option.extraCents) + ')' : '');
}
