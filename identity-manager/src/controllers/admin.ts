import { Request, Response } from 'express';
import bcrypt from 'bcrypt';
import pool from '../config/db.js';

const RRHH_URL = process.env.RRHH_URL || 'http://rrhh:3001';
const CRM_URL = process.env.CRM_URL || 'http://crm:3003';

// 1. Crear Usuario (Flujo JML - Joiner)
export const createUser = async (req: Request, res: Response) => {
  const { username, password, email } = req.body;

  if (!username || !password || !email) {
    return res.status(400).json({ status: 'error', message: 'Username, password y email son requeridos' });
  }

  try {
    // Generar hash de contraseña
    const passwordHash = await bcrypt.hash(password, 10);

    // Insertar en Base de Datos
    const insertRes = await pool.query(
      'INSERT INTO users (username, password_hash, email) VALUES ($1, $2, $3) RETURNING id, username, email, created_at',
      [username, passwordHash, email]
    );

    const newUser = insertRes.rows[0];
    console.log(`[Identity Manager] Usuario '${username}' creado con ID: ${newUser.id}`);

    // Disparar Aprovisionamiento Automático (JML - Joiner) en segundo plano
    const provisioningStatus = { rrhh: 'pending', crm: 'pending' };

    try {
      // 1. Aprovisionar en RRHH
      const rrhhRes = await fetch(`${RRHH_URL}/provision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: newUser.username, email: newUser.email }),
      });
      if (rrhhRes.ok) {
        provisioningStatus.rrhh = 'success';
        console.log(`[Provisioning] Aprovisionamiento en RRHH exitoso para ${username}`);
      } else {
        provisioningStatus.rrhh = 'failed';
        console.error(`[Provisioning] Error en RRHH con status: ${rrhhRes.status}`);
      }
    } catch (e: any) {
      provisioningStatus.rrhh = 'error';
      console.error(`[Provisioning] Error de red al aprovisionar en RRHH para ${username}:`, e.message);
    }

    try {
      // 2. Aprovisionar en CRM
      const crmRes = await fetch(`${CRM_URL}/provision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: newUser.username, email: newUser.email }),
      });
      if (crmRes.ok) {
        provisioningStatus.crm = 'success';
        console.log(`[Provisioning] Aprovisionamiento en CRM exitoso para ${username}`);
      } else {
        provisioningStatus.crm = 'failed';
        console.error(`[Provisioning] Error en CRM con status: ${crmRes.status}`);
      }
    } catch (e: any) {
      provisioningStatus.crm = 'error';
      console.error(`[Provisioning] Error de red al aprovisionar en CRM para ${username}:`, e.message);
    }

    return res.status(201).json({
      status: 'success',
      message: 'Usuario creado exitosamente',
      user: newUser,
      provisioning: provisioningStatus
    });

  } catch (err: any) {
    if (err.code === '23505') { // Código de violación de restricción única en Postgres
      return res.status(400).json({ status: 'error', message: 'El nombre de usuario o email ya existe' });
    }
    console.error('[Admin] Error al crear usuario:', err);
    return res.status(500).json({ status: 'error', message: 'Error interno al crear usuario' });
  }
};

// 2. Crear Grupo
export const createGroup = async (req: Request, res: Response) => {
  const { name, description } = req.body;

  if (!name) {
    return res.status(400).json({ status: 'error', message: 'Nombre del grupo requerido' });
  }

  try {
    const insertRes = await pool.query(
      'INSERT INTO groups (name, description) VALUES ($1, $2) RETURNING *',
      [name, description || '']
    );
    return res.status(201).json({
      status: 'success',
      message: 'Grupo creado exitosamente',
      group: insertRes.rows[0]
    });
  } catch (err: any) {
    if (err.code === '23505') {
      return res.status(400).json({ status: 'error', message: 'El nombre del grupo ya existe' });
    }
    console.error('[Admin] Error al crear grupo:', err);
    return res.status(500).json({ status: 'error', message: 'Error interno del grupo' });
  }
};

