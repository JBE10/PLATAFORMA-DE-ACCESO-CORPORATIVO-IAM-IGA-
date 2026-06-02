// Mock server for v0 preview - simulates the full backend
import express, { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import path from 'path';

const app = express();
const port = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

const JWT_SECRET = 'super_secret_shared_key_123';

// Mock data storage (in-memory)
const mockUsers = [
  { id: 1, username: 'admin', email: 'admin@empresa.com', password: 'admin123' },
  { id: 2, username: 'carlos_test', email: 'carlos@empresa.com', password: 'carlos123' },
  { id: 3, username: 'pedro_test', email: 'pedro@empresa.com', password: 'pedro123' }
];

const mockGroups = [
  { id: 1, name: 'GRP_HR_STAFF', description: 'Personal de RRHH' },
  { id: 2, name: 'GRP_FINANCE_OPERATIONS', description: 'Finanzas Operaciones' },
  { id: 3, name: 'GRP_FINANCE_APPROVALS', description: 'Finanzas Aprobaciones' },
  { id: 4, name: 'GRP_CRM_STAFF', description: 'Ventas y CRM' },
  { id: 5, name: 'GRP_SYS_ADMINS', description: 'Administradores globales' }
];

const mockRoles = [
  { id: 1, name: 'ROLE_HR_USER', permissions: ['READ_EMPLOYEES'] },
  { id: 2, name: 'ROLE_HR_MANAGER', permissions: ['READ_EMPLOYEES', 'READ_SALARIES'] },
  { id: 3, name: 'ROLE_FINANCE_CLERK', permissions: ['READ_PAYMENTS', 'CREAR_PROVEEDORES'] },
  { id: 4, name: 'ROLE_FINANCE_MANAGER', permissions: ['READ_PAYMENTS', 'APPROVE_PAYMENTS'] },
  { id: 5, name: 'ROLE_CRM_USER', permissions: ['READ_CLIENTS'] },
  { id: 6, name: 'ROLE_SYS_ADMIN', permissions: ['ADMIN_ACCESS'] }
];

// User-Group assignments
let userGroups: { userId: number; groupId: number }[] = [
  { userId: 1, groupId: 5 } // admin is in SYS_ADMINS
];

// Group-Role assignments
let groupRoles: { groupId: number; roleId: number }[] = [
  { groupId: 5, roleId: 6 } // SYS_ADMINS has ROLE_SYS_ADMIN
];

// SoD (Segregation of Duties) Rules
const sodRules = [
  { 
    name: 'Segregacion de Creacion y Aprobacion de Pagos',
    conflictingPermissions: ['CREAR_PROVEEDORES', 'APPROVE_PAYMENTS'],
    description: 'Un usuario no puede crear proveedores y aprobar pagos simultaneamente'
  }
];

// Helper to get user permissions
function getUserPermissions(userId: number): string[] {
  const userGroupIds = userGroups.filter(ug => ug.userId === userId).map(ug => ug.groupId);
  const roleIds = groupRoles.filter(gr => userGroupIds.includes(gr.groupId)).map(gr => gr.roleId);
  const permissions = new Set<string>();
  roleIds.forEach(roleId => {
    const role = mockRoles.find(r => r.id === roleId);
    if (role) {
      role.permissions.forEach(p => permissions.add(p));
    }
  });
  return Array.from(permissions);
}

// Helper to get user groups with roles and permissions
function getUserGroupsWithDetails(userId: number) {
  const userGroupIds = userGroups.filter(ug => ug.userId === userId).map(ug => ug.groupId);
  return userGroupIds.map(groupId => {
    const group = mockGroups.find(g => g.id === groupId);
    const roleIds = groupRoles.filter(gr => gr.groupId === groupId).map(gr => gr.roleId);
    const roles = roleIds.map(rid => mockRoles.find(r => r.id === rid)?.name || '');
    const permissions = new Set<string>();
    roleIds.forEach(rid => {
      const role = mockRoles.find(r => r.id === rid);
      if (role) role.permissions.forEach(p => permissions.add(p));
    });
    return {
      groupId,
      groupName: group?.name || '',
      roles,
      permissions: Array.from(permissions)
    };
  });
}

// Check SoD violations
function checkSoDViolation(currentPermissions: string[], newPermissions: string[]): { violation: boolean; rule?: typeof sodRules[0] } {
  const allPermissions = [...currentPermissions, ...newPermissions];
  for (const rule of sodRules) {
    const hasAll = rule.conflictingPermissions.every(p => allPermissions.includes(p));
    if (hasAll) {
      return { violation: true, rule };
    }
  }
  return { violation: false };
}

// Auth middleware
function authMiddleware(requiredPermission: string | null) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!requiredPermission) {
      return next();
    }

    const authHeader = req.headers['authorization'];
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ status: 'error', message: 'Acceso Denegado: Token Bearer ausente' });
    }

    const token = authHeader.split(' ')[1];
    try {
      const payload = jwt.verify(token, JWT_SECRET) as any;
      (req as any).user = payload;
      
      const permissions: string[] = payload.permissions || [];
      if (!permissions.includes(requiredPermission)) {
        return res.status(403).json({
          status: 'error',
          error_type: 'AuthY_Denied',
          message: 'Acceso Prohibido (Forbidden)',
          detail: `No cuentas con el permiso requerido: '${requiredPermission}'`
        });
      }
      next();
    } catch (err: any) {
      return res.status(401).json({ status: 'error', message: `Token invalido o expirado: ${err.message}` });
    }
  };
}

