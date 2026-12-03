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
const orderDate = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Belem' });
const fulfillment = {
  pickup: { label: 'Retirada na loja', fee: 0 },
  delivery: { label: 'Entrega local', fee: 1000 },
};
const storeWhatsApp = '5591985805514';
const storageKey = 'elim-equipamentos-demo-v1';
const $ = id => document.getElementById(id);

const controls = {
  search: $('search'), onlyStock: $('only-stock'), sort: $('sort'), products: $('products'),
  cart: $('cart-dialog'), cartBody: $('cart-body'), cartBottom: $('cart-bottom'), cartTitle: $('cart-title'),
  cartCaption: $('cart-caption'),
  cartTrigger: $('open-cart'), code: $('code-dialog'), codeInput: $('code-input'), codeResult: $('code-result'),
  reset: $('reset-dialog'), toast: $('toast'),
};
const categoryButtons = [...document.querySelectorAll('[data-category]')];
let state = readState();
let category = 'all';
let cartView = 'cart';
let reviewedCart = '';
let checkoutDetails = null;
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
  const buttonText = available === 0 ? 'Esgotado' : 'Adicionar';
  const purchase = inCart > 0 ? quantityControls(product, inCart) :
    '<button type="button" class="btn btn-dark" data-more="' + product.sku + '" aria-label="' + buttonText + ': ' + product.name + '"' +
    (available === 0 ? ' disabled' : '') + '>' + (available ? icon('plus') : '') + buttonText + '</button>';
  return '<article class="product-card" data-product="' + product.sku + '">' +
    '<div class="product-media">' + photo(product, 'product-photo') +
      '<span class="tag tag-' + product.category + '">' + categories[product.category] + '</span></div>' +
    '<div class="product-content">' +
      '<h3 tabindex="-1">' + product.name + '</h3><p class="product-description">' + product.description + '</p>' +
      '<div class="product-meta"><span>SKU ' + product.sku + '</span>' + stockLabel(product) + '</div>' +
      '<div class="product-purchase"><strong class="price">' + money(product.price) + '</strong>' + purchase + '</div>' +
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

function quantityControls(product, quantity) {
  return '<div class="qty">' +
      '<button type="button" data-minus="' + product.sku + '" aria-label="Diminuir quantidade de ' + product.name + '">' + icon('minus') + '</button>' +
      '<span aria-label="Quantidade">' + quantity + '</span>' +
      '<button type="button" data-more="' + product.sku + '" aria-label="Aumentar quantidade de ' + product.name + '"' +
        (quantity >= remaining(product) ? ' disabled' : '') + '>' + icon('plus') + '</button></div>';
}

function renderCartLine({ product, quantity }) {
  return '<article class="cart-line">' + photo(product, '', 'eager') +
    '<div><h3>' + product.name + '</h3><p class="cart-line-price">' + money(product.price) + ' por unidade</p>' +
    '<div class="cart-line-controls">' + quantityControls(product, quantity) +
      '<button type="button" class="text-button" data-remove="' + product.sku + '" aria-label="Remover ' + product.name + '">Remover</button>' +
      '<strong class="cart-line-total">' + money(quantity * product.price) + '</strong></div></div></article>';
}

function orderTotals(subtotal, method) {
  const fee = fulfillment[method].fee;
  return '<dl class="order-totals"><div><dt>Subtotal</dt><dd>' + money(subtotal) + '</dd></div>' +
    '<div><dt>' + (method === 'pickup' ? 'Retirada' : 'Frete de exemplo') + '</dt><dd>' +
    (fee ? money(fee) : 'Grátis') + '</dd></div>' +
    '<div class="order-total"><dt>Total simulado</dt><dd>' + money(subtotal + fee) + '</dd></div></dl>';
}

function orderSummary(items, details) {
  const section = document.createElement('section');
  section.className = 'order-summary';
  section.innerHTML = '<h3>Itens do pedido</h3><ul class="order-items">' +
    items.map(({ product, quantity }) =>
      '<li><div><strong>' + quantity + ' × ' + product.name + '</strong><small>SKU ' +
      product.sku + ' · ' + money(product.price) + ' por unidade</small></div><strong>' +
      money(product.price * quantity) + '</strong></li>'
    ).join('') + '</ul>' + orderTotals(cartTotal(items), details.method) +
    '<div class="order-info"><div><h3>Cliente</h3><p data-order-contact></p></div>' +
    '<div><h3>' + fulfillment[details.method].label + '</h3><p data-order-location></p></div>' +
    '<div><h3>Pagamento</h3><p>Pix simulado</p></div></div>';
  section.querySelector('[data-order-contact]').textContent = details.name + '\n' + details.phone;
  section.querySelector('[data-order-location]').textContent = details.method === 'delivery'
    ? [details.address, details.landmark, 'Vila Elim, Moju – PA'].filter(Boolean).join('\n')
    : 'Elim Equipamentos\nVila Elim, Moju – PA';
  return section;
}