// 3. Asignar Usuario a Grupo (con validación de SoD)
export const addUserToGroup = async (req: Request, res: Response) => {
  const { id: groupId } = req.params;
  const { userId } = req.body;

  if (!userId) {
    return res.status(400).json({ status: 'error', message: 'ID del usuario requerido' });
  }

  try {
    const uId = Number(userId);
    const gId = Number(groupId);

    // Validar existencia de usuario y grupo
    const userExist = await pool.query('SELECT username FROM users WHERE id = $1', [uId]);
    if (userExist.rows.length === 0) {
      return res.status(404).json({ status: 'error', message: 'Usuario no encontrado' });
    }

    const groupExist = await pool.query('SELECT name FROM groups WHERE id = $1', [gId]);
    if (groupExist.rows.length === 0) {
      return res.status(404).json({ status: 'error', message: 'Grupo no encontrado' });
    }

    const username = userExist.rows[0].username;

    // VALIDACIÓN DE SEGREGACIÓN DE FUNCIONES (SoD)
    // Buscamos si la asignación hipotética del usuario al grupo causa que el usuario
    // tenga simultáneamente permisos conflictivos definidos en la matriz sod_rules.
    const sodCheck = await pool.query(
      `WITH hypothetical_permissions AS (
        SELECT DISTINCT p.id AS permission_id, p.name
        FROM (
          SELECT group_id FROM user_groups WHERE user_id = $1
          UNION
          SELECT $2::int AS group_id
        ) ug
        JOIN group_roles gr ON ug.group_id = gr.group_id
        JOIN role_permissions rp ON gr.role_id = rp.role_id
        JOIN permissions p ON rp.permission_id = p.id
      )
      SELECT sr.name AS rule_name, pa.name AS perm_a, pb.name AS perm_b
      FROM sod_rules sr
      JOIN hypothetical_permissions pa ON sr.permission_a_id = pa.permission_id
      JOIN hypothetical_permissions pb ON sr.permission_b_id = pb.permission_id
      LIMIT 1`,
      [uId, gId]
    );

    if (sodCheck.rows.length > 0) {
      const violation = sodCheck.rows[0];
      console.warn(`[SoD Blocked] Intento de asignar usuario '${username}' al grupo con ID ${gId} bloqueado por conflicto SoD: ${violation.rule_name}`);
      return res.status(409).json({
        status: 'error',
        error_type: 'SoD_Violation',
        message: `Violación de Segregación de Funciones (SoD): Asignación bloqueada.`,
        detail: `La regla de cumplimiento '${violation.rule_name}' prohíbe que el usuario tenga los permisos '${violation.perm_a}' y '${violation.perm_b}' de manera simultánea.`
      });
    }

    // Si pasa la validación, insertar la relación
    await pool.query(
      'INSERT INTO user_groups (user_id, group_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [uId, gId]
    );

    console.log(`[Identity Manager] Usuario '${username}' agregado al grupo '${groupExist.rows[0].name}'`);

    return res.status(200).json({
      status: 'success',
      message: `Usuario '${username}' asignado correctamente al grupo '${groupExist.rows[0].name}'`
    });

  } catch (err) {
    console.error('[Admin] Error al asignar usuario a grupo:', err);
    return res.status(500).json({ status: 'error', message: 'Error interno al asociar usuario a grupo' });
  }
};

// 4. Asignar Rol a Grupo (con validación de SoD)
export const addRoleToGroup = async (req: Request, res: Response) => {
  const { id: groupId } = req.params;
  const { roleId } = req.body;

  if (!roleId) {
    return res.status(400).json({ status: 'error', message: 'ID del rol requerido' });
  }

  try {
    const rId = Number(roleId);
    const gId = Number(groupId);

    // Validar existencia de rol y grupo
    const roleExist = await pool.query('SELECT name FROM roles WHERE id = $1', [rId]);
    if (roleExist.rows.length === 0) {
      return res.status(404).json({ status: 'error', message: 'Rol no encontrado' });
    }

    const groupExist = await pool.query('SELECT name FROM groups WHERE id = $1', [gId]);
    if (groupExist.rows.length === 0) {
      return res.status(404).json({ status: 'error', message: 'Grupo no encontrado' });
    }

    const roleName = roleExist.rows[0].name;

    // VALIDACIÓN DE SEGREGACIÓN DE FUNCIONES (SoD)
    // Buscamos si agregar este rol a este grupo causa que CUALQUIER usuario que
    // pertenezca al grupo viole alguna regla de SoD.
    const sodCheck = await pool.query(
      `WITH hypothetical_user_permissions AS (
        -- Permisos que los usuarios del grupo ya tienen
        SELECT DISTINCT ug.user_id, rp.permission_id
        FROM user_groups ug
        JOIN group_roles gr ON ug.group_id = gr.group_id
        JOIN role_permissions rp ON gr.role_id = rp.role_id
        WHERE ug.user_id IN (SELECT user_id FROM user_groups WHERE group_id = $1)
        
        UNION
        
        -- Más los permisos del rol propuesto que se está agregando
        SELECT DISTINCT ug.user_id, rp.permission_id
        FROM user_groups ug
        CROSS JOIN role_permissions rp
        WHERE ug.group_id = $1 AND rp.role_id = $2
      )
      SELECT u.username, sr.name AS rule_name, pa.permission_id AS perm_a, pb.permission_id AS perm_b,
             perma.name AS perm_a_name, permb.name AS perm_b_name
      FROM sod_rules sr
      JOIN hypothetical_user_permissions pa ON sr.permission_a_id = pa.permission_id
      JOIN hypothetical_user_permissions pb ON sr.permission_b_id = pb.permission_id AND pa.user_id = pb.user_id
      JOIN users u ON pa.user_id = u.id
      JOIN permissions perma ON sr.permission_a_id = perma.id
      JOIN permissions permb ON sr.permission_b_id = permb.id
      LIMIT 1`,
      [gId, rId]
    );

    if (sodCheck.rows.length > 0) {
      const violation = sodCheck.rows[0];
      console.warn(`[SoD Blocked] Intento de asignar rol '${roleName}' al grupo con ID ${gId} bloqueado por conflicto SoD para el usuario '${violation.username}': ${violation.rule_name}`);
      return res.status(409).json({
        status: 'error',
        error_type: 'SoD_Violation',
        message: `Violación de Segregación de Funciones (SoD): Asignación de rol bloqueada.`,
        detail: `La asignación causa que el usuario '${violation.username}' obtenga simultáneamente los permisos '${violation.perm_a_name}' y '${violation.perm_b_name}' en contra de la regla '${violation.rule_name}'.`
      });
    }

    // Si pasa la validación, insertar la relación
    await pool.query(
      'INSERT INTO group_roles (group_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [gId, rId]
    );

    console.log(`[Identity Manager] Rol '${roleName}' asignado al grupo '${groupExist.rows[0].name}'`);

    return res.status(200).json({
      status: 'success',
      message: `Rol '${roleName}' asignado correctamente al grupo '${groupExist.rows[0].name}'`
    });

  } catch (err) {
    console.error('[Admin] Error al asignar rol a grupo:', err);
    return res.status(500).json({ status: 'error', message: 'Error interno al asociar rol a grupo' });
  }
};
