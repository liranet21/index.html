'use strict';

const categories = { water: 'Água', field: 'Campo', tech: 'Informática' };
const products = [
  { sku: 'AGU-001', category: 'water', name: 'Kit de mergulho', description: 'Máscara e snorkel para lazer na água.', price: 15000, stock: 8, photo: 'mergulho' },
  { sku: 'AGU-002', category: 'water', name: 'Saco estanque 10 L', description: 'Bolsa com fechamento enrolável para levar os pertences.', price: 6490, stock: 3, photo: 'saco-estanque' },
  { sku: 'CAM-001', category: 'field', name: 'Lanterna LED recarregável', description: 'Lanterna portátil para trilhas e uso no campo.', price: 8990, stock: 12, photo: 'lanterna' },
  { sku: 'CAM-002', category: 'field', name: 'Serrote dobrável de poda', description: 'Lâmina dobrável para pequenos trabalhos no quintal.', price: 5990, stock: 0, photo: 'serrote' },
  { sku: 'INF-001', category: 'tech', name: 'Mouse sem fio USB', description: 'Mouse compacto com receptor USB para computador.', price: 4990, stock: 6, photo: 'mouse' },
  { sku: 'INF-002', category: 'tech', name: 'Cabo de rede Cat6 5 m', description: 'Cabo Ethernet com conectores RJ45 nas duas pontas.', price: 2990, stock: 15, photo: 'cabo' },
].map((product, index) => {
  const base = '29000000000' + (index + 1);
  const sum = [...base].reduce((total, digit, position) => total + Number(digit) * (position % 2 ? 3 : 1), 0);
  return { ...product, barcode: base + ((10 - sum % 10) % 10) };
});
const productsBySku = new Map(products.map(product => [product.sku, product]));
const lookup = new Map(products.flatMap(product => [[cleanCode(product.sku), product], [product.barcode, product]]));
const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const money = cents => currency.format(cents / 100);
const storageKey = 'elim-equipamentos-demo-v1';
const $ = id => document.getElementById(id);

const controls = {
  search: $('search'), onlyStock: $('only-stock'), sort: $('sort'), products: $('products'),
  cart: $('cart-dialog'), cartBody: $('cart-body'), cartBottom: $('cart-bottom'), cartTitle: $('cart-title'),
  cartTrigger: $('open-cart'), code: $('code-dialog'), codeInput: $('code-input'), codeResult: $('code-result'),
  reset: $('reset-dialog'), toast: $('toast'),
};
const categoryButtons = [...document.querySelectorAll('[data-category]')];
let state = readState();
let category = 'all';
let cartView = 'cart';
let reviewedCart = '';
let receipt = null;
let toastTimer;

function normalize(text) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

function cleanCode(text) {
  return normalize(text).replace(/[^a-z0-9]/g, '');
}

function safeCount(value, maximum) {
  return Number.isInteger(value) ? Math.min(Math.max(0, value), maximum) : 0;
}

function readState() {
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(storageKey));
  } catch {
    return { cart: {}, sold: {} };
  }

  const cart = {};
  const sold = {};
  for (const product of products) {
    const removed = safeCount(saved?.sold?.[product.sku], product.stock);
    const amount = safeCount(saved?.cart?.[product.sku], product.stock - removed);
    if (removed) sold[product.sku] = removed;
    if (amount) cart[product.sku] = amount;
  }
  return { cart, sold };
}

let storageAvailable = true;
function refreshState() {
  if (storageAvailable) state = readState();
}

function saveState() {
  if (!storageAvailable) return;
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
  } catch {
    storageAvailable = false;
  }
}

function remaining(product) {
  return product.stock - (state.sold[product.sku] || 0);
}

function icon(name) {
  return '<svg class="icon" aria-hidden="true"><use href="#i-' + name + '"></use></svg>';
}

function photo(product, className = '', loading = 'lazy') {
  return '<img class="' + className + '" src="assets/' + product.photo + '.webp" alt="" width="512" height="512" loading="' + loading + '">';
}

