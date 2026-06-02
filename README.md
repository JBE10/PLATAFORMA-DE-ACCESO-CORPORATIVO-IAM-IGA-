# Plataforma de Acceso Corporativo (IAM / IGA)

Esta plataforma es una implementacion completa de un sistema de administracion de identidades (IAM) y gobernanza de accesos (IGA) en un entorno monorepo seguro y modular. El sistema incluye un motor de politicas para control de acceso basado en roles (RBAC) con soporte para grupos, deteccion activa de conflictos de segregacion de funciones (SoD), campañas de certificacion de accesos y aprovisionamiento automatico (flujo Joiner).

Toda la infraestructura se encuentra dockerizada y protegida por un API Gateway centralizado que actua como Policy Enforcement Point (PEP), aislando por completo los microservicios en una red interna.

![Dashboard de Control de Identidades y Gobernanza](assets/dashboard_mockup.png)

## Estructura del Proyecto

El monorepo esta compuesto por los siguientes directorios y componentes principales:

* **database**: Directorio con los scripts de inicializacion de PostgreSQL (tablas RBAC, reglas de SoD y semillas de prueba).
* **identity-manager**: El Core de Identidad. Microservicio desarrollado en TypeScript y Express encargado de la autenticacion, administracion de identidades, validacion de politicas SoD, gobernanza y aprovisionamiento automatico hacia conectores.
* **api-gateway**: API Gateway central que actua como unico punto de acceso publico. Realiza la verificacion criptografica de firmas JWT y la autorizacion granular de permisos por ruta (PEP). Sirve el Panel de Control estatico.
* **microservices**: Microservicios mockeados aislados en la red interna de Docker (sin puertos expuestos).
  * **rrhh**: Servicio de Recursos Humanos.
  * **finanzas**: Servicio de Finanzas y pagos.
  * **crm**: Servicio de Relacion con Clientes.
* **scripts**: Scripts automatizados de pruebas de integracion de punta a punta.

---

## Requisitos Previos

Asegurese de cumplir con lo siguiente antes de levantar la plataforma:

* Docker y Docker Compose instalados y en ejecucion.
* Node.js v18 o superior (para ejecutar las pruebas localmente).

---

## Instrucciones de Despliegue

Siga estos pasos para compilar e iniciar los servicios de la plataforma:

1. Levantar los servicios y la base de datos en segundo plano:
   ```bash
   npm run docker:up
   ```

2. Verificar que los contenedores se encuentren activos y en estado saludable:
   ```bash
   docker compose ps
   ```

3. Detener y limpiar los recursos del monorepo:
   ```bash
   npm run docker:down
   ```

---

## Metodos de Prueba y Verificacion

### Opcion 1: Pruebas de Integracion Automatizadas (E2E)

Una vez que los contenedores estan iniciados, ejecute el script de verificacion para simular de punta a punta todos los flujos de seguridad e integracion de la plataforma:
```bash
npm run test:integration
```
El script ejecutara en secuencia:
1. Comprobacion de aislamiento de red (los puertos internos de la base de datos y microservicios no son expuestos al host).
2. Autenticacion del administrador y generacion de JWT.
3. Creacion de usuario dinámico (flujo Joiner) con aprovisionamiento automatico y validacion de conectores RRHH y CRM.
4. Rechazo de acceso no autorizado en el API Gateway (403 Forbidden).
5. Asignacion a grupo de finanzas y heredabilidad de permisos.
6. Intento de violacion de la politica SoD (Agregar al usuario a un segundo grupo conflictivo es bloqueado con un error 409 Conflict).
7. Acceso exitoso a traves del Gateway tras asignacion segura a grupo de RRHH.
8. Consulta de campaña de Gobernanza e impacto de revocacion automatica en la base de datos.

### Opcion 2: Panel de Control (Interfaz Visual)

Puede interactuar de forma amigable con el sistema abriendo su navegador web en:
```text
http://localhost:8080/
```
Inicie sesion con las credenciales de prueba por defecto:
* **Usuario**: admin
* **Contraseña**: admin123

Utilice el menu lateral para navegar por los modulos interactivos de Playground, Core de Identidad, Gobernanza e Inspeccion de JWT.

---

## Referencias Tecnicas

Para obtener informacion detallada sobre el diseño del esquema de base de datos relacional, la implementacion de validaciones SQL para SoD, y la logica de proxy criptografico del API Gateway, consulte la [Guia Tecnica de Implementacion](guia_tecnica.md).
