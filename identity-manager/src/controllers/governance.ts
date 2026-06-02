import { Request, Response } from 'express';
import pool from '../config/db.js';

// 1. Obtener Campaña de Certificación de Accesos (La 'foto actual' de accesos)
export const getAccessCampaign = async (req: Request, res: Response) => {
  try {
    // Consulta para obtener la jerarquía completa asignada
    const queryRes = await pool.query(
      `SELECT 
        u.id AS user_id, 
        u.username, 
        u.email,
        g.id AS group_id, 
        g.name AS group_name,
        r.name AS role_name,
        p.name AS permission_name
      FROM users u
      LEFT JOIN user_groups ug ON u.id = ug.user_id
      LEFT JOIN groups g ON ug.group_id = g.id
      LEFT JOIN group_roles gr ON g.id = gr.group_id
      LEFT JOIN roles r ON gr.role_id = r.id
      LEFT JOIN role_permissions rp ON r.id = rp.role_id
      LEFT JOIN permissions p ON rp.permission_id = p.id
      ORDER BY u.username, g.name`
    );

    // Agrupar los resultados en un formato legible e interactivo
    const campaignData: any = {};

    queryRes.rows.forEach(row => {
      const uId = row.user_id;
      if (!uId) return; // Si el usuario no tiene grupos asignados o no hay datos

      if (!campaignData[uId]) {
        campaignData[uId] = {
          userId: uId,
          username: row.username,
          email: row.email,
          groups: {}
        };
      }

      const gId = row.group_id;
      if (gId) {
        if (!campaignData[uId].groups[gId]) {
          campaignData[uId].groups[gId] = {
            groupId: gId,
            groupName: row.group_name,
            roles: new Set(),
            permissions: new Set()
          };
        }

        if (row.role_name) {
          campaignData[uId].groups[gId].roles.add(row.role_name);
        }
        if (row.permission_name) {
          campaignData[uId].groups[gId].permissions.add(row.permission_name);
        }
      }
    });

    // Convertir Sets a Arrays para JSON
    const report = Object.values(campaignData).map((user: any) => {
      return {
        ...user,
        groups: Object.values(user.groups).map((group: any) => {
          return {
            ...group,
            roles: Array.from(group.roles),
            permissions: Array.from(group.permissions)
          };
        })
      };
    });

    return res.json({
      status: 'success',
      campaign: 'Campaña de Certificación de Accesos Corporativos Q2 2026',
      runDate: new Date().toISOString(),
      report
    });

  } catch (err) {
    console.error('[Governance] Error al obtener campaña:', err);
    return res.status(500).json({ status: 'error', message: 'Error al obtener reporte de gobernanza' });
  }
};

// 2. Certificar / Revocar accesos de usuarios a grupos
export const certifyAccess = async (req: Request, res: Response) => {
  const { decisions } = req.body; 
  // decisions: Array de { userId: number, groupId: number, keep: boolean }

  if (!decisions || !Array.isArray(decisions)) {
    return res.status(400).json({ status: 'error', message: 'Formato incorrecto. Requiere un array "decisions".' });
  }

  const results: any[] = [];

  try {
    for (const decision of decisions) {
      const { userId, groupId, keep } = decision;

      if (!userId || !groupId) {
        results.push({ userId, groupId, status: 'error', message: 'Datos incompletos' });
        continue;
      }

      if (keep === false) {
        // Revocación Automática
        const deleteRes = await pool.query(
          'DELETE FROM user_groups WHERE user_id = $1 AND group_id = $2',
          [Number(userId), Number(groupId)]
        );

        if (deleteRes.rowCount && deleteRes.rowCount > 0) {
          console.log(`[Governance Revoked] Revocado acceso del usuario con ID ${userId} al grupo con ID ${groupId}`);
          results.push({ userId, groupId, action: 'REVOKE', status: 'success' });
        } else {
          results.push({ userId, groupId, action: 'REVOKE', status: 'ignored', message: 'Relación no existía' });
        }
      } else {
        // Mantener Acceso
        results.push({ userId, groupId, action: 'KEEP', status: 'success' });
      }
    }

    return res.json({
      status: 'success',
      message: 'Procesamiento de campaña de certificación completada',
      results
    });

  } catch (err) {
    console.error('[Governance] Error al certificar accesos:', err);
    return res.status(500).json({ status: 'error', message: 'Error interno al procesar decisiones de gobernanza' });
  }
};