function stockLabel(product) {
  const amount = remaining(product);
  const style = amount === 0 ? ' stock-unavailable' : amount <= 3 ? ' stock-low' : '';
  const label = amount === 0 ? '0 em estoque' : amount + ' em estoque';
  return '<span class="stock' + style + '">' + label + '</span>';
}

function productCard(product) {
  const inCart = state.cart[product.sku] || 0;
  const available = remaining(product);
  const buttonText = available === 0 ? 'Esgotado' : inCart >= available ? 'Limite no carrinho' : 'Adicionar';
  return '<article class="product-card" data-product="' + product.sku + '">' +
    '<div class="product-media">' + photo(product, 'product-photo') +
      '<span class="tag tag-' + product.category + '">' + categories[product.category] + '</span></div>' +
    '<div class="product-content">' +
      '<h3 tabindex="-1">' + product.name + '</h3><p class="product-description">' + product.description + '</p>' +
      '<div class="product-meta"><span>SKU ' + product.sku + '</span>' + stockLabel(product) + '</div>' +
      '<div class="product-purchase"><strong class="price">' + money(product.price) + '</strong>' +
      '<button type="button" class="btn btn-dark" data-add="' + product.sku + '" aria-label="' + buttonText + ': ' + product.name + '"' +
        (inCart >= available ? ' disabled' : '') + '>' + (inCart < available ? icon('plus') : '') + buttonText + '</button></div>' +
    '</div></article>';
}

function renderCatalog() {
  const query = normalize(controls.search.value);
  const words = query.split(/\s+/).filter(Boolean);
  const exactCode = lookup.get(cleanCode(query));
  const visible = products.filter(product => {
    if (category !== 'all' && product.category !== category) return false;
    if (controls.onlyStock.checked && remaining(product) === 0) return false;
    const searchable = normalize([product.name, product.description, categories[product.category], product.sku, product.barcode].join(' '));
    return product === exactCode || words.every(word => searchable.includes(word));
  });
  const order = controls.sort.value;
  if (order === 'asc') visible.sort((a, b) => a.price - b.price);
  if (order === 'desc') visible.sort((a, b) => b.price - a.price);
  if (order === 'name') visible.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

  controls.products.innerHTML = visible.map(productCard).join('');
  $('empty-catalog').hidden = visible.length > 0;
  $('result-count').textContent = visible.length === 1 ? '1 produto' : visible.length + ' produtos';
  categoryButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.category === category)));
}

function cartItems() {
  return products.filter(product => state.cart[product.sku]).map(product => ({
    product,
    quantity: state.cart[product.sku],
  }));
}

function cartTotal(items) {
  return items.reduce((total, { product, quantity }) => total + product.price * quantity, 0);
}

function cartSnapshot() {
  return JSON.stringify(cartItems().map(({ product, quantity }) => [product.sku, quantity]));
}

function updateCartCount() {
  const count = cartItems().reduce((sum, item) => sum + item.quantity, 0);
  const label = count === 1 ? '1 item' : count + ' itens';
  $('cart-count').textContent = count;
  controls.cartTrigger.setAttribute('aria-label', 'Carrinho, ' + label);
}

function renderCartLine({ product, quantity }) {
  return '<article class="cart-line">' + photo(product, '', 'eager') +
    '<div><h3>' + product.name + '</h3><p class="cart-line-price">' + money(product.price) + ' por unidade</p>' +
    '<div class="cart-line-controls"><div class="qty">' +
      '<button type="button" data-minus="' + product.sku + '" aria-label="Diminuir quantidade de ' + product.name + '">' + icon('minus') + '</button>' +
      '<span aria-label="Quantidade">' + quantity + '</span>' +
      '<button type="button" data-more="' + product.sku + '" aria-label="Aumentar quantidade de ' + product.name + '"' +
        (quantity >= remaining(product) ? ' disabled' : '') + '>' + icon('plus') + '</button></div>' +
      '<button type="button" class="text-button" data-remove="' + product.sku + '" aria-label="Remover ' + product.name + '">Remover</button>' +
      '<strong class="cart-line-total">' + money(quantity * product.price) + '</strong></div></div></article>';
}

