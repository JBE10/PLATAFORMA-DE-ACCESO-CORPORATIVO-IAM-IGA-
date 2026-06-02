-- init.sql
-- Script de inicialización para la base de datos PostgreSQL

-- 1. Tabla de Usuarios
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    username VARCHAR(50) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    email VARCHAR(100) UNIQUE NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. Tabla de Grupos
CREATE TABLE IF NOT EXISTS groups (
    id SERIAL PRIMARY KEY,
    name VARCHAR(50) UNIQUE NOT NULL,
    description TEXT
);

-- 3. Tabla de Roles
CREATE TABLE IF NOT EXISTS roles (
    id SERIAL PRIMARY KEY,
    name VARCHAR(50) UNIQUE NOT NULL,
    description TEXT
);

-- 4. Tabla de Permisos
CREATE TABLE IF NOT EXISTS permissions (
    id SERIAL PRIMARY KEY,
    name VARCHAR(50) UNIQUE NOT NULL,
    description TEXT
);

-- 5. Relación Muchos a Muchos: Usuarios <-> Grupos
CREATE TABLE IF NOT EXISTS user_groups (
    user_id INT REFERENCES users(id) ON DELETE CASCADE,
    group_id INT REFERENCES groups(id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, group_id)
);

-- 6. Relación Muchos a Muchos: Grupos <-> Roles
CREATE TABLE IF NOT EXISTS group_roles (
    group_id INT REFERENCES groups(id) ON DELETE CASCADE,
    role_id INT REFERENCES roles(id) ON DELETE CASCADE,
    PRIMARY KEY (group_id, role_id)
);

-- 7. Relación Muchos a Muchos: Roles <-> Permisos
CREATE TABLE IF NOT EXISTS role_permissions (
    role_id INT REFERENCES roles(id) ON DELETE CASCADE,
    permission_id INT REFERENCES permissions(id) ON DELETE CASCADE,
    PRIMARY KEY (role_id, permission_id)
);

-- 8. Tabla de Reglas de Segregación de Funciones (SoD)
CREATE TABLE IF NOT EXISTS sod_rules (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) UNIQUE NOT NULL,
    permission_a_id INT REFERENCES permissions(id) ON DELETE CASCADE,
    permission_b_id INT REFERENCES permissions(id) ON DELETE CASCADE
);

-- INSERCIÓN DE DATOS SEMILLA (SEEDERS)

-- Insertar Permisos
INSERT INTO permissions (name, description) VALUES
('READ_EMPLOYEES', 'Permiso para ver la lista de empleados en RRHH'),
('READ_SALARIES', 'Permiso para ver salarios en RRHH'),
('READ_PAYMENTS', 'Permiso para ver la lista de pagos en Finanzas'),
('APPROVE_PAYMENTS', 'Permiso para autorizar/aprobar pagos en Finanzas'),
('CREAR_PROVEEDORES', 'Permiso para dar de alta nuevos proveedores financieros'),
('READ_CLIENTS', 'Permiso para ver la lista de clientes en el CRM'),
('ADMIN_ACCESS', 'Acceso completo de administración para el Identity Manager')
ON CONFLICT (name) DO NOTHING;

-- Insertar Roles
INSERT INTO roles (name, description) VALUES
('ROLE_HR_USER', 'Rol básico para ver empleados'),
('ROLE_HR_MANAGER', 'Rol con acceso total a información de RRHH'),
('ROLE_FINANCE_CLERK', 'Rol operativo para visualizar pagos y crear proveedores'),
('ROLE_FINANCE_MANAGER', 'Rol directivo para visualizar y aprobar pagos'),
('ROLE_CRM_USER', 'Rol básico para visualizar clientes'),
('ROLE_SYS_ADMIN', 'Administrador del Sistema de Identidad')
ON CONFLICT (name) DO NOTHING;

-- Relaciones de Permisos por Rol
-- ROLE_HR_USER -> READ_EMPLOYEES
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r, permissions p
WHERE r.name = 'ROLE_HR_USER' AND p.name = 'READ_EMPLOYEES'
ON CONFLICT DO NOTHING;

-- ROLE_HR_MANAGER -> READ_EMPLOYEES, READ_SALARIES
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r, permissions p
WHERE r.name = 'ROLE_HR_MANAGER' AND p.name IN ('READ_EMPLOYEES', 'READ_SALARIES')
ON CONFLICT DO NOTHING;

-- ROLE_FINANCE_CLERK -> READ_PAYMENTS, CREAR_PROVEEDORES
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r, permissions p
WHERE r.name = 'ROLE_FINANCE_CLERK' AND p.name IN ('READ_PAYMENTS', 'CREAR_PROVEEDORES')
ON CONFLICT DO NOTHING;

