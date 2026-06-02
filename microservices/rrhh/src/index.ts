import express from 'express';

const app = express();
const port = process.env.PORT || 3001;

app.use(express.json());

// Base de datos de aprovisionamiento en memoria
const localAccounts = [
  { username: 'admin', email: 'admin@empresa.com', status: 'active', provisionedAt: new Date().toISOString() }
];

const empleados = [
  { id: 1, nombre: 'Juan Pérez', puesto: 'Analista de Sistemas' },
  { id: 2, nombre: 'Ana Gómez', puesto: 'Gerente de Finanzas' },
  { id: 3, nombre: 'Carlos López', puesto: 'Desarrollador Senior' }
];

const salarios = [
  { id: 1, nombre: 'Juan Pérez', salario: 2500 },
  { id: 2, nombre: 'Ana Gómez', salario: 5000 },
  { id: 3, nombre: 'Carlos López', salario: 3800 }
];

// Logger middleware
app.use((req, res, next) => {
  console.log(`[RRHH Service] ${req.method} ${req.url} - IP: ${req.ip}`);
  next();
});

// Endpoint: Ver empleados
app.get('/empleados', (req, res) => {
  res.json({
    status: 'success',
    data: empleados
  });
});

// Endpoint: Ver salarios
app.get('/salarios', (req, res) => {
  res.json({
    status: 'success',
    data: salarios
  });
});

// Endpoint: Aprovisionar usuario (JML - Joiner)
app.post('/provision', (req, res) => {
  const { username, email } = req.body;
  
  if (!username || !email) {
    console.error(`[RRHH Provisioning] Error: datos incompletos.`, req.body);
    return res.status(400).json({ status: 'error', message: 'Datos incompletos' });
  }

  // Verificar si ya existe
  if (localAccounts.some(acc => acc.username === username)) {
    console.warn(`[RRHH Provisioning] Usuario '${username}' ya tiene cuenta local.`);
    return res.status(200).json({ status: 'success', message: 'El usuario ya está aprovisionado' });
  }

  const newAccount = {
    username,
    email,
    status: 'active',
    provisionedAt: new Date().toISOString()
  };

  localAccounts.push(newAccount);
  console.log(`[RRHH Provisioning] ¡Usuario '${username}' APROVISIONADO con éxito! Cuentas totales:`, localAccounts.length);

  res.status(201).json({
    status: 'success',
    message: 'Cuenta de RRHH creada exitosamente (Aprovisionamiento automático)',
    account: newAccount
  });
});

// Endpoint de salud
app.get('/health', (req, res) => {
  res.json({ status: 'OK', service: 'rrhh' });
});

app.listen(port, () => {
  console.log(`🚀 Microservicio de RRHH escuchando en puerto ${port}`);
});
