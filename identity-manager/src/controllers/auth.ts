import { Request, Response } from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import pool from '../config/db.js';

const JWT_SECRET = process.env.JWT_SECRET || 'super_secret_shared_key_123';

export const login = async (req: Request, res: Response) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ status: 'error', message: 'Nombre de usuario y contraseña requeridos' });
  }

  try {
    // 1. Buscar el usuario
    const userRes = await pool.query('SELECT * FROM users WHERE username = $1', [username]);
    if (userRes.rows.length === 0) {
      console.warn(`[Auth] Intento de login fallido para usuario inexistente: '${username}'`);
      return res.status(401).json({ status: 'error', message: 'Credenciales inválidas' });
    }

    const user = userRes.rows[0];

    // 2. Validar contraseña
    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      console.warn(`[Auth] Contraseña incorrecta para usuario: '${username}'`);
      return res.status(401).json({ status: 'error', message: 'Credenciales inválidas' });
    }

    // 3. Obtener grupos asignados al usuario
    const groupsRes = await pool.query(
      `SELECT DISTINCT g.name 
       FROM user_groups ug
       JOIN groups g ON ug.group_id = g.id
       WHERE ug.user_id = $1`,
      [user.id]
    );
    const groups = groupsRes.rows.map(row => row.name);

    // 4. Obtener roles heredados a través de los grupos
    const rolesRes = await pool.query(
      `SELECT DISTINCT r.name 
       FROM user_groups ug
       JOIN group_roles gr ON ug.group_id = gr.group_id
       JOIN roles r ON gr.role_id = r.id
       WHERE ug.user_id = $1`,
      [user.id]
    );
    const roles = rolesRes.rows.map(row => row.name);

    // 5. Obtener permisos heredados a través de los roles de los grupos
    const permissionsRes = await pool.query(
      `SELECT DISTINCT p.name 
       FROM user_groups ug
       JOIN group_roles gr ON ug.group_id = gr.group_id
       JOIN role_permissions rp ON gr.role_id = rp.role_id
       JOIN permissions p ON rp.permission_id = p.id
       WHERE ug.user_id = $1`,
      [user.id]
    );
    const permissions = permissionsRes.rows.map(row => row.name);

    // 6. Generar JWT con claims aplanados
    const payload = {
      sub: user.id,
      username: user.username,
      email: user.email,
      groups: groups,
      roles: roles,
      permissions: permissions
    };

    const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '2h' });

    console.log(`[Auth] Login exitoso para usuario '${username}' con permisos:`, permissions);

    return res.json({
      status: 'success',
      message: 'Autenticación exitosa',
      token,
      user: {
        id: user.id,
        username: user.username,
        email: user.email
      }
    });

  } catch (err) {
    console.error('[Auth] Error durante el proceso de login:', err);
    return res.status(500).json({ status: 'error', message: 'Error interno del servidor' });
  }
};
