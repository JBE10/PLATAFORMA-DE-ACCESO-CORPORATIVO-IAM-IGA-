import express, { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';

dotenv.config();

const app = express();
const port = process.env.PORT || 8080;

app.use(express.json());
app.use(express.static('public'));

const JWT_SECRET = process.env.JWT_SECRET || 'super_secret_shared_key_123';
const IDENTITY_MANAGER_URL = process.env.IDENTITY_MANAGER_URL || 'http://identity-manager:3000';
const RRHH_URL = process.env.RRHH_URL || 'http://rrhh:3001';
const FINANZAS_URL = process.env.FINANZAS_URL || 'http://finanzas:3002';
const CRM_URL = process.env.CRM_URL || 'http://crm:3003';

// Logger de Gateway
app.use((req, res, next) => {
  console.log(`[API Gateway] Interceptado: ${req.method} ${req.url}`);
  next();
});

// Definición de Reglas de Ruteo y Autorización (PEP)
interface ProxyRoute {
  pattern: RegExp;
  method: string;
  requiredPermission: string | null; // null si es público
  targetBaseUrl: string;
  rewritePath: (path: string) => string;
}

const routes: ProxyRoute[] = [
  // Ruta pública de Login
  {
    pattern: /^\/auth\/login$/,
    method: 'POST',
    requiredPermission: null,
    targetBaseUrl: IDENTITY_MANAGER_URL,
    rewritePath: (path) => path
  },
  // Endpoints RRHH
  {
    pattern: /^\/rrhh\/empleados$/,
    method: 'GET',
    requiredPermission: 'READ_EMPLOYEES',
    targetBaseUrl: RRHH_URL,
    rewritePath: () => '/empleados'
  },
  {
    pattern: /^\/rrhh\/salarios$/,
    method: 'GET',
    requiredPermission: 'READ_SALARIES',
    targetBaseUrl: RRHH_URL,
    rewritePath: () => '/salarios'
  },
  // Endpoints Finanzas
  {
    pattern: /^\/finanzas\/pagos$/,
    method: 'GET',
    requiredPermission: 'READ_PAYMENTS',
    targetBaseUrl: FINANZAS_URL,
    rewritePath: () => '/pagos'
  },
  {
    pattern: /^\/finanzas\/pagos$/,
    method: 'POST',
    requiredPermission: 'APPROVE_PAYMENTS',
    targetBaseUrl: FINANZAS_URL,
    rewritePath: () => '/pagos'
  },
  // Endpoints CRM
  {
    pattern: /^\/crm\/clientes$/,
    method: 'GET',
    requiredPermission: 'READ_CLIENTS',
    targetBaseUrl: CRM_URL,
    rewritePath: () => '/clientes'
  },
  // Endpoints administrativos de Identity Manager (Administración del Core)
  {
    pattern: /^\/users$/,
    method: 'POST',
    requiredPermission: 'ADMIN_ACCESS',
    targetBaseUrl: IDENTITY_MANAGER_URL,
    rewritePath: (path) => path
  },
  {
    pattern: /^\/groups$/,
    method: 'POST',
    requiredPermission: 'ADMIN_ACCESS',
    targetBaseUrl: IDENTITY_MANAGER_URL,
    rewritePath: (path) => path
  },
  {
    pattern: /^\/groups\/[^\/]+\/users$/,
    method: 'POST',
    requiredPermission: 'ADMIN_ACCESS',
    targetBaseUrl: IDENTITY_MANAGER_URL,
    rewritePath: (path) => path
  },
  {
    pattern: /^\/groups\/[^\/]+\/roles$/,
    method: 'POST',
    requiredPermission: 'ADMIN_ACCESS',
    targetBaseUrl: IDENTITY_MANAGER_URL,
    rewritePath: (path) => path
  },
  // Endpoints de Gobernanza en Identity Manager
  {
    pattern: /^\/governance\/campaigns$/,
    method: 'GET',
    requiredPermission: 'ADMIN_ACCESS',
    targetBaseUrl: IDENTITY_MANAGER_URL,
    rewritePath: (path) => path
  },
  {
    pattern: /^\/governance\/certify$/,
    method: 'POST',
    requiredPermission: 'ADMIN_ACCESS',
    targetBaseUrl: IDENTITY_MANAGER_URL,
    rewritePath: (path) => path
  }
];

// Lógica Core de Interceptación y Proxying
app.use(async (req: Request, res: Response) => {
  const { path, method } = req;

  // 1. Encontrar la regla correspondiente
  const routeRule = routes.find(r => r.pattern.test(path) && r.method === method);

  if (!routeRule) {
    console.warn(`[API Gateway] Ruta o método no soportado: ${method} ${path}`);
    return res.status(404).json({ status: 'error', message: 'Ruta no encontrada en el API Gateway' });
  }

  // 2. Validación y Autorización (si aplica)
  let userPayload: any = null;

  if (routeRule.requiredPermission !== null) {
    const authHeader = req.headers['authorization'];
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      console.warn(`[API Gateway - PEP] Bloqueado 401: Token ausente en ${method} ${path}`);
      return res.status(401).json({ status: 'error', message: 'Acceso Denegado: Token Bearer ausente' });
    }

    const token = authHeader.split(' ')[1];

    try {
      // Validar Firma y Expiración del Token
      userPayload = jwt.verify(token, JWT_SECRET);
    } catch (err: any) {
      console.warn(`[API Gateway - PEP] Bloqueado 401: Token inválido. Razón: ${err.message}`);
      return res.status(401).json({ status: 'error', message: `Token inválido o expirado: ${err.message}` });
    }

    // Validar Autorización de Permisos (RBAC check)
    const permissions: string[] = userPayload.permissions || [];
    const hasPermission = permissions.includes(routeRule.requiredPermission);

    if (!hasPermission) {
      console.warn(`[API Gateway - PEP] Bloqueado 403: Usuario '${userPayload.username}' carece de permiso '${routeRule.requiredPermission}' para acceder a ${method} ${path}`);
      return res.status(403).json({
        status: 'error',
        error_type: 'AuthY_Denied',
        message: 'Acceso Prohibido (Forbidden)',
        detail: `No cuentas con el permiso requerido: '${routeRule.requiredPermission}'`
      });
    }

    console.log(`[API Gateway - PEP] Autorizado: Usuario '${userPayload.username}' con permiso '${routeRule.requiredPermission}' accede a ${method} ${path}`);
  } else {
    console.log(`[API Gateway] Autorizado: Ruta pública '${method} ${path}'`);
  }

  // 3. Proxying de la Petición
  const targetPath = routeRule.rewritePath(path);
  const targetUrl = `${routeRule.targetBaseUrl}${targetPath}`;

  console.log(`[API Gateway Proxy] Redirigiendo petición a: ${targetUrl}`);

  try {
    // Copiar cabeceras necesarias
    const headers: any = {
      'Content-Type': 'application/json'
    };

    // Si había token válido, pasarlo al servicio interno (útil por si requiere conocer la identidad del solicitante)
    const authHeader = req.headers['authorization'];
    if (authHeader) {
      headers['Authorization'] = authHeader;
    }

    // Configurar fetch options
    const fetchOptions: any = {
      method: method,
      headers: headers
    };

    if (method !== 'GET' && method !== 'DELETE') {
      fetchOptions.body = JSON.stringify(req.body);
    }

    const response = await fetch(targetUrl, fetchOptions);
    const responseData = await response.json();

    // Copiar el estado de la respuesta y retornar los datos del microservicio
    return res.status(response.status).json(responseData);

  } catch (err: any) {
    console.error(`[API Gateway Proxy] Error de red al comunicarse con ${targetUrl}:`, err.message);
    return res.status(502).json({
      status: 'error',
      message: 'Bad Gateway: Error al comunicarse con el microservicio interno',
      detail: err.message
    });
  }
});

app.listen(port, () => {
  console.log(`🛡️ API Gateway (PEP) escuchando en puerto ${port}`);
});