// === ROUTES ===

// Login
app.post('/auth/login', (req: Request, res: Response) => {
  const { username, password } = req.body;
  const user = mockUsers.find(u => u.username === username && u.password === password);
  
  if (!user) {
    return res.status(401).json({ status: 'error', message: 'Credenciales invalidas' });
  }

  const permissions = getUserPermissions(user.id);
  const groups = getUserGroupsWithDetails(user.id);
  const roles = groups.flatMap(g => g.roles);

  const token = jwt.sign({
    sub: user.id,
    username: user.username,
    email: user.email,
    groups: groups.map(g => g.groupName),
    roles,
    permissions,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + (60 * 60) // 1 hour
  }, JWT_SECRET);

  res.json({ status: 'success', token });
});

// RRHH endpoints
app.get('/rrhh/empleados', authMiddleware('READ_EMPLOYEES'), (req: Request, res: Response) => {
  res.json({
    status: 'success',
    data: [
      { id: 1, nombre: 'Ana Martinez', departamento: 'Desarrollo', cargo: 'Senior Developer' },
      { id: 2, nombre: 'Carlos Lopez', departamento: 'Operaciones', cargo: 'Analista' },
      { id: 3, nombre: 'Maria Garcia', departamento: 'RRHH', cargo: 'Coordinadora' }
    ]
  });
});

app.get('/rrhh/salarios', authMiddleware('READ_SALARIES'), (req: Request, res: Response) => {
  res.json({
    status: 'success',
    data: [
      { empleadoId: 1, salarioBruto: 85000, moneda: 'USD' },
      { empleadoId: 2, salarioBruto: 52000, moneda: 'USD' },
      { empleadoId: 3, salarioBruto: 48000, moneda: 'USD' }
    ]
  });
});

// Finanzas endpoints
app.get('/finanzas/pagos', authMiddleware('READ_PAYMENTS'), (req: Request, res: Response) => {
  res.json({
    status: 'success',
    data: [
      { id: 101, proveedor: 'AWS', monto: 1500.00, estado: 'Pendiente', moneda: 'USD' },
      { id: 102, proveedor: 'Azure', monto: 2300.00, estado: 'Aprobado', moneda: 'USD' },
      { id: 103, proveedor: 'Office Supplies Inc', monto: 450.00, estado: 'Pendiente', moneda: 'USD' }
    ]
  });
});

app.post('/finanzas/pagos', authMiddleware('APPROVE_PAYMENTS'), (req: Request, res: Response) => {
  const { id } = req.body;
  res.json({
    status: 'success',
    message: `Pago ${id} aprobado exitosamente`,
    data: { pagoId: id, nuevoEstado: 'Aprobado', aprobadoPor: (req as any).user.username }
  });
});

// CRM endpoints
app.get('/crm/clientes', authMiddleware('READ_CLIENTS'), (req: Request, res: Response) => {
  res.json({
    status: 'success',
    data: [
      { id: 1, nombre: 'Acme Corp', contacto: 'John Smith', email: 'john@acme.com' },
      { id: 2, nombre: 'Globex Inc', contacto: 'Jane Doe', email: 'jane@globex.com' },
      { id: 3, nombre: 'TechStart LLC', contacto: 'Bob Wilson', email: 'bob@techstart.com' }
    ]
  });
});

// Admin: Create user
app.post('/users', authMiddleware('ADMIN_ACCESS'), (req: Request, res: Response) => {
  const { username, email, password } = req.body;
  
  if (mockUsers.find(u => u.username === username)) {
    return res.status(400).json({ status: 'error', message: 'El usuario ya existe' });
  }

  const newUser = {
    id: mockUsers.length + 1,
    username,
    email,
    password
  };
  mockUsers.push(newUser);

  res.status(201).json({
    status: 'success',
    message: `Usuario '${username}' creado exitosamente`,
    user: { id: newUser.id, username, email },
    provisioning: { rrhh: 'success', crm: 'success' }
  });
});