function renderCheckoutForm() {
  controls.cartBody.replaceChildren($('checkout-template').content.cloneNode(true));
  const form = $('checkout-form');
  if (checkoutDetails) {
    for (const field of ['name', 'phone', 'method', 'address', 'landmark']) {
      form.elements.namedItem(field).value = checkoutDetails[field];
    }
  }
  $('delivery-option-fee').textContent = 'Frete demo · ' + money(fulfillment.delivery.fee);
  controls.cartBottom.innerHTML = '<div id="checkout-estimate" aria-live="polite"></div>' +
    '<button class="btn btn-dark" type="submit" form="checkout-form">Revisar pedido</button>' +
    '<button class="text-button" type="button" data-checkout="back">Voltar ao carrinho</button>';
  updateCheckoutEstimate(form);
}

function updateCheckoutEstimate(form) {
  const method = form.elements.namedItem('method').value;
  $('delivery-fields').hidden = method !== 'delivery';
  $('delivery-fields').disabled = method !== 'delivery';
  $('checkout-estimate').innerHTML = totalRow('Total simulado', cartTotal(cartItems()) + fulfillment[method].fee);
}

function orderWhatsAppLink({ code, items, details }) {
  const { label, fee } = fulfillment[details.method];
  const subtotal = cartTotal(items);
  const location = details.method === 'delivery'
    ? ['Endereço: ' + details.address, details.landmark && 'Referência: ' + details.landmark, 'Vila Elim, Moju – PA'].filter(Boolean)
    : ['Elim Equipamentos · Vila Elim, Moju – PA'];
  const message = [
    'Olá, Elim Equipamentos! Segue meu pedido de teste ' + code + '.',
    '',
    'Cliente: ' + details.name,
    'WhatsApp: ' + details.phone,
    '',
    'Itens do pedido',
    ...items.map(({ product, quantity }) =>
      '• ' + quantity + ' × ' + product.name + ' (' + product.sku + ') — ' + money(product.price * quantity)
    ),
    '',
    label,
    ...location,
    '',
    'Subtotal: ' + money(subtotal),
    details.method === 'delivery' ? 'Frete de exemplo: ' + money(fee) : 'Retirada grátis',
    'Total simulado: ' + money(subtotal + fee),
    'Pagamento: Pix simulado',
  ].join('\n');
  const link = new URL('https://wa.me/' + storeWhatsApp);
  link.searchParams.set('text', message);
  return link.href;
}

function renderReceipt() {
  controls.cartBody.innerHTML = '<article class="order-receipt"><header class="receipt-banner">' + icon('check') +
    '<div><p>Elim Equipamentos</p><h3 tabindex="-1">Pedido simulado</h3><strong class="receipt-code">' +
    receipt.code + '</strong><p>' + orderDate.format(receipt.createdAt) + ' · Nenhuma cobrança efetuada</p></div></header></article>';
  controls.cartBody.querySelector('.order-receipt').append(orderSummary(receipt.items, receipt.details));
  controls.cartBottom.innerHTML =
    '<a id="order-whatsapp" class="btn btn-dark" target="_blank" rel="noopener noreferrer" aria-describedby="whatsapp-note">Enviar pedido pelo WhatsApp</a>' +
    '<p class="checkout-whatsapp-note" id="whatsapp-note">Revise a mensagem de teste no WhatsApp e toque em Enviar.</p>' +
    '<div class="receipt-secondary-actions">' +
      '<button type="button" class="btn btn-outline" data-checkout="print">Imprimir ou salvar em PDF</button>' +
      '<button type="button" class="btn btn-outline" data-close>Voltar ao catálogo</button></div>';
  $('order-whatsapp').href = orderWhatsAppLink(receipt);
}

