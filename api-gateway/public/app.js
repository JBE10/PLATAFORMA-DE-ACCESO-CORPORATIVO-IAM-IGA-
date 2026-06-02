// app.js
// Lógica de cliente para la interfaz visual de IAM/IGA

let jwtToken = localStorage.getItem('iam_token') || '';
let userProfile = null;
let campaignReport = []; // Guardará el reporte actual de gobernanza para búsquedas de IDs

// --- Inicialización ---
document.addEventListener('DOMContentLoaded', () => {
    initApp();
    setupEventListeners();
});

function initApp() {
    if (jwtToken) {
        const decoded = parseJwt(jwtToken);
        if (decoded && decoded.exp * 1000 > Date.now()) {
            userProfile = decoded;
            showApp(true);
        } else {
            logout();
        }
    } else {
        showApp(false);
    }
}

// --- Rutas y Visualización ---
function showApp(isLoggedIn) {
    const loginContainer = document.getElementById('login-container');
    const appContainer = document.getElementById('app-container');

    if (isLoggedIn) {
        loginContainer.classList.remove('active-flex');
        loginContainer.classList.add('hide');
        appContainer.classList.remove('hide');
        appContainer.classList.add('active-flex');
        
        // Cargar detalles de perfil
        document.getElementById('profile-username').innerText = userProfile.username;
        const isAdmin = userProfile.permissions && userProfile.permissions.includes('ADMIN_ACCESS');
        document.getElementById('profile-role').innerText = isAdmin ? 'Administrador Core' : 'Usuario Normal';
        document.getElementById('user-avatar-char').innerText = userProfile.username.charAt(0).toUpperCase();

        // Mostrar/Ocultar pestañas administrativas según permisos
        const adminElements = document.querySelectorAll('.admin-only');
        adminElements.forEach(el => {
            if (isAdmin) {
                el.classList.remove('hide');
            } else {
                el.classList.add('hide');
            }
        });

        // Forzar pestaña por defecto Playground si el usuario común no es admin
        if (!isAdmin) {
            switchTab('tab-playground');
        } else {
            // Cargar datos iniciales
            loadGovernanceCampaignSilently();
        }

        // Cargar JWT en vista de inspección
        document.getElementById('raw-token-content').innerText = jwtToken;
        document.getElementById('decoded-token-content').innerText = JSON.stringify(userProfile, null, 2);

    } else {
        appContainer.classList.remove('active-flex');
        appContainer.classList.add('hide');
        loginContainer.classList.remove('hide');
        loginContainer.classList.add('active-flex');
    }
}

// --- Manejo de Eventos ---
function setupEventListeners() {
    // Formulario de Login
    document.getElementById('login-form').addEventListener('submit', handleLogin);

    // Navegación Sidebar Tabs
    const navItems = document.querySelectorAll('.nav-item');
    navItems.forEach(item => {
        item.addEventListener('click', (e) => {
            const tabId = item.getAttribute('data-tab');
            switchTab(tabId);
        });
    });

    // Cierre de Sesión
    document.getElementById('btn-logout').addEventListener('click', logout);

    // Formulario Crear Usuario (Joiner Flow)
    document.getElementById('create-user-form').addEventListener('submit', handleCreateUser);

    // Relaciones: Alternar Sub-pestañas
    const relTabBtns = document.querySelectorAll('.relation-tab-btn');
    relTabBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const relId = btn.getAttribute('data-rel');
            
            // Toggle active classes en cabeceras
            relTabBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');

            // Toggle active classes en bloques
            document.querySelectorAll('.relation-tab-content').forEach(c => {
                c.classList.remove('active-block');
            });
            document.getElementById(relId).classList.add('active-block');
        });
    });

    // Enviar relación Usuario a Grupo
    document.getElementById('user-group-form').addEventListener('submit', handleUserGroupSubmit);

    // Enviar relación Rol a Grupo
    document.getElementById('group-role-form').addEventListener('submit', handleGroupRoleSubmit);

    // Botón Recargar Campaña IGA
    document.getElementById('btn-load-campaign').addEventListener('click', loadGovernanceCampaign);
}

