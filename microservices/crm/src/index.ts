import express from 'express';

const app = express();
const port = process.env.PORT || 3003;

app.use(express.json());

// Base de datos de aprovisionamiento en memoria
const localAccounts = [
  { username: 'admin', email: 'admin@empresa.com', status: 'active', provisionedAt: new Date().toISOString() }
];

const clientes = [
  { id: 501, nombre: 'Acme Corp', contacto: 'correo@acme.com', industria: 'Manufactura' },
  { id: 502, nombre: 'Globex Inc', contacto: 'ventas@globex.com', industria: 'Tecnología' },
  { id: 503, nombre: 'Initech', contacto: 'soporte@initech.com', industria: 'Servicios' }
];

// Logger middleware
app.use((req, res, next) => {
  console.log(`[CRM Service] ${req.method} ${req.url} - IP: ${req.ip}`);
  next();
});

// Endpoint: Ver clientes
app.get('/clientes', (req, res) => {
  res.json({
    status: 'success',
    data: clientes
  });
});

// Endpoint: Aprovisionar usuario (JML - Joiner)
app.post('/provision', (req, res) => {
  const { username, email } = req.body;
  
  if (!username || !email) {
    console.error(`[CRM Provisioning] Error: datos incompletos.`, req.body);
    return res.status(400).json({ status: 'error', message: 'Datos incompletos' });
  }

  // Verificar si ya existe
  if (localAccounts.some(acc => acc.username === username)) {
    console.warn(`[CRM Provisioning] Usuario '${username}' ya tiene cuenta local.`);
    return res.status(200).json({ status: 'success', message: 'El usuario ya está aprovisionado' });
  }

  const newAccount = {
    username,
    email,
    status: 'active',
    provisionedAt: new Date().toISOString()
  };

  localAccounts.push(newAccount);
  console.log(`[CRM Provisioning] ¡Usuario '${username}' APROVISIONADO con éxito! Cuentas totales:`, localAccounts.length);

  res.status(201).json({
    status: 'success',
    message: 'Cuenta de CRM creada exitosamente (Aprovisionamiento automático)',
    account: newAccount
  });
});

// Endpoint de salud
app.get('/health', (req, res) => {
  res.json({ status: 'OK', service: 'crm' });
});

app.listen(port, () => {
  console.log(`🚀 Microservicio de CRM escuchando en puerto ${port}`);
});