-- ROLE_FINANCE_MANAGER -> READ_PAYMENTS, APPROVE_PAYMENTS
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r, permissions p
WHERE r.name = 'ROLE_FINANCE_MANAGER' AND p.name IN ('READ_PAYMENTS', 'APPROVE_PAYMENTS')
ON CONFLICT DO NOTHING;

-- ROLE_CRM_USER -> READ_CLIENTS
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r, permissions p
WHERE r.name = 'ROLE_CRM_USER' AND p.name = 'READ_CLIENTS'
ON CONFLICT DO NOTHING;

-- ROLE_SYS_ADMIN -> ADMIN_ACCESS
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r, permissions p
WHERE r.name = 'ROLE_SYS_ADMIN' AND p.name = 'ADMIN_ACCESS'
ON CONFLICT DO NOTHING;

-- Insertar Grupos
INSERT INTO groups (name, description) VALUES
('GRP_HR_STAFF', 'Grupo para personal de Recursos Humanos'),
('GRP_FINANCE_OPERATIONS', 'Grupo para operaciones y proveedores de Finanzas'),
('GRP_FINANCE_APPROVALS', 'Grupo para aprobación de presupuestos y pagos'),
('GRP_CRM_STAFF', 'Grupo de ventas y clientes'),
('GRP_SYS_ADMINS', 'Grupo de administración global de sistemas')
ON CONFLICT (name) DO NOTHING;

-- Asociar Roles a Grupos
-- GRP_HR_STAFF -> ROLE_HR_USER
INSERT INTO group_roles (group_id, role_id)
SELECT g.id, r.id FROM groups g, roles r
WHERE g.name = 'GRP_HR_STAFF' AND r.name = 'ROLE_HR_USER'
ON CONFLICT DO NOTHING;

-- GRP_FINANCE_OPERATIONS -> ROLE_FINANCE_CLERK
INSERT INTO group_roles (group_id, role_id)
SELECT g.id, r.id FROM groups g, roles r
WHERE g.name = 'GRP_FINANCE_OPERATIONS' AND r.name = 'ROLE_FINANCE_CLERK'
ON CONFLICT DO NOTHING;

-- GRP_FINANCE_APPROVALS -> ROLE_FINANCE_MANAGER
INSERT INTO group_roles (group_id, role_id)
SELECT g.id, r.id FROM groups g, roles r
WHERE g.name = 'GRP_FINANCE_APPROVALS' AND r.name = 'ROLE_FINANCE_MANAGER'
ON CONFLICT DO NOTHING;

-- GRP_CRM_STAFF -> ROLE_CRM_USER
INSERT INTO group_roles (group_id, role_id)
SELECT g.id, r.id FROM groups g, roles r
WHERE g.name = 'GRP_CRM_STAFF' AND r.name = 'ROLE_CRM_USER'
ON CONFLICT DO NOTHING;

-- GRP_SYS_ADMINS -> ROLE_SYS_ADMIN
INSERT INTO group_roles (group_id, role_id)
SELECT g.id, r.id FROM groups g, roles r
WHERE g.name = 'GRP_SYS_ADMINS' AND r.name = 'ROLE_SYS_ADMIN'
ON CONFLICT DO NOTHING;

-- Insertar Regla SoD: No se puede tener "CREAR_PROVEEDORES" y "APROBAR_PAGOS" al mismo tiempo
INSERT INTO sod_rules (name, permission_a_id, permission_b_id)
SELECT 'Conflict: Create Providers + Approve Payments', pa.id, pb.id
FROM permissions pa, permissions pb
WHERE pa.name = 'CREAR_PROVEEDORES' AND pb.name = 'APPROVE_PAYMENTS'
ON CONFLICT DO NOTHING;

-- Insertar Usuario Administrador Inicial
-- Contraseña semilla: admin123
-- Hash bcrypt generado para admin123 ($2b$10$o0tzlX8SdhA2efBQzV4nzOJCWselGHgmwOiHfQIoZPyZbf4nGV7yW)
INSERT INTO users (username, password_hash, email) VALUES
('admin', '$2b$10$o0tzlX8SdhA2efBQzV4nzOJCWselGHgmwOiHfQIoZPyZbf4nGV7yW', 'admin@empresa.com')
ON CONFLICT (username) DO NOTHING;

-- Asignar el administrador al grupo global de administradores
INSERT INTO user_groups (user_id, group_id)
SELECT u.id, g.id FROM users u, groups g
WHERE u.username = 'admin' AND g.name = 'GRP_SYS_ADMINS'
ON CONFLICT DO NOTHING;