// --- Tab Controller ---
function switchTab(tabId) {
    // Desactivar todas las pestañas de navegación
    document.querySelectorAll('.nav-item').forEach(item => {
        item.classList.remove('active');
    });
    // Activar el botón correspondiente
    const activeBtn = document.querySelector(`.nav-item[data-tab="${tabId}"]`);
    if (activeBtn) activeBtn.classList.add('active');

    // Desactivar todos los paneles de contenido
    document.querySelectorAll('.tab-pane').forEach(pane => {
        pane.classList.remove('active');
    });
    // Activar el panel correspondiente
    document.getElementById(tabId).classList.add('active');
}

// --- Autenticación ---
async function handleLogin(e) {
    e.preventDefault();
    const usernameInput = document.getElementById('login-username').value;
    const passwordInput = document.getElementById('login-password').value;
    const errorAlert = document.getElementById('login-error');

    errorAlert.classList.add('hide');

    try {
        const res = await fetch('/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: usernameInput, password: passwordInput })
        });

        const data = await res.json();

        if (res.status === 200) {
            jwtToken = data.token;
            localStorage.setItem('iam_token', jwtToken);
            userProfile = parseJwt(jwtToken);
            showApp(true);
            // Limpiar formulario
            document.getElementById('login-form').reset();
        } else {
            errorAlert.classList.remove('hide');
            document.getElementById('login-error-text').innerText = data.message || 'Error de login';
        }
    } catch (err) {
        console.error('Error de login:', err);
        errorAlert.classList.remove('hide');
        document.getElementById('login-error-text').innerText = 'Error de conexión con el API Gateway';
    }
}

function logout() {
    jwtToken = '';
    localStorage.removeItem('iam_token');
    userProfile = null;
    showApp(false);
}

// --- Aprovisionamiento JML (Crear Usuario) ---
async function handleCreateUser(e) {
    e.preventDefault();
    const username = document.getElementById('create-username').value;
    const email = document.getElementById('create-email').value;
    const password = document.getElementById('create-password').value;
    const logBox = document.getElementById('jml-log-entries');

    // Limpiar logs y comenzar simulación visual
    logBox.innerHTML = '';
    addLogEntry(logBox, 'system', `[${getTime()}] Iniciando alta de usuario '${username}' (JML Joiner)...`);
    
    // Simulación de los pasos internos del Identity Manager
    await delay(600);
    addLogEntry(logBox, 'info', `[${getTime()}] Identity Manager: Escribiendo en PostgreSQL (tabla 'users')...`);

    try {
        const res = await fetch('/users', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${jwtToken}`
            },
            body: JSON.stringify({ username, email, password })
        });

        const data = await res.json();
        await delay(500);

        if (res.status === 201) {
            addLogEntry(logBox, 'success', `[${getTime()}] DB: Usuario '${username}' registrado exitosamente con ID ${data.user.id}.`);
            await delay(400);

            // Reportar estado de los conectores
            if (data.provisioning.rrhh === 'success') {
                addLogEntry(logBox, 'success', `[${getTime()}] Conector RRHH: ¡Aprovisionamiento exitoso en servicio RRHH!`);
            } else {
                addLogEntry(logBox, 'error', `[${getTime()}] Conector RRHH: Fallo al aprovisionar.`);
            }

            await delay(400);
            if (data.provisioning.crm === 'success') {
                addLogEntry(logBox, 'success', `[${getTime()}] Conector CRM: ¡Aprovisionamiento exitoso en servicio CRM!`);
            } else {
                addLogEntry(logBox, 'error', `[${getTime()}] Conector CRM: Fallo al aprovisionar.`);
            }

            await delay(400);
            addLogEntry(logBox, 'success', `[${getTime()}] Proceso JML Joiner terminado con éxito para '${username}'.`);
            document.getElementById('create-user-form').reset();
            
            // Cargar de nuevo la campaña silenciosamente para tener la lista de usuarios actualizada
            loadGovernanceCampaignSilently();

        } else {
            addLogEntry(logBox, 'error', `[${getTime()}] Error del Identity Manager: ${data.message}`);
        }
    } catch (err) {
        addLogEntry(logBox, 'error', `[${getTime()}] Error de comunicación: No se pudo conectar al API Gateway.`);
    }
}

// --- Relaciones y validaciones de SoD ---
async function handleUserGroupSubmit(e) {
    e.preventDefault();
    const username = document.getElementById('ug-username').value;
    const groupId = document.getElementById('ug-group').value;
    const feedbackBox = document.getElementById('iam-feedback');

    hideFeedback(feedbackBox);

    // Buscar el ID del usuario en base a su nombre
    const userId = await findUserIdByUsername(username);
    if (!userId) {
        showFeedback(feedbackBox, 'error', `Error: El usuario '${username}' no se encuentra en la base de datos de gobernanza. Verifique el nombre.`);
        return;
    }

    try {
        const res = await fetch(`/groups/${groupId}/users`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${jwtToken}`
            },
            body: JSON.stringify({ userId })
        });

        const data = await res.json();

        if (res.status === 200) {
            showFeedback(feedbackBox, 'success', data.message);
            document.getElementById('user-group-form').reset();
            loadGovernanceCampaignSilently();
        } else if (res.status === 409 && data.error_type === 'SoD_Violation') {
            // Violación de SoD
            showFeedback(feedbackBox, 'warning', `<strong>Bloqueado por Cumplimiento (SoD)</strong><br>${data.detail}`);
        } else {
            showFeedback(feedbackBox, 'error', `Error (${res.status}): ${data.message}`);
        }
    } catch (err) {
        showFeedback(feedbackBox, 'error', 'Error al conectarse con el API Gateway.');
    }
}

