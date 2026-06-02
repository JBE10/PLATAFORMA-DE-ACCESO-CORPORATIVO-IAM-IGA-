import express from 'express';

const app = express();
const port = process.env.PORT || 3002;

app.use(express.json());

// Logger middleware
app.use((req, res, next) => {
  console.log(`[FINANZAS Service] ${req.method} ${req.url} - IP: ${req.ip}`);
  next();
});

const pagos = [
  { id: 101, proveedor: 'Amazon Web Services', monto: 1500.00, estado: 'PENDIENTE' },
  { id: 102, proveedor: 'Google Cloud', monto: 2300.00, estado: 'APROBADO' },
  { id: 103, proveedor: 'Office Supplies Inc', monto: 450.00, estado: 'PENDIENTE' }
];

// Endpoint: Ver pagos
app.get('/pagos', (req, res) => {
  res.json({
    status: 'success',
    data: pagos
  });
});

// Endpoint: Aprobar pago (POST /pagos)
app.post('/pagos', (req, res) => {
  const { id } = req.body;
  if (!id) {
    return res.status(400).json({ status: 'error', message: 'ID de pago requerido' });
  }

  const pago = pagos.find(p => p.id === Number(id));
  if (!pago) {
    return res.status(404).json({ status: 'error', message: 'Pago no encontrado' });
  }

  if (pago.estado === 'APROBADO') {
    return res.status(400).json({ status: 'error', message: 'El pago ya se encuentra aprobado' });
  }

  pago.estado = 'APROBADO';
  console.log(`[FINANZAS Service] Pago con ID ${id} aprobado con éxito.`);

  res.json({
    status: 'success',
    message: `Pago con ID ${id} aprobado exitosamente.`,
    data: pago
  });
});

// Endpoint de salud
app.get('/health', (req, res) => {
  res.json({ status: 'OK', service: 'finanzas' });
});

app.listen(port, () => {
  console.log(`🚀 Microservicio de Finanzas escuchando en puerto ${port}`);
});