function renderCart() {
  const items = cartItems();
  const total = cartTotal(items);
  if (cartView === 'success') {
    controls.cartTitle.textContent = 'Compra simulada';
    controls.cartBody.innerHTML = '<div class="receipt">' + icon('check') +
      '<h3 tabindex="-1">Simulação concluída</h3><p>Total simulado de <strong>' + money(receipt.total) +
      '</strong>. Nenhuma cobrança foi efetuada.</p><strong class="receipt-code">Referência ' + receipt.code +
      '</strong><p>O estoque demonstrativo foi atualizado neste navegador.</p></div>';
    controls.cartBottom.innerHTML = '<button type="button" class="btn btn-dark" data-close>Voltar ao catálogo</button>';
    return;
  }

  if (cartView === 'review' && items.length > 0) {
    controls.cartTitle.textContent = 'Revisar simulação';
    controls.cartBody.innerHTML = '<div class="cart-review">' + items.map(({ product, quantity }) =>
      '<article class="cart-line"><div><h3>' + product.name + '</h3><p class="cart-line-price">' + quantity + ' × ' +
      money(product.price) + '</p></div><strong>' + money(product.price * quantity) + '</strong></article>'
    ).join('') + '<div class="cart-note"><p><strong>Retirada simulada em Vila Elim</strong></p><p>Sem cobrança e sem coleta de dados pessoais.</p></div></div>';
    controls.cartBottom.innerHTML = totalRow('Total simulado', total) +
      '<button type="button" class="btn btn-dark" data-checkout="confirm">Confirmar simulação</button>' +
      '<button type="button" class="text-button" data-checkout="back">Voltar ao carrinho</button>';
    return;
  }

  cartView = 'cart';
  controls.cartTitle.textContent = 'Seu carrinho';
  if (items.length === 0) {
    controls.cartBody.innerHTML = '<div class="cart-empty">' + icon('bag') +
      '<h3>Seu carrinho está vazio</h3><p>Adicione produtos do catálogo para simular uma compra.</p>' +
      '<button type="button" class="btn btn-outline" data-close>Explorar catálogo</button></div>';
    controls.cartBottom.replaceChildren();
    return;
  }
  controls.cartBody.innerHTML = items.map(renderCartLine).join('');
  controls.cartBottom.innerHTML = totalRow('Subtotal', total) +
    '<button type="button" class="btn btn-dark" data-checkout="review">Simular compra</button>';
}

function totalRow(label, total) {
  return '<div class="cart-total"><span>' + label + '</span><strong>' + money(total) + '</strong></div>';
}

function renderCode() {
  const code = cleanCode(controls.codeInput.value);
  const product = lookup.get(code);
  if (!product) {
    controls.codeResult.innerHTML = '<p class="code-error">Código não encontrado. Confira os caracteres ou use um exemplo acima.</p>';
    return;
  }
  controls.codeResult.innerHTML = '<div class="code-found">' + photo(product, '', 'eager') +
    '<div><h3>' + product.name + '</h3><p>' + money(product.price) + ' · ' + stockLabel(product) + '</p>' +
    '<p>SKU <code>' + product.sku + '</code> · Código de barras <code>' + product.barcode + '</code></p></div></div>';
}

function showToast(message) {
  clearTimeout(toastTimer);
  controls.toast.textContent = message;
  toastTimer = setTimeout(() => { controls.toast.textContent = ''; }, 3200);
}

function updateQuantity(product, delta) {
  refreshState();
  const current = state.cart[product.sku] || 0;
  const next = delta === 'remove' ? 0 : safeCount(current + delta, remaining(product));
  if (next === current) return false;
  if (next) state.cart[product.sku] = next;
  else delete state.cart[product.sku];
  saveState();
  return true;
}

controls.products.addEventListener('click', event => {
  const button = event.target.closest('[data-add]');
  if (!button) return;
  const product = productsBySku.get(button.dataset.add);
  const added = updateQuantity(product, 1);
  renderCatalog();
  updateCartCount();
  const card = controls.products.querySelector('[data-product="' + product.sku + '"]');
  (card?.querySelector('button:not(:disabled)') || card?.querySelector('h3'))?.focus({ preventScroll: true });
  showToast(added ? product.name + ' adicionado ao carrinho.' : 'Quantidade máxima em estoque atingida.');
});

