# Guia Tecnica de Implementacion: Plataforma IAM / IGA

Este documento describe detalladamente la arquitectura, las responsabilidades de cada componente del monorepo y la forma en que se implemento cada funcionalidad.

---

## 1. Base de Datos (PostgreSQL)

La base de datos centraliza la informacion de usuarios, privilegios y gobernanza bajo un esquema relacional de Control de Acceso Basado en Roles (RBAC) con herencia por Grupos y cumplimiento de Segregacion de Funciones (SoD).

### Tablas y Entidades
* **users**: Almacena las identidades centrales. Contiene los campos `id`, `username`, `password_hash` (almacenado con cifrado bcrypt), `email` y la fecha de creacion `created_at`.
* **groups**: Representa divisiones organizativas (ej. GRP_HR_STAFF, GRP_FINANCE_OPERATIONS). Contiene `id`, `name` y `description`.
* **roles**: Contiene los roles funcionales (ej. ROLE_FINANCE_CLERK, ROLE_SYS_ADMIN) definidos en la organizacion.
* **permissions**: Los entitlements especificos sobre los recursos (ej. READ_SALARIES, APPROVE_PAYMENTS).
* **user_groups** (Muchos a Muchos): Asocia usuarios a grupos.
* **group_roles** (Muchos a Muchos): Asocia roles a grupos.
* **role_permissions** (Muchos a Muchos): Asocia permisos especificos a roles.
* **sod_rules**: Matriz de Segregacion de Funciones. Almacena las parejas de permisos conflictivos que no deben coincidir en una misma identidad (ej. CREAR_PROVEEDORES y APPROVE_PAYMENTS).

### Datos Semilla
El script inicializa permisos y roles correspondientes a tres areas criticas (RRHH, Finanzas y CRM) y asocia permisos especificos a cada rol. Tambien registra una regla de segregacion de funciones inicial entre la creacion de proveedores y la aprobacion de pagos.

---

## 2. Identity Manager (Core IAM)

El Identity Manager es el cerebro de la plataforma. Corre internamente en el puerto `3000` y gestiona las siguientes capacidades basicas:

### Autenticacion (AuthN)
* **Endpoint**: `POST /auth/login`
* **Logica**:
  1. Busca al usuario en la tabla `users` mediante su nombre de usuario.
  2. Valida la contraseña comparando el texto plano provisto contra el hash almacenado mediante `bcrypt.compare`.
  3. Ejecuta una consulta SQL recursiva para compilar de forma unificada la lista plana de grupos, roles y permisos que el usuario hereda a traves de su pertenencia a grupos:
     * Para obtener los roles: se realiza un Join de `user_groups`, `group_roles` y `roles`.
     * Para obtener los permisos: se realiza un Join de `user_groups`, `group_roles`, `role_permissions` y `permissions`.
  4. Genera y firma un JWT que expira en 2 horas, incluyendo los arrays planos resultantes en sus claims.

### Flujo Joiner (JML - Joiner/Mover/Leaver)
* **Endpoint**: `POST /users`
* **Logica**:
  1. Registra al usuario en la base de datos central encriptando su contraseña inicial con bcrypt.
  2. Inicia peticiones fetch asincronas en paralelo hacia los endpoints `/provision` de los servicios de RRHH y CRM. Esto simula los conectores de aprovisionamiento de plataformas IGA empresariales para dar de alta cuentas locales en sistemas externos de forma transparente.
  3. Retorna la respuesta de creacion del usuario junto con el reporte de estado de cada conector de aprovisionamiento.

### Motor de Segregacion de Funciones (SoD)
La validacion de SoD es reactiva y se ejecuta a nivel transaccional antes de guardar cualquier nueva relacion que pueda violar las politicas organizacionales:

