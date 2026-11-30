# Matriz de pruebas — Sprint 2C.1

| ID | Caso | Tipo/entorno | Resultado |
|---|---|---|---|
| DB-T01–T03 | RLS, permisos mínimos, integridad del seed | SQL remoto Supabase | 3 PASS |
| DB-T04–T08 | Auth, disponibilidad, límites, concurrencia secuencial y paridad de precios | SQL remoto Supabase | 5 PASS |
| DB-T09–T10 | Vencimiento, aislamiento de usuario y RLS | SQL remoto Supabase | 2 PASS |
| DB-T11–T12 | Extensión con quoteId y contrato stub de MP | SQL remoto Supabase | 2 PASS |
| H01 | Confirmación pago en estacionamiento conserva payment pending | SQL remoto Supabase | PASS |
| H02 | Reintento no cambia método ni estado financiero | SQL remoto Supabase | PASS |
| H03 | Demo aprobado solo como `demo_simulated`, `is_test=true` | SQL remoto Supabase | PASS |
| H04 | Hold MP y confirmación MP por RPC demo bloqueados | SQL remoto Supabase | PASS |
| H05 | Firma de extensión solo acepta UUID de cotización; UPDATE directo a payments denegado | SQL remoto Supabase | PASS |
| H06 | Cotización válida; replay idempotente; un solo evento/auditoría y saldo pendiente actualizado | SQL remoto Supabase | PASS |
| H07 | Cotización vencida | SQL remoto Supabase | PASS |
| H08 | Cambio del precio invalida la cotización anterior | SQL remoto Supabase | PASS |
| H09 | Sin disponibilidad, se preserva la reserva original | SQL remoto Supabase | PASS |
| H10 | Expiración sincroniza booking/payment/events/audit | SQL remoto Supabase | PASS |
| H11 | Analítica financiera separada y duración efectiva no disponible | SQL remoto Supabase | PASS |
| H12 | Sin grants directos a la tabla de cotizaciones; RLS activo | SQL remoto Supabase | PASS |
| H13 | Dos extensiones concurrentes con la misma cotización | Dos sesiones MCP simultáneas remotas | PASS: replay idempotente; 1 extensión, evento reserva, evento pago, auditoría; saldo = total |
| H14 | Horarios cambiados entre cotización y aceptación | SQL remoto Supabase | PASS: rechaza y mantiene la reserva original |

## Casos críticos y cobertura explícita

La manipulación de importe se bloquea en el contrato porque `pf_extend_booking(uuid, uuid)` no recibe importes; el importe se vuelve a calcular en PostgreSQL. La prueba H05 inspecciona la firma y comprueba que el usuario autenticado no puede modificar directamente `payments`. La actualización de precio se comprueba en H08. Las extensiones pagas/simuladas requieren pago incremental y no se habilitan desde la interfaz. H06 confirma que el importe pendiente se incrementa con el nuevo total.

Pruebas SQL remotas y prueba paralela MCP: ejecutadas según DB-T/H. Preview Cloudflare funcional, check de interfaz exitoso para commit 4aaab0a; ver resultados de QA final. Flujos autenticados principales se ejecutaron el 2026-11-26 con usuario sintético, según resultados.md. Mercado Pago externo/sandbox: **no ejecutado y fuera de alcance**. Sin datos personales reales.


## Continuación Auth — 2026-11-29

| ID | Caso | Tipo/entorno | Resultado |
|---|---|---|---|
| AUTH-D01 | Descubrir herramientas Supabase MCP disponibles | Herramientas de la sesión | BLOCKED: ninguna herramienta MCP de Supabase disponible en esta sesión; no se invocó Auth/SQL. |
| AUTH-D02 | Existencia, confirmación, perfil, rol y proveedor del usuario del intento fallido | Supabase Auth remoto | NO VERIFICADO esta fecha; requiere MCP o lectura desde Dashboard. En QA previo (26-11) dos usuarios sintéticos tenían perfil/rol driver y qa.driver inició sesión. |
| AUTH-D03 | Investigar error de envío en logs y límites de correo | Supabase Auth remoto | NO VERIFICADO: sin acceso a Auth Logs/configuración. No se repitió signup. Documentación oficial: proveedor integrado actualmente limita a 2 correos por hora/proyecto. |
| AUTH-D04 | Crear cuenta mediante API administrativa con email confirmado | Admin API | BLOQUEADO: no se dispone de conexión/credencial Admin API segura. Supabase documenta createUser(email_confirm=true), que no envía email. |
| AUTH-QA01 | Login, aislamiento de dos usuarios y persistencia posterior al diagnóstico | Preview real + Supabase | PENDIENTE en esta continuación; requiere credencial de una cuenta sintética auto-confirmada y verificación en Backend. |

Acción Dashboard si se requiere nueva cuenta: Authentication → Users → Add user → Create new user (no Invite); email sintético, contraseña introducida privadamente y Auto Confirm User activado. La migración localiza un trigger que crea perfil/rol driver; confirmar ambos después del alta. No desactivar confirmación global ni ampliar límites de correo.


## QA autenticado del 29/11/2026

Pasaron persistencia, cambio entre dos cuentas driver sin exposición de vehículos ni reservas, extensión aceptada y recuperación del cupo 149→150 al cancelar. Cero errores o advertencias de consola observados. Conciliación directa del backend pendiente por falta de MCP Supabase. Ver [resultados](qa_final/resultados.md).