function renderCart() {
  const items = cartItems();
  if (!items.length && cartView !== 'success') cartView = 'cart';
  if (controls.cart.dataset.view !== cartView) controls.cartBody.scrollTop = 0;
  controls.cart.dataset.view = cartView;
  controls.cartCaption.textContent = 'Compra demonstrativa';
  if (cartView === 'success') {
    controls.cartTitle.textContent = 'Resumo do pedido';
    renderReceipt();
    return;
  }
  if (cartView === 'details') {
    controls.cartTitle.textContent = 'Dados do pedido';
    renderCheckoutForm();
    return;
  }
  if (cartView === 'review') {
    controls.cartTitle.textContent = 'Revise seu pedido';
    controls.cartCaption.textContent = 'Confira os itens e a forma de recebimento';
    controls.cartBody.replaceChildren(orderSummary(items, checkoutDetails));
    if (cartSnapshot() !== reviewedCart) {
      controls.cartBody.insertAdjacentHTML('afterbegin', '<p class="cart-note" role="status">O carrinho mudou. Confira os novos valores antes de confirmar.</p>');
      reviewedCart = cartSnapshot();
    }
    controls.cartBottom.innerHTML = '<button type="button" class="btn btn-dark" data-checkout="confirm">Confirmar pedido simulado</button>' +
      '<button type="button" class="text-button" data-checkout="edit">Editar dados</button>';
    return;
  }

  controls.cartTitle.textContent = 'Seu carrinho';
  if (items.length === 0) {
    controls.cartBody.innerHTML = '<div class="cart-empty">' + icon('bag') +
      '<h3>Seu carrinho está vazio</h3><p>Adicione produtos do catálogo para simular uma compra.</p>' +
      '<button type="button" class="btn btn-outline" data-close>Explorar catálogo</button></div>';
    controls.cartBottom.replaceChildren();
    return;
  }
  controls.cartBody.innerHTML = items.map(renderCartLine).join('');
  controls.cartBottom.innerHTML = totalRow('Subtotal', cartTotal(items)) +
    '<button type="button" class="btn btn-dark" data-checkout="details">Continuar pedido</button>';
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
  const button = event.target.closest('[data-more], [data-minus]');
  if (!button) return;
  const [action, sku] = Object.entries(button.dataset)[0];
  const product = productsBySku.get(sku);
  const added = updateQuantity(product, action === 'more' ? 1 : -1);
  renderCatalog();
  updateCartCount();
  const card = controls.products.querySelector('[data-product="' + product.sku + '"]');
  const nextButton = card?.querySelector('[data-' + action + ']:not(:disabled)') || card?.querySelector('button:not(:disabled)');
  (nextButton || card?.querySelector('h3'))?.focus({ preventScroll: true });
  if (action === 'more') showToast(added ? product.name + ' adicionado ao carrinho.' : 'Quantidade máxima em estoque atingida.');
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
  if (event.target.closest('[data-fill-example]')) {
    const form = $('checkout-form');
    form.elements.namedItem('name').value = 'Cliente Exemplo';
    form.elements.namedItem('phone').value = '(91) 90000-0000';
    form.elements.namedItem('address').value = 'Ramal de exemplo, s/n';
    form.elements.namedItem('landmark').value = 'Próximo ao ponto de referência';
    for (const field of ['name', 'phone', 'address']) form.elements.namedItem(field).setCustomValidity('');
    return;
  }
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

function readCheckoutDetails(form) {
  return Object.fromEntries(['name', 'phone', 'method', 'address', 'landmark'].map(field =>
    [field, form.elements.namedItem(field).value.trim()]
  ));
}

controls.cartBody.addEventListener('change', event => {
  if (event.target.name === 'method') updateCheckoutEstimate(event.target.form);
});

controls.cartBody.addEventListener('input', event => {
  if (event.target.matches('.checkout-fields input')) event.target.setCustomValidity('');
});

controls.cartBody.addEventListener('submit', event => {
  const form = event.target;
  if (form.id !== 'checkout-form') return;
  event.preventDefault();
  const details = readCheckoutDetails(form);
  const phone = details.phone.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
  form.elements.namedItem('name').setCustomValidity(details.name ? '' : 'Informe o nome.');
  form.elements.namedItem('phone').setCustomValidity(/^\d{10,11}$/.test(phone) ? '' : 'Informe um telefone com DDD.');
  form.elements.namedItem('address').setCustomValidity(details.method === 'pickup' || details.address ? '' : 'Informe a rua ou o ramal.');
  if (!form.reportValidity()) return;
  checkoutDetails = details;
  refreshState();
  reviewedCart = cartSnapshot();
  cartView = 'review';
  renderCart();
  controls.cartTitle.focus();
});

controls.cartBottom.addEventListener('click', event => {
  const button = event.target.closest('[data-checkout]');
  if (!button) return;
  const action = button.dataset.checkout;
  if (action === 'print') {
    $('printed-order').replaceChildren(controls.cartBody.querySelector('.order-receipt').cloneNode(true));
    window.print();
    return;
  }
  refreshState();
  if (action === 'details' || action === 'edit') {
    cartView = 'details';
  } else if (action === 'back') {
    if ($('checkout-form')) checkoutDetails = readCheckoutDetails($('checkout-form'));
    cartView = 'cart';
  } else if (cartView === 'review') {
    const items = cartItems();
    if (items.length && cartSnapshot() === reviewedCart) {
      const createdAt = new Date();
      receipt = { items, details: checkoutDetails, createdAt, code: 'DEMO-' + createdAt.getTime().toString(36).toUpperCase() };
      for (const { product, quantity } of items) {
        state.sold[product.sku] = (state.sold[product.sku] || 0) + quantity;
      }
      state.cart = {};
      saveState();
      cartView = 'success';
    }
  }
  renderCatalog();
  updateCartCount();
  renderCart();
  controls.cartTitle.focus();
});

window.addEventListener('afterprint', () => $('printed-order').replaceChildren());
controls.cart.addEventListener('close', () => {
  if (controls.cart.open) return;
  checkoutDetails = null;
  receipt = null;
  reviewedCart = '';
  controls.cartBody.replaceChildren();
  controls.cartBottom.replaceChildren();
  $('printed-order').replaceChildren();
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
  if (controls.cart.open) {
    const form = $('checkout-form');
    if (form && cartItems().length) updateCheckoutEstimate(form);
    else renderCart();
  }
  if (controls.code.open && controls.codeResult.hasChildNodes()) renderCode();
});
renderCatalog();
updateCartCount();