* **Validacion al Agregar un Usuario a un Grupo (`POST /groups/:id/users`)**:
  Se verifica si la asignacion propuesta hara que el usuario herede una combinacion prohibida de permisos. Se ejecuta la siguiente consulta analitica para simular la asignacion en memoria temporal antes de realizar el INSERT:
  ```sql
  WITH hypothetical_permissions AS (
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
  LIMIT 1
  ```
  Si la consulta retorna algun registro, la transaccion se aborta y se responde con un codigo `409 Conflict` detallando la regla violada.

* **Validacion al Agregar un Rol a un Grupo (`POST /groups/:id/roles`)**:
  Se comprueba si agregar un rol a un grupo provocara que cualquiera de los usuarios que ya pertenecen a ese grupo caiga en una violacion de SoD.
  ```sql
  WITH hypothetical_user_permissions AS (
    SELECT DISTINCT ug.user_id, rp.permission_id
    FROM user_groups ug
    JOIN group_roles gr ON ug.group_id = gr.group_id
    JOIN role_permissions rp ON gr.role_id = rp.role_id
    WHERE ug.user_id IN (SELECT user_id FROM user_groups WHERE group_id = $1)
    UNION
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
  LIMIT 1
  ```
  Si algun usuario existente en el grupo resulta en conflicto, se bloquea la asignacion del rol respondiendo con un `409 Conflict`.

### Gobernanza y Acceso de Certificacion (IGA)
* **Campaña de Accesos (`GET /governance/campaigns`)**: Ejecuta una consulta sobre la estructura organizativa y agrupa a los usuarios con sus grupos, roles y permisos activos en un JSON anidado legible para revisiones.
* **Procesamiento de Certificacion (`POST /governance/certify`)**: El administrador envia un listado de decisiones (mantener o revocar). Si la decision sobre una relacion usuario-grupo es revocar (`keep: false`), el Identity Manager ejecuta de forma automatica un comando `DELETE FROM user_groups` en la base de datos.

---

## 3. API Gateway (Policy Enforcement Point)

El API Gateway escucha publicamente en el puerto `8080`. Es el guardian unico de entrada (PEP) y realiza el ruteo inverso de peticiones a los contenedores internos del monorepo.

### Logica de Validacion y Ruteo
1. **Deteccion de Ruta**: El Gateway analiza el metodo HTTP y la ruta del request entrante y la contrasta contra una lista de reglas de ruteo y autorizacion.
2. **Validacion de Token**:
   * Si la ruta requiere permisos (no es publica), extrae el token del encabezado `Authorization: Bearer <token>`.
   * Verifica criptograficamente la firma del JWT usando la clave secreta compartida (`JWT_SECRET`). Si la firma es invalida o expiro, retorna un error `401 Unauthorized`.
3. **Control de Autorizacion (AuthY Check)**:
   * Extrae la lista de permisos del claim `permissions` decodificado del JWT.
   * Verifica si el permiso mapeado para esa ruta especifica esta presente en el token del usuario.
   * Si no posee el permiso, responde con un codigo `403 Forbidden` detallando el permiso faltante de forma segura.
4. **Proxying**:
   * Si cumple con los permisos, reescribe la ruta de destino y envia la peticion mediante fetch al microservicio correspondiente dentro de la red privada de Docker, retornando la respuesta obtenida al cliente de manera transparente.
5. **Servicio Estatico**:
   * Sirve los archivos CSS, HTML y JS de la SPA del Dashboard desde el directorio `public` si la peticion no coincide con ninguna ruta de API registrada, previniendo cabeceras CORS externas.

---

## 4. Microservicios Mockeados

Los microservicios de RRHH (puerto `3001`), Finanzas (puerto `3002`) y CRM (puerto `3003`) estan desarrollados en Node.js de forma minimalista.
* No se conectan a bases de datos relacionales; retornan arreglos JSON hardcodeados.
* Contienen un endpoint `/provision` que recibe notificaciones de creacion de usuarios e incrementa un array en memoria local, imprimiendo logs de auditoria en consola para evidenciar la ejecucion exitosa de los conectores de aprovisionamiento automático.
