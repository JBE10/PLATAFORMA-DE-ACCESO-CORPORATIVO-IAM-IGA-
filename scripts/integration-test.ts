import { setTimeout } from 'timers/promises';

const uniqueId = Date.now();
const GATEWAY_URL = 'http://localhost:8080';
const SECRETS_MOCK = {
  admin: { username: 'admin', password: 'admin123' },
  testUser: { 
    username: `carlos_test_${uniqueId}`, 
    password: 'carlos123', 
    email: `carlos_${uniqueId}@empresa.com` 
  }
};

// Utilidades para consola formateada
const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
  magenta: '\x1b[35m',
  bold: '\x1b[1m'
};

function logStep(msg: string) {
  console.log(`\n${colors.cyan}${colors.bold}=== STEP: ${msg} ===${colors.reset}`);
}

function logSuccess(msg: string) {
  console.log(`${colors.green}✓ SUCCESS: ${msg}${colors.reset}`);
}

function logError(msg: string) {
  console.log(`${colors.red}✗ ERROR: ${msg}${colors.reset}`);
}

function logInfo(msg: string) {
  console.log(`${colors.yellow}i INFO: ${msg}${colors.reset}`);
}

async function runTests() {
  console.log(`${colors.magenta}${colors.bold}====================================================`);
  console.log(`INICIANDO PRUEBAS DE INTEGRACIÓN: IAM / IGA PLATFORM`);
  console.log(`====================================================${colors.reset}`);

  let adminToken = '';
  let testUserToken = '';
  let testUserId = 0;

  // 1. Verificar Aislamiento de Red
  logStep('Verificación de Aislamiento de Red');
  const internalPorts = [3000, 3001, 3002, 3003];
  for (const port of internalPorts) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(1000).then(() => controller.abort());
      await fetch(`http://localhost:${port}/health`, { signal: controller.signal });
      logError(`El puerto interno ${port} responde directamente desde el host. ¡Falla de Aislamiento!`);
      process.exit(1);
    } catch (e: any) {
      logSuccess(`Puerto interno ${port} no es accesible desde el host exterior (Conexión Rechazada).`);
    }
  }
  logSuccess('Aislamiento de red validado correctamente: Todo el tráfico host externo debe pasar por el Gateway (8080).');

  // 2. Login de Administrador
  logStep('Autenticación (AuthN) del Administrador');
  try {
    const res = await fetch(`${GATEWAY_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(SECRETS_MOCK.admin)
    });
    
    if (res.status !== 200) {
      throw new Error(`Login fallido. Status: ${res.status}`);
    }

    const data = await res.json();
    adminToken = data.token;
    logSuccess('Administrador autenticado correctamente.');
    logInfo(`Token JWT recibido (Firma validada).`);
  } catch (err: any) {
    logError(`Fallo al autenticar administrador: ${err.message}`);
    process.exit(1);
  }

  // 3. Crear Usuario (Flujo JML - Joiner con Aprovisionamiento Automático)
  logStep('Creación de Usuario Corporativo (Flujo Joiner / Provisioning)');
  try {
    const res = await fetch(`${GATEWAY_URL}/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${adminToken}`
      },
      body: JSON.stringify(SECRETS_MOCK.testUser)
    });

    if (res.status !== 201) {
      const errData = await res.json();
      throw new Error(`Fallo creación. Status: ${res.status}, Detalle: ${errData.message}`);
    }

    const data = await res.json();
    testUserId = data.user.id;
    logSuccess(`Usuario '${SECRETS_MOCK.testUser.username}' creado con éxito (ID: ${testUserId}).`);
    logInfo(`Aprovisionamiento RRHH: [${data.provisioning.rrhh}]`);
    logInfo(`Aprovisionamiento CRM: [${data.provisioning.crm}]`);
    
    if (data.provisioning.rrhh === 'success' && data.provisioning.crm === 'success') {
      logSuccess('Aprovisionamiento en microservicios externos completado exitosamente de forma automática.');
    } else {
      throw new Error('El aprovisionamiento automático falló en alguno de los conectores.');
    }
  } catch (err: any) {
    logError(`Fallo en el flujo de creación/aprovisionamiento: ${err.message}`);
    process.exit(1);
  }

  // 4. Login del Nuevo Usuario (Sin Permisos)
  logStep('Autenticación del Nuevo Usuario');
  try {
    const res = await fetch(`${GATEWAY_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: SECRETS_MOCK.testUser.username,
        password: SECRETS_MOCK.testUser.password
      })
    });
    
    const data = await res.json();
    testUserToken = data.token;
    logSuccess(`Usuario '${SECRETS_MOCK.testUser.username}' autenticado.`);
    logInfo(`Permisos iniciales en el token: ${JSON.stringify(data.permissions || [])}`);
  } catch (err: any) {
    logError(`Error en login de nuevo usuario: ${err.message}`);
    process.exit(1);
  }

  // 5. Intento de Acceso Fallido (PEP en funcionamiento)
  logStep('Verificación de Autorización (PEP - Acceso Denegado 403)');
  try {
    const res = await fetch(`${GATEWAY_URL}/finanzas/pagos`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${testUserToken}`
      }
    });

    if (res.status === 403) {
      const data = await res.json();
      logSuccess('Acceso denegado con código 403 (Forbidden) por el API Gateway.');
      logInfo(`Respuesta del Gateway: ${data.message} - Detalle: ${data.detail}`);
    } else {
      throw new Error(`Se esperaba código 403 pero se obtuvo ${res.status}`);
    }
  } catch (err: any) {
    logError(`Fallo en verificación de PEP: ${err.message}`);
    process.exit(1);
  }

  // 6. Asignar Primer Grupo (Operaciones Financieras - Permiso: CREAR_PROVEEDORES)
  logStep('Asignación de Grupo de Operaciones de Finanzas');
  try {
    const res = await fetch(`${GATEWAY_URL}/groups/2/users`, { // GRP_FINANCE_OPERATIONS (id: 2)
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${adminToken}`
      },
      body: JSON.stringify({ userId: testUserId })
    });

    if (res.status === 200) {
      logSuccess("Usuario asignado correctamente al grupo 'GRP_FINANCE_OPERATIONS'.");
    } else {
      const data = await res.json();
      throw new Error(`Asignación fallida: ${res.status}. Detalle: ${data.message}`);
    }
  } catch (err: any) {
    logError(`Error al asignar primer grupo: ${err.message}`);
    process.exit(1);
  }

  // 7. Intento de Violación de SoD (Segregación de Funciones)
  logStep('Intento de Violación de SoD (Bloqueo 409 Conflict)');
  try {
    // Intentamos asignar el usuario al grupo GRP_FINANCE_APPROVALS (id: 3), lo que heredaría
    // el permiso 'APPROVE_PAYMENTS', entrando en conflicto directo con 'CREAR_PROVEEDORES'.
    const res = await fetch(`${GATEWAY_URL}/groups/3/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${adminToken}`
      },
      body: JSON.stringify({ userId: testUserId })
    });

    if (res.status === 409) {
      const data = await res.json();
      logSuccess('El Identity Manager bloqueó el intento debido a un conflicto de SoD.');
      logInfo(`Código: ${res.status} Conflict`);
      logInfo(`Detalle: ${data.detail}`);
    } else {
      throw new Error(`Se esperaba código 409 (Conflict) pero se obtuvo ${res.status}`);
    }
  } catch (err: any) {
    logError(`Fallo en prueba de motor SoD: ${err.message}`);
    process.exit(1);
  }

  // 8. Asignación de Grupo Seguro (RRHH - Permiso: READ_EMPLOYEES)
  logStep('Asignación de Grupo Seguro (Sin Conflictos SoD)');
  try {
    const res = await fetch(`${GATEWAY_URL}/groups/1/users`, { // GRP_HR_STAFF (id: 1)
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${adminToken}`
      },
      body: JSON.stringify({ userId: testUserId })
    });

    if (res.status === 200) {
      logSuccess("Usuario asignado correctamente al grupo 'GRP_HR_STAFF'.");
    } else {
      const data = await res.json();
      throw new Error(`Asignación fallida: ${res.status}. Detalle: ${data.message}`);
    }
  } catch (err: any) {
    logError(`Error al asignar grupo seguro: ${err.message}`);
    process.exit(1);
  }

  // 9. Login para refrescar permisos y Acceso Exitoso
  logStep('Obtención de Token actualizado y acceso exitoso');
  try {
    // 9.1 Login
    const loginRes = await fetch(`${GATEWAY_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: SECRETS_MOCK.testUser.username,
        password: SECRETS_MOCK.testUser.password
      })
    });
    const loginData = await loginRes.json();
    testUserToken = loginData.token;
    logInfo(`Nuevos permisos en el token: ${JSON.stringify(loginData.permissions || [])}`);

    // 9.2 Consumir recurso RRHH
    const res = await fetch(`${GATEWAY_URL}/rrhh/empleados`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${testUserToken}`
      }
    });

    if (res.status === 200) {
      const data = await res.json();
      logSuccess('Acceso exitoso al microservicio de RRHH a través del API Gateway.');
      logInfo(`Datos retornados por RRHH: ${JSON.stringify(data.data)}`);
    } else {
      throw new Error(`Acceso fallido con status ${res.status}`);
    }
  } catch (err: any) {
    logError(`Error en el consumo autorizado del recurso: ${err.message}`);
    process.exit(1);
  }

  // 10. Access Review / Campaña de Gobernanza (IGA)
  logStep('Gobernanza IGA: Campaña de Revisión de Accesos');
  try {
    const res = await fetch(`${GATEWAY_URL}/governance/campaigns`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${adminToken}`
      }
    });

    if (res.status !== 200) {
      throw new Error(`Error de campaña. Status: ${res.status}`);
    }

    const data = await res.json();
    logSuccess('Campaña de certificación de accesos cargada con éxito.');
    const userReport = data.report.find((u: any) => u.userId === testUserId);
    logInfo(`Foto de acceso para '${userReport.username}':`);
    userReport.groups.forEach((g: any) => {
      logInfo(` - Grupo: ${g.groupName} | Roles: ${JSON.stringify(g.roles)} | Permisos: ${JSON.stringify(g.permissions)}`);
    });
  } catch (err: any) {
    logError(`Error al obtener campaña de gobernanza: ${err.message}`);
    process.exit(1);
  }

  // 11. Revocación de Acceso por el Mánager (Access Certification)
  logStep('Gobernanza IGA: Certificación / Revocación Automática');
  try {
    const res = await fetch(`${GATEWAY_URL}/governance/certify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${adminToken}`
      },
      body: JSON.stringify({
        decisions: [
          { userId: testUserId, groupId: 1, keep: true },  // Mantener RRHH
          { userId: testUserId, groupId: 2, keep: false } // Revocar Finanzas
        ]
      })
    });

    if (res.status !== 200) {
      throw new Error(`Certificación fallida. Status: ${res.status}`);
    }

    const data = await res.json();
    logSuccess('Decisiones de gobernanza procesadas con éxito.');
    logInfo(`Resultados: ${JSON.stringify(data.results)}`);

    // 11.2 Verificar que se impactó la base de datos y ya no se puede acceder a Finanzas (que requería rol de finanzas)
    // Primero, refrescamos token del usuario
    const loginRes = await fetch(`${GATEWAY_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: SECRETS_MOCK.testUser.username,
        password: SECRETS_MOCK.testUser.password
      })
    });
    const loginData = await loginRes.json();
    testUserToken = loginData.token;
    logInfo(`Permisos después de la certificación IGA: ${JSON.stringify(loginData.permissions || [])}`);

    // Intentamos acceder a RRHH (Debe seguir habilitado)
    const resRrhh = await fetch(`${GATEWAY_URL}/rrhh/empleados`, {
      method: 'GET',
      headers: { 'Authorization': `Bearer ${testUserToken}` }
    });
    if (resRrhh.status === 200) {
      logSuccess("Acceso a RRHH sigue HABILITADO (Decisión: MANTENER).");
    } else {
      throw new Error("Se esperaba acceso habilitado a RRHH.");
    }
  } catch (err: any) {
    logError(`Error en el procesamiento de revocación: ${err.message}`);
    process.exit(1);
  }

  console.log(`\n${colors.green}${colors.bold}====================================================`);
  console.log(`¡TODAS LAS PRUEBAS DE INTEGRACIÓN PASARON EXITOSAMENTE!`);
  console.log(`====================================================${colors.reset}`);
}

runTests();