async function handleGroupRoleSubmit(e) {
    e.preventDefault();
    const groupId = document.getElementById('gr-group').value;
    const roleId = document.getElementById('gr-role').value;
    const feedbackBox = document.getElementById('iam-feedback');

    hideFeedback(feedbackBox);

    try {
        const res = await fetch(`/groups/${groupId}/roles`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${jwtToken}`
            },
            body: JSON.stringify({ roleId })
        });

        const data = await res.json();

        if (res.status === 200) {
            showFeedback(feedbackBox, 'success', data.message);
            loadGovernanceCampaignSilently();
        } else if (res.status === 409 && data.error_type === 'SoD_Violation') {
            // Violación de SoD
            showFeedback(feedbackBox, 'warning', `<strong>Bloqueado por Cumplimiento (SoD)</strong><br>${data.detail}`);
        } else {
            showFeedback(feedbackBox, 'error', `Error (${res.status}): ${data.message}`);
        }
    } catch (err) {
        showFeedback(feedbackBox, 'error', 'Error al conectarse con el API Gateway.');
    }
}

// --- Consumo de Microservicios desde el Playground ---
async function consumeService(endpoint, method) {
    const statusTag = document.getElementById('gateway-status');
    const methodTag = document.getElementById('gateway-method');
    const urlTag = document.getElementById('gateway-url');
    const responseBox = document.getElementById('gateway-response');

    // Cambiar visual a "Cargando"
    statusTag.className = 'badge';
    statusTag.innerText = 'Consultando Gateway...';
    methodTag.innerText = method;
    urlTag.innerText = endpoint;
    responseBox.innerText = 'Cargando respuesta...';

    try {
        const res = await fetch(endpoint, {
            method: method,
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${jwtToken}`
            }
        });

        const data = await res.json();

        // Actualizar visual de respuesta
        statusTag.className = `badge status-${res.status}`;
        statusTag.innerText = `${res.status} ${getStatusText(res.status)}`;
        responseBox.innerText = JSON.stringify(data, null, 2);

        // Si fue una respuesta con error de token 401, forzar deslogueo
        if (res.status === 401 && (data.message && data.message.includes('Token'))) {
            await delay(1500);
            logout();
        }

    } catch (err) {
        statusTag.className = 'badge status-401';
        statusTag.innerText = 'Error de Conexión';
        responseBox.innerText = 'Error al intentar comunicarse con el API Gateway PEP.';
    }
}

