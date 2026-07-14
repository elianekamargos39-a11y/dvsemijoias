const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_DIR = path.resolve(__dirname, 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const PRODUCTS_FILE = path.join(DATA_DIR, 'products.json');
const PROMOS_FILE = path.join(DATA_DIR, 'promotions.json');
const MOVEMENTS_FILE = path.join(DATA_DIR, 'movements.json');

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname)));

function ensureDataFiles() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR);
  }

  if (!fs.existsSync(USERS_FILE)) {
    fs.writeFileSync(USERS_FILE, JSON.stringify([
      { id: 1, username: 'admin', password: '1234' }
    ], null, 2));
  }

  if (!fs.existsSync(PRODUCTS_FILE)) {
    fs.writeFileSync(PRODUCTS_FILE, JSON.stringify([], null, 2));
  }

  if (!fs.existsSync(PROMOS_FILE)) {
    fs.writeFileSync(PROMOS_FILE, JSON.stringify([], null, 2));
  }

  if (!fs.existsSync(MOVEMENTS_FILE)) {
    fs.writeFileSync(MOVEMENTS_FILE, JSON.stringify([], null, 2));
  }
}

function readJson(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch (error) {
    return [];
  }
}

function writeJson(filePath, data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
}

function generateProductCode(items) {
  const usedCodes = new Set((items || []).map((item) => item.code).filter(Boolean));
  let counter = 1;
  while (true) {
    const candidate = `PROD-${String(counter).padStart(3, '0')}`;
    if (!usedCodes.has(candidate)) {
      return candidate;
    }
    counter += 1;
  }
}

function normalizeProduct(product, index = 0, allProducts = []) {
  const images = Array.isArray(product.images) ? product.images.filter(Boolean) : [];
  const fallbackImage = typeof product.image === 'string' && product.image ? product.image : '';
  const stockQuantity = Number(product.stockQuantity ?? product.stock ?? 0);
  const minStock = Number(product.minStock ?? 3);

  return {
    ...product,
    id: product.id || index + 1,
    code: product.code || generateProductCode(allProducts),
    category: product.category || 'Geral',
    sku: product.sku || `SKU-${String(index + 1).padStart(3, '0')}`,
    stockQuantity,
    minStock,
    costPrice: product.costPrice || product.purchasePrice || '0.00',
    price: product.price || product.salePrice || '0.00',
    status: product.status || 'Ativo',
    image: product.image || images[0] || fallbackImage || '',
    images: images.length > 0 ? images : (fallbackImage ? [fallbackImage] : []),
    lastUpdated: product.lastUpdated || new Date().toISOString()
  };
}

function readProducts() {
  const products = readJson(PRODUCTS_FILE);
  return Array.isArray(products) ? products.map((item, index) => normalizeProduct(item, index, products)) : [];
}

function writeProducts(products) {
  const normalized = Array.isArray(products) ? products.map((item, index) => normalizeProduct(item, index, products)) : [];
  writeJson(PRODUCTS_FILE, normalized);
  return normalized;
}

ensureDataFiles();

app.post('/api/login', (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: 'Usuário e senha são obrigatórios.' });
  }

  const users = readJson(USERS_FILE);
  const user = users.find((item) => item.username === username && item.password === password);
  if (!user) {
    return res.status(401).json({ error: 'Credenciais inválidas.' });
  }

  res.json({ success: true, user: { id: user.id, username: user.username } });
});

app.get('/api/products', (req, res) => {
  res.json(readProducts());
});

app.post('/api/products', (req, res) => {
  const products = readProducts();
  const product = req.body;
  if (!product.name || !product.price) {
    return res.status(400).json({ error: 'Nome e preço são obrigatórios.' });
  }
  product.id = products.length ? Math.max(...products.map((item) => item.id || 0)) + 1 : 1;
  product.code = product.code || generateProductCode(products);
  products.push(normalizeProduct(product, products.length, products));
  writeProducts(products);
  res.json(products[products.length - 1]);
});

app.put('/api/products/:id', (req, res) => {
  const products = readProducts();
  const id = Number(req.params.id);
  const index = products.findIndex((item) => item.id === id);
  if (index === -1) {
    return res.status(404).json({ error: 'Produto não encontrado.' });
  }
  products[index] = normalizeProduct({ ...products[index], ...req.body, id }, index, products);
  writeProducts(products);
  res.json(products[index]);
});

app.delete('/api/products/:id', (req, res) => {
  const products = readProducts();
  const id = Number(req.params.id);
  const filtered = products.filter((item) => item.id !== id);
  writeProducts(filtered);
  res.json({ success: true });
});

app.get('/api/promotions', (req, res) => {
  const promotions = readJson(PROMOS_FILE);
  res.json(promotions);
});

app.post('/api/promotions', (req, res) => {
  const promotions = readJson(PROMOS_FILE);
  const promo = req.body;
  if (!promo.title || !promo.discount) {
    return res.status(400).json({ error: 'Título e desconto são obrigatórios.' });
  }
  promo.id = promotions.length ? Math.max(...promotions.map((item) => item.id || 0)) + 1 : 1;
  promotions.push(promo);
  writeJson(PROMOS_FILE, promotions);
  res.json(promo);
});

app.delete('/api/promotions/:id', (req, res) => {
  const promotions = readJson(PROMOS_FILE);
  const id = Number(req.params.id);
  const filtered = promotions.filter((item) => item.id !== id);
  writeJson(PROMOS_FILE, filtered);
  res.json({ success: true });
});

app.get('/api/stock/movements', (req, res) => {
  res.json(readJson(MOVEMENTS_FILE));
});

app.post('/api/stock/movements', (req, res) => {
  const movements = readJson(MOVEMENTS_FILE);
  const movement = req.body;
  if (!movement.productId || !movement.type || !movement.quantity) {
    return res.status(400).json({ error: 'Movimentação incompleta.' });
  }
  movement.id = movements.length ? Math.max(...movements.map((item) => item.id || 0)) + 1 : 1;
  movements.unshift(movement);
  writeJson(MOVEMENTS_FILE, movements);
  res.json(movement);
});

app.get('/api/stock/summary', (req, res) => {
  const products = readProducts();
  const totalProducts = products.length;
  const totalItems = products.reduce((sum, item) => sum + Number(item.stockQuantity || 0), 0);
  const lowCount = products.filter((item) => Number(item.stockQuantity || 0) > 0 && Number(item.stockQuantity || 0) <= Number(item.minStock || 0)).length;
  const zeroCount = products.filter((item) => Number(item.stockQuantity || 0) <= 0).length;

  res.json({ totalProducts, totalItems, lowCount, zeroCount });
});

app.listen(PORT, () => {
  console.log(`Servidor rodando em http://localhost:${PORT}`);
});