categoryButtons.forEach(button => button.addEventListener('click', () => {
  category = button.dataset.category;
  renderCatalog();
}));
controls.search.addEventListener('input', renderCatalog);
controls.onlyStock.addEventListener('change', renderCatalog);
controls.sort.addEventListener('change', renderCatalog);
$('clear-filters').addEventListener('click', () => {
  category = 'all';
  controls.search.value = '';
  controls.onlyStock.checked = false;
  controls.sort.value = 'featured';
  renderCatalog();
  controls.search.focus();
});

controls.cartTrigger.addEventListener('click', () => {
  refreshState();
  cartView = 'cart';
  renderCatalog();
  updateCartCount();
  renderCart();
  controls.cart.showModal();
});

controls.cartBody.addEventListener('click', event => {
  const button = event.target.closest('[data-minus], [data-more], [data-remove]');
  if (!button) return;
  const [action, sku] = Object.entries(button.dataset)[0];
  const delta = action === 'remove' ? 'remove' : action === 'more' ? 1 : -1;
  updateQuantity(productsBySku.get(sku), delta);
  renderCatalog();
  updateCartCount();
  renderCart();
  const nextButton = controls.cartBody.querySelector('[data-' + action + '="' + sku + '"]:not(:disabled)');
  (nextButton || controls.cartBody.querySelector('[data-minus], [data-close]'))?.focus();
});

controls.cartBottom.addEventListener('click', event => {
  const button = event.target.closest('[data-checkout]');
  if (!button) return;
  refreshState();
  if (button.dataset.checkout === 'review') {
    cartView = 'review';
    reviewedCart = cartSnapshot();
  } else if (button.dataset.checkout === 'back') {
    cartView = 'cart';
  } else if (cartView === 'review') {
    const items = cartItems();
    if (items.length && cartSnapshot() === reviewedCart) {
      for (const { product, quantity } of items) {
        state.sold[product.sku] = (state.sold[product.sku] || 0) + quantity;
      }
      state.cart = {};
      saveState();
      receipt = { total: cartTotal(items), code: 'DEMO-' + Date.now().toString(36).toUpperCase() };
      cartView = 'success';
    } else {
      cartView = 'cart';
    }
  }
  renderCatalog();
  updateCartCount();
  renderCart();
  const focusTarget = controls.cartBody.querySelector('.receipt h3') ||
    controls.cartBottom.querySelector('[data-checkout]') || controls.cartBody.querySelector('[data-close]');
  focusTarget?.focus();
});

$('open-code').addEventListener('click', () => {
  controls.codeInput.value = '';
  controls.codeResult.replaceChildren();
  controls.code.showModal();
});
$('code-form').addEventListener('submit', event => {
  event.preventDefault();
  refreshState();
  renderCode();
});
controls.codeInput.addEventListener('input', () => controls.codeResult.replaceChildren());
document.querySelectorAll('[data-demo-code]').forEach(button => button.addEventListener('click', () => {
  controls.codeInput.value = button.dataset.demoCode;
  $('code-form').requestSubmit();
}));

$('open-reset').addEventListener('click', () => controls.reset.showModal());
$('confirm-reset').addEventListener('click', () => {
  state = { cart: {}, sold: {} };
  saveState();
  renderCatalog();
  updateCartCount();
  controls.reset.close();
  showToast('Dados de exemplo restaurados.');
});

for (const dialog of [controls.cart, controls.code, controls.reset]) {
  dialog.addEventListener('click', event => {
    if (event.target.closest('[data-close]')) dialog.close();
    if (event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right ||
        event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
  });
}
window.addEventListener('storage', event => {
  if (event.key !== storageKey && event.key !== null) return;
  refreshState();
  updateCartCount();
  renderCatalog();
  if (controls.cart.open) renderCart();
  if (controls.code.open && controls.codeResult.hasChildNodes()) renderCode();
});
renderCatalog();
updateCartCount();