// --- Modal de Aprobación de Pagos ---
function showApprovePaymentModal() {
    document.getElementById('modal-approve-payment').classList.remove('hide');
}
function closeApprovePaymentModal() {
    document.getElementById('modal-approve-payment').classList.add('hide');
}
async function executeApprovePayment() {
    const paymentId = document.getElementById('payment-id-select').value;
    closeApprovePaymentModal();

    const statusTag = document.getElementById('gateway-status');
    const methodTag = document.getElementById('gateway-method');
    const urlTag = document.getElementById('gateway-url');
    const responseBox = document.getElementById('gateway-response');

    // Visual loading
    statusTag.className = 'badge';
    statusTag.innerText = 'Procesando Aprobación...';
    methodTag.innerText = 'POST';
    urlTag.innerText = '/finanzas/pagos';
    responseBox.innerText = 'Enviando payload...';

    try {
        const res = await fetch('/finanzas/pagos', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${jwtToken}`
            },
            body: JSON.stringify({ id: paymentId })
        });

        const data = await res.json();
        statusTag.className = `badge status-${res.status}`;
        statusTag.innerText = `${res.status} ${getStatusText(res.status)}`;
        responseBox.innerText = JSON.stringify(data, null, 2);

    } catch (err) {
        statusTag.className = 'badge status-401';
        statusTag.innerText = 'Error';
        responseBox.innerText = 'Error de conexión con el API Gateway.';
    }
}

// --- IGA: Campaña de Gobernanza ---
async function loadGovernanceCampaign() {
    const tableBody = document.getElementById('iga-campaign-body');
    const footerActions = document.getElementById('campaign-footer-actions');
    
    tableBody.innerHTML = '<tr><td colspan="5" class="empty-table">Cargando reporte de accesos activos desde IGA...</td></tr>';
    footerActions.classList.add('hide');

    try {
        const res = await fetch('/governance/campaigns', {
            method: 'GET',
            headers: { 'Authorization': `Bearer ${jwtToken}` }
        });

        const data = await res.json();

        if (res.status === 200) {
            campaignReport = data.report;
            renderCampaignTable();
        } else {
            tableBody.innerHTML = `<tr><td colspan="5" class="empty-table error">Fallo al cargar: ${data.message}</td></tr>`;
        }
    } catch (err) {
        tableBody.innerHTML = '<tr><td colspan="5" class="empty-table error">Error de red al consultar Gobernanza.</td></tr>';
    }
}

async function loadGovernanceCampaignSilently() {
    try {
        const res = await fetch('/governance/campaigns', {
            method: 'GET',
            headers: { 'Authorization': `Bearer ${jwtToken}` }
        });
        const data = await res.json();
        if (res.status === 200) {
            campaignReport = data.report;
        }
    } catch (e) {
        console.warn('Error silencioso al precargar campaña:', e);
    }
}

function renderCampaignTable() {
    const tableBody = document.getElementById('iga-campaign-body');
    const footerActions = document.getElementById('campaign-footer-actions');
    tableBody.innerHTML = '';

    let rowsCreated = 0;

    campaignReport.forEach(user => {
        if (!user.groups || user.groups.length === 0) {
            // Usuario sin accesos asignados
            tableBody.innerHTML += `
                <tr>
                    <td><strong>${user.username}</strong><br><small>${user.email}</small></td>
                    <td colspan="4" class="empty-table" style="padding: 10px !important;">Sin accesos activos concedidos</td>
                </tr>
            `;
            rowsCreated++;
            return;
        }

        user.groups.forEach(group => {
            const rolesStr = group.roles.join(', ') || 'Sin roles';
            const permissionsStr = group.permissions.join(', ') || 'Sin permisos';
            const uniqueRowId = `row-${user.userId}-${group.groupId}`;

            tableBody.innerHTML += `
                <tr id="${uniqueRowId}">
                    <td><strong>${user.username}</strong><br><small>${user.email}</small></td>
                    <td><code style="color: #60a5fa;">${group.groupName}</code></td>
                    <td><small>${rolesStr}</small></td>
                    <td><small>${permissionsStr}</small></td>
                    <td>
                        <div class="certify-toggle">
                            <button class="btn-toggle keep active" onclick="setDecision(${user.userId}, ${group.groupId}, true, '${uniqueRowId}')" data-decision="keep">Mantener</button>
                            <button class="btn-toggle revoke" onclick="setDecision(${user.userId}, ${group.groupId}, false, '${uniqueRowId}')" data-decision="revoke">Revocar</button>
                        </div>
                    </td>
                </tr>
            `;
            rowsCreated++;
        });
    });

    if (rowsCreated > 0) {
        footerActions.classList.remove('hide');
    } else {
        tableBody.innerHTML = '<tr><td colspan="5" class="empty-table">No se encontraron usuarios activos en la campaña.</td></tr>';
    }
}

// Almacena las decisiones en memoria para ser aplicadas
const pendingDecisions = {};

function setDecision(userId, groupId, keep, rowId) {
    const key = `${userId}-${groupId}`;
    pendingDecisions[key] = { userId, groupId, keep };

    // Toggle visual de botones
    const row = document.getElementById(rowId);
    const keepBtn = row.querySelector('[data-decision="keep"]');
    const revokeBtn = row.querySelector('[data-decision="revoke"]');

    if (keep) {
        keepBtn.classList.add('active');
        revokeBtn.classList.remove('active');
    } else {
        keepBtn.classList.remove('active');
        revokeBtn.classList.add('active');
    }
}

async function submitGovernanceDecisions() {
    const btn = document.getElementById('btn-submit-governance');
    const originalText = btn.innerText;

    btn.disabled = true;
    btn.innerText = 'Procesando revocaciones...';

    const decisionsArray = Object.values(pendingDecisions);

    if (decisionsArray.length === 0) {
        alert('No has modificado ninguna decisión de acceso.');
        btn.disabled = false;
        btn.innerText = originalText;
        return;
    }

    try {
        const res = await fetch('/governance/certify', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${jwtToken}`
            },
            body: JSON.stringify({ decisions: decisionsArray })
        });

        const data = await res.json();

        if (res.status === 200) {
            alert('¡Campaña de certificación de accesos aplicada con éxito!');
            // Limpiar pendientes y recargar
            Object.keys(pendingDecisions).forEach(k => delete pendingDecisions[k]);
            loadGovernanceCampaign();
        } else {
            alert('Error al aplicar decisiones: ' + data.message);
            btn.disabled = false;
            btn.innerText = originalText;
        }
    } catch (e) {
        alert('Error de conexión al aplicar certificación.');
        btn.disabled = false;
        btn.innerText = originalText;
    }
}