// Admin: Assign user to group
app.post('/groups/:groupId/users', authMiddleware('ADMIN_ACCESS'), (req: Request, res: Response) => {
  const groupId = parseInt(req.params.groupId);
  const { userId } = req.body;

  // Check if already assigned
  if (userGroups.find(ug => ug.userId === userId && ug.groupId === groupId)) {
    return res.json({ status: 'success', message: 'Usuario ya pertenece a este grupo' });
  }

  // Check SoD
  const currentPermissions = getUserPermissions(userId);
  const groupRoleIds = groupRoles.filter(gr => gr.groupId === groupId).map(gr => gr.roleId);
  const newPermissions: string[] = [];
  groupRoleIds.forEach(rid => {
    const role = mockRoles.find(r => r.id === rid);
    if (role) newPermissions.push(...role.permissions);
  });

  const sodCheck = checkSoDViolation(currentPermissions, newPermissions);
  if (sodCheck.violation && sodCheck.rule) {
    return res.status(409).json({
      status: 'error',
      error_type: 'SoD_Violation',
      message: 'Violacion de Segregacion de Funciones detectada',
      detail: `${sodCheck.rule.description}. Permisos en conflicto: ${sodCheck.rule.conflictingPermissions.join(' y ')}`
    });
  }

  userGroups.push({ userId, groupId });
  const group = mockGroups.find(g => g.id === groupId);
  res.json({ status: 'success', message: `Usuario asignado al grupo ${group?.name}` });
});

// Admin: Assign role to group
app.post('/groups/:groupId/roles', authMiddleware('ADMIN_ACCESS'), (req: Request, res: Response) => {
  const groupId = parseInt(req.params.groupId);
  const { roleId } = req.body;

  // Check if already assigned
  if (groupRoles.find(gr => gr.groupId === groupId && gr.roleId === roleId)) {
    return res.json({ status: 'success', message: 'El grupo ya tiene este rol asignado' });
  }

  // Check SoD for all users in this group
  const usersInGroup = userGroups.filter(ug => ug.groupId === groupId).map(ug => ug.userId);
  const newRole = mockRoles.find(r => r.id === parseInt(String(roleId)));
  
  for (const userId of usersInGroup) {
    const currentPermissions = getUserPermissions(userId);
    const sodCheck = checkSoDViolation(currentPermissions, newRole?.permissions || []);
    if (sodCheck.violation && sodCheck.rule) {
      const user = mockUsers.find(u => u.id === userId);
      return res.status(409).json({
        status: 'error',
        error_type: 'SoD_Violation',
        message: 'Violacion de Segregacion de Funciones detectada',
        detail: `El usuario '${user?.username}' ya posee permisos que entran en conflicto. ${sodCheck.rule.description}. Permisos en conflicto: ${sodCheck.rule.conflictingPermissions.join(' y ')}`
      });
    }
  }

  groupRoles.push({ groupId, roleId: parseInt(String(roleId)) });
  const role = mockRoles.find(r => r.id === parseInt(String(roleId)));
  const group = mockGroups.find(g => g.id === groupId);
  res.json({ status: 'success', message: `Rol ${role?.name} asignado al grupo ${group?.name}` });
});

// Governance: Get campaign
app.get('/governance/campaigns', authMiddleware('ADMIN_ACCESS'), (req: Request, res: Response) => {
  const report = mockUsers.map(user => ({
    userId: user.id,
    username: user.username,
    email: user.email,
    groups: getUserGroupsWithDetails(user.id)
  }));

  res.json({ status: 'success', report });
});

// Governance: Apply certification
app.post('/governance/certify', authMiddleware('ADMIN_ACCESS'), (req: Request, res: Response) => {
  const { decisions } = req.body;
  
  let revoked = 0;
  for (const decision of decisions) {
    if (!decision.keep) {
      // Remove user from group
      userGroups = userGroups.filter(ug => !(ug.userId === decision.userId && ug.groupId === decision.groupId));
      revoked++;
    }
  }

  res.json({ 
    status: 'success', 
    message: `Certificacion aplicada. ${revoked} acceso(s) revocado(s).` 
  });
});

// Serve index.html for SPA
app.get('*', (req: Request, res: Response) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

app.listen(port, () => {
  console.log(`Aegis Identity Mock Server running on port ${port}`);
});
