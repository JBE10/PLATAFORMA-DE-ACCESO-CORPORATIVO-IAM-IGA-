import express from 'express';
import { login } from './controllers/auth.js';
import { createUser, createGroup, addUserToGroup, addRoleToGroup } from './controllers/admin.js';
import { getAccessCampaign, certifyAccess } from './controllers/governance.js';

const app = express();
const port = process.env.PORT || 3000;

app.use(express.json());

// Logger middleware
app.use((req, res, next) => {
  console.log(`[Identity Manager] ${req.method} ${req.url}`);
  next();
});

// Rutas de Autenticación
app.post('/auth/login', login);

// Rutas de Administración
app.post('/users', createUser);
app.post('/groups', createGroup);
app.post('/groups/:id/users', addUserToGroup);
app.post('/groups/:id/roles', addRoleToGroup);

// Rutas de Gobernanza (IGA)
app.get('/governance/campaigns', getAccessCampaign);
app.post('/governance/certify', certifyAccess);

// Endpoint de salud
app.get('/health', (req, res) => {
  res.json({ status: 'OK', service: 'identity-manager' });
});

app.listen(port, () => {
  console.log(`🚀 Core Identity Manager escuchando en el puerto ${port}`);
});