// --- Utilidades del Sistema ---

// Decodificar JWT
function parseJwt(token) {
    try {
        const base64Url = token.split('.')[1];
        const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
        const jsonPayload = decodeURIComponent(atob(base64).split('').map(function(c) {
            return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
        }).join(''));
        return JSON.parse(jsonPayload);
    } catch (e) {
        return null;
    }
}

function addLogEntry(container, type, text) {
    const entry = document.createElement('div');
    entry.className = `log-entry ${type}`;
    entry.innerText = text;
    container.appendChild(entry);
    container.scrollTop = container.scrollHeight;
}

function showFeedback(container, type, text) {
    container.className = `alert-box ${type}-alert`;
    
    let iconSvg = '';
    if (type === 'success') {
        iconSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
    } else if (type === 'error') {
        iconSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>';
    } else if (type === 'warning') {
        iconSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>';
    } else {
        iconSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>';
    }

    container.innerHTML = `<span class="alert-icon" style="display:flex;align-items:center;margin-right:10px;">${iconSvg}</span><span class="alert-text">${text}</span>`;
    container.classList.remove('hide');
}

function hideFeedback(container) {
    container.classList.add('hide');
}

async function findUserIdByUsername(username) {
    // Si la campaña no está cargada, la cargamos silenciosamente
    if (campaignReport.length === 0) {
        await loadGovernanceCampaignSilently();
    }
    const user = campaignReport.find(u => u.username === username);
    return user ? user.userId : null;
}

function getStatusText(status) {
    if (status === 200) return 'OK';
    if (status === 201) return 'Created';
    if (status === 401) return 'Unauthorized';
    if (status === 403) return 'Forbidden';
    if (status === 409) return 'Conflict (SoD)';
    return 'Error';
}

function getTime() {
    return new Date().toLocaleTimeString();
}

function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}
