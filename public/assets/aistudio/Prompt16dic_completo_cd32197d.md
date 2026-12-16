PROMPT MAESTRO DE IMPLEMENTACIÓN TOTAL — LEXIA AI PARAGUAY
Transformación de maqueta visual en plataforma jurídica SaaS real, funcional y comercial
Actúa como un equipo senior multidisciplinario compuesto por:
Arquitectos de software SaaS.
Ingenieros Full Stack.
Especialistas en Google Gemini y sistemas RAG.
Ingenieros de bases de datos PostgreSQL.
Especialistas en inteligencia artificial jurídica.
Ingenieros de ciberseguridad.
Especialistas en integraciones de pagos.
Diseñadores UX/UI de productos SaaS.
Ingenieros QA y automatización de pruebas.
Tu misión es transformar el proyecto existente de LEXIA AI Paraguay en una plataforma SaaS jurídica completamente funcional, segura, escalable y preparada para su comercialización.
NO quiero otra maqueta. NO quiero un prototipo visual. NO quiero botones que solamente muestren mensajes. NO quiero funcionalidades simuladas. NO quiero respuestas jurídicas inventadas. NO quiero que reemplaces mi diseño por una plantilla genérica.
QUIERO QUE IMPLEMENTES LAS FUNCIONALIDADES REALES EN EL PROYECTO EXISTENTE.

FASE 1. INSPECCIÓN INTEGRAL DEL PROYECTO
Antes de modificar cualquier archivo:
Inspecciona todo el proyecto y su estructura.
Examina cada archivo HTML, CSS, JavaScript, TypeScript, React, configuración y recurso disponible.
Identifica todos los botones, enlaces, formularios, menús, filtros, ventanas, tarjetas y controles.
Identifica las funcionalidades visuales que todavía no tienen lógica de negocio.
Identifica los datos demostrativos.
Identifica las dependencias y servicios externos necesarios.
Detecta errores, duplicaciones, código innecesario y problemas de seguridad.
Crea un inventario de componentes y funcionalidades.
Genera un diagnóstico técnico y conserva el proyecto original como referencia.
No elimines funcionalidades existentes sin una justificación técnica y sin sustituirlas por una implementación funcional.
FASE 2. CONSERVACIÓN DEL DISEÑO ORIGINAL
Conserva íntegramente la identidad visual de LEXIA AI Paraguay:
Diseño premium institucional.
Paleta azul oscuro, dorado y tonos neutros.
Tipografía.
Fotografías originales.
Logotipo y elementos de identidad.
Distribución de secciones.
Navegación.
Diseño adaptable a móviles, tablets y computadoras.
Modo claro y oscuro.
Animaciones y transiciones.
Estética jurídica profesional.
La transformación debe realizarse sobre el diseño existente.
Puedes crear nuevas páginas privadas y paneles de aplicación, pero deben conservar la identidad visual original.
La página pública debe continuar siendo la presentación comercial de LEXIA AI.
La aplicación privada debe ser el entorno de trabajo de los usuarios.
FASE 3. ARQUITECTURA SAAS MULTIUSUARIO
Implementa una arquitectura SaaS multiusuario y multiempresa.
Tecnologías:
Frontend: React y TypeScript, conservando los componentes originales.
Backend: Node.js y TypeScript.
API REST segura.
PostgreSQL mediante Supabase.
Supabase Auth para autenticación.
Supabase Storage para documentos.
PostgreSQL con pgvector para recuperación documental.
Google Gemini API para inteligencia artificial.
Sistema de colas para tareas de procesamiento.
Sistema de notificaciones.
Registro de auditoría.
Organiza el proyecto en módulos independientes, reutilizables y mantenibles.
Implementa separación estricta de datos entre usuarios y organizaciones.
Cada despacho debe tener sus propios usuarios, permisos, expedientes, documentos, conversaciones y estadísticas.
Implementa los roles:
Superadministrador.
Administrador de organización.
Abogado.
Asistente jurídico.
Usuario de consulta.
Usuario de solo lectura.
Aplica control de acceso en backend y base de datos. Nunca confíes exclusivamente en permisos del frontend.
FASE 4. AUTENTICACIÓN Y CUENTAS
Implementa:
Registro de usuarios.
Inicio y cierre de sesión.
Confirmación de correo electrónico.
Recuperación de contraseña.
Cambio de contraseña.
Gestión del perfil.
Gestión de sesiones.
Protección de rutas privadas.
Invitaciones a organizaciones.
Asignación de roles.
Bloqueo y reactivación de cuentas.
Registro de actividad.
Los usuarios deben poder acceder desde diferentes dispositivos y mantener sus datos sincronizados.
FASE 5. IMPLEMENTACIÓN DE LAS SEIS HERRAMIENTAS JURÍDICAS
HERRAMIENTA 1: CHAT LEY PY
Implementa un asistente jurídico especializado en legislación paraguaya.
Conecta el chat con Google Gemini mediante el backend.
Nunca expongas claves API en el navegador.
Funciones obligatorias:
Consultas en lenguaje natural.
Identificación de la materia jurídica.
Análisis de la consulta.
Búsqueda de legislación aplicable.
Recuperación de jurisprudencia relacionada.
Consulta de documentos autorizados.
Respuestas fundamentadas.
Referencias a artículos y disposiciones.
Enlaces a fuentes originales.
Estado de verificación de las referencias.
Historial de conversaciones.
Continuación de conversaciones.
Exportación de respuestas.
Copiar citas y referencias.
Búsqueda dentro del historial.
Materias iniciales:
Constitucional.
Civil.
Procesal Civil.
Penal.
Procesal Penal.
Laboral.
Comercial.
Administrativo.
Tributario.
Niñez y Adolescencia.
Familia.
Agrario.
Propiedad intelectual.
Tecnología y derecho digital.
El motor debe responder conforme al derecho paraguayo y diferenciar claramente legislación, jurisprudencia, doctrina y opiniones interpretativas.
Cada respuesta jurídica debe contener, cuando corresponda:
Respuesta principal.
Fundamentación.
Normas aplicables.
Artículos concretos.
Jurisprudencia relacionada.
Fuente documental.
Fecha de consulta.
Estado de vigencia.
Enlaces de verificación.
Advertencias sobre información no confirmada.
Si no encuentra una fuente confiable, debe reconocerlo.
No inventes artículos, leyes, sentencias, números de expedientes ni citas.
HERRAMIENTA 2: VISOR DE EXPEDIENTES
Implementa un gestor real de expedientes judiciales.
Funciones:
Crear expedientes.
Editar expedientes.
Archivar expedientes.
Eliminar con autorización.
Buscar por número de causa.
Buscar por carátula.
Buscar por juzgado.
Identificar partes.
Registrar abogados responsables.
Registrar materia.
Registrar estado procesal.
Registrar fechas importantes.
Adjuntar documentos.
Clasificar archivos.
Crear observaciones.
Registrar actuaciones.
Consultar historial de cambios.
Relacionar expedientes con clientes.
Relacionar expedientes con vencimientos.
Implementa almacenamiento privado y permisos por organización.
Permite importar y exportar información.
IMPORTANTE: no simules acceso al sistema de expedientes del Poder Judicial. Cualquier integración externa debe utilizar una API autorizada o mecanismos oficiales de acceso, respetando autenticación y permisos.
HERRAMIENTA 3: REDACTOR JUDICIAL
Implementa un editor jurídico completo conectado con Gemini y el corpus jurídico.
Funciones:
Crear documentos desde cero.
Generar documentos mediante instrucciones.
Utilizar plantillas jurídicas.
Editar textos.
Guardar automáticamente.
Recuperar versiones anteriores.
Incorporar información de expedientes.
Incorporar citas verificadas.
Revisar fundamentación.
Revisar coherencia.
Corregir ortografía y gramática.
Exportar DOCX.
Exportar PDF.
Imprimir documentos.
Plantillas iniciales:
Demandas.
Contestaciones.
Incidentes.
Recursos de reposición.
Recursos de apelación.
Recursos de nulidad.
Memoriales.
Escritos de mero trámite.
Contratos.
Poderes.
Notas jurídicas.
Dictámenes.
Informes jurídicos.
Cada documento debe poder editarse antes de exportarse.
Nunca inventes datos de partes, hechos, pruebas ni citas normativas.
Solicita los datos faltantes o utiliza campos editables claramente identificados.
HERRAMIENTA 4: LEYES Y JURISPRUDENCIA
Construye un buscador jurídico especializado.
Debe permitir búsquedas por:
Número de ley.
Nombre de ley.
Código.
Artículo.
Palabra clave.
Materia.
Fecha.
Organismo emisor.
Número de sentencia.
Sala.
Tribunal.
Tipo de resolución.
Texto completo.
Conecta las fuentes oficiales disponibles.
Fuentes iniciales:
Biblioteca y Archivo Central del Congreso Nacional: https://www.bacn.gov.py/
Jurisprudencia de la Corte Suprema: https://www.csj.gov.py/jurisprudencia/
Legislación de la Corte Suprema: https://www.csj.gov.py/legislacion
Poder Judicial: https://www.pj.gov.py/
Ministerio Público: https://www.ministeriopublico.gov.py/
Implementa conectores independientes por fuente.
No inventes API que no estén documentadas.
Cuando no exista API pública, utiliza descargas, mecanismos de consulta o procesos de importación autorizados.
Implementa:
Indexación documental.
Búsqueda de texto.
Búsqueda semántica.
Filtros avanzados.
Detección de duplicados.
Relaciones entre normas.
Modificaciones.
Derogaciones.
Vigencia temporal.
Versionado.
Enlaces a documentos originales.
Fecha de última verificación.
Cada resultado debe indicar su procedencia.
HERRAMIENTA 5: PLAZOS PROCESALES
Implementa un sistema de gestión y cálculo de plazos.
Funciones:
Calendario mensual.
Calendario semanal.
Calendario diario.
Creación de vencimientos.
Asociación con expedientes.
Registro de actuaciones.
Alertas.
Notificaciones.
Repetición de recordatorios.
Configuración de prioridades.
Historial de vencimientos.
Identificación de plazos cumplidos.
Identificación de plazos pendientes.
Exportación de agenda.
Implementa un motor de cálculo configurable por regla procesal.
Debe contemplar:
Materia.
Tipo de procedimiento.
Norma aplicable.
Fecha de notificación.
Fecha inicial de cómputo.
Días hábiles o corridos.
Feriados.
Suspensiones.
Reglas especiales.
Prórrogas cuando correspondan.
No utilices una regla universal para todos los procesos.
Conserva la norma que fundamenta cada cálculo y permite revisión profesional.
Las alertas deben poder enviarse dentro de la aplicación y mediante correo electrónico.
Prepara la integración con notificaciones push.
HERRAMIENTA 6: ANALÍTICA Y REPORTES
Implementa un módulo que utilice datos reales.
Indicadores:
Total de expedientes.
Expedientes activos.
Expedientes finalizados.
Expedientes por materia.
Expedientes por responsable.
Vencimientos próximos.
Vencimientos vencidos.
Actividad del despacho.
Documentos generados.
Consultas jurídicas realizadas.
Uso de IA.
Consumo de tokens.
Costos estimados de IA.
Permite filtrar por fechas, usuarios, organización y materia.
Implementa gráficos y tablas.
Permite exportar informes PDF, Excel y CSV.
Los usuarios solo pueden consultar las estadísticas autorizadas para su organización.
FASE 6. MOTOR DE INTELIGENCIA JURÍDICA RAG
Esta fase es crítica.
Construye un sistema RAG real, no una simulación.
Arquitectura:
Conectores de fuentes.
Ingesta documental.
Descarga autorizada.
Extracción de texto.
OCR para documentos escaneados.
Normalización.
Clasificación jurídica.
Extracción de metadatos.
Fragmentación documental.
Generación de embeddings.
Almacenamiento vectorial.
Índice de búsqueda textual.
Recuperación híbrida.
Reordenamiento de resultados.
Construcción de contexto.
Consulta a Gemini.
Validación de citas.
Presentación de fuentes.
Registro de trazabilidad.
Cada fragmento debe conservar:
Documento original.
Número de ley o resolución.
Artículo.
Fecha.
Organismo.
Materia.
Fuente.
URL original.
Estado de vigencia.
Fecha de verificación.
Versión del documento.
Implementa control de documentos derogados, modificados y sustituidos.
El sistema debe poder diferenciar una norma vigente de una norma histórica.
La respuesta de Gemini no constituye por sí sola una verificación jurídica.
La verificación debe comprobar que la fuente recuperada existe y que el fragmento respalda realmente la afirmación.
Si la información es insuficiente, responde que no hay evidencia suficiente.
FASE 7. ADMINISTRACIÓN GENERAL
Construye un panel privado de SUPERADMINISTRADOR.
Debe estar separado del panel de clientes.
Módulos:
7.1 Dashboard
Usuarios registrados.
Usuarios activos.
Organizaciones.
Suscripciones activas.
Pruebas gratuitas.
Suscripciones vencidas.
Ingresos.
Pagos pendientes.
Conversión de pruebas.
Consumo de IA.
Costos.
Incidencias.
7.2 Gestión de usuarios
Buscar usuarios.
Ver perfiles.
Crear usuarios administrativos.
Modificar roles.
Bloquear cuentas.
Reactivar cuentas.
Consultar actividad.
Administrar organizaciones.
7.3 Gestión de planes
Crear planes.
Editar planes.
Activar y desactivar planes.
Configurar precios.
Configurar límites.
Configurar funciones incluidas.
Administrar planes corporativos.
7.4 Facturación
Consultar pagos.
Consultar suscripciones.
Revisar transacciones.
Consultar facturas.
Gestionar reembolsos mediante el proveedor.
Consultar renovaciones.
Consultar fallos de cobro.
7.5 Gestión jurídica
Administrar fuentes.
Ejecutar importaciones.
Revisar documentos.
Consultar errores de indexación.
Reindexar corpus.
Verificar documentos.
Administrar versiones.
Consultar fechas de actualización.
7.6 Soporte
Crear tickets.
Asignar responsables.
Clasificar incidencias.
Responder solicitudes.
Registrar soluciones.
Consultar historial.
7.7 Seguridad y auditoría
Historial de inicios de sesión.
Intentos fallidos.
Cambios de permisos.
Eventos administrativos.
Actividad crítica.
Incidentes de seguridad.
Registro de accesos.
Alertas.
No registres contraseñas, claves privadas ni contenido confidencial innecesario.
Toda acción administrativa sensible debe quedar auditada.
FASE 8. SUSCRIPCIONES Y MODELO COMERCIAL
Configura el modelo comercial definitivo:
SaaS público.
Mercado inicial: Paraguay.
Moneda: guaraníes paraguayos (PYG).
Contratación mensual.
Contratación anual.
Prueba gratuita de siete días.
La prueba debe:
Ser de una sola utilización por cuenta.
Tener fecha de inicio.
Tener fecha de vencimiento.
Tener estado propio.
Registrar su conversión.
No generar cobros automáticos sin autorización expresa.
Implementa los siguientes medios de pago:
Tarjetas de crédito y débito.
Transferencias bancarias.
QR y billeteras electrónicas.
Diseña una arquitectura de proveedores intercambiables.
Implementa:
Checkout.
Identificación de transacciones.
Confirmación mediante webhooks.
Validación criptográfica de firmas.
Idempotencia.
Conciliación.
Registro de pagos.
Estados de pago.
Renovaciones.
Reintentos.
Cancelaciones.
Reembolsos.
No simules pagos.
No almacenes números completos de tarjetas ni CVV.
Investiga proveedores que operen legalmente en Paraguay y verifica cuáles soportan realmente los métodos requeridos, moneda, pagos recurrentes y liquidaciones.
No inventes credenciales, endpoints ni integraciones.
Los precios comerciales deben poder configurarse desde administración y no deben inventarse.
FASE 9. SEGURIDAD Y PROTECCIÓN DE DATOS
Implementa:
Row Level Security.
Autorización por organización.
Protección de endpoints.
Validación de entradas.
Limitación de solicitudes.
Protección contra abuso.
Gestión segura de secretos.
Cifrado en tránsito.
Almacenamiento privado.
URLs firmadas para archivos.
Registro de auditoría.
Backups.
Recuperación ante incidentes.
Políticas de conservación.
Eliminación segura de datos.
Protección contra accesos cruzados entre organizaciones.
Protege especialmente:
Expedientes.
Documentos.
Conversaciones.
Datos personales.
Información de clientes.
Credenciales.
Información de facturación.
No utilices datos reales de clientes durante las pruebas.
FASE 10. HACER FUNCIONAR TODO LO QUE YA EXISTE EN LA PÁGINA
No te limites a las seis herramientas.
Revisa y activa cada elemento de la página original.
Página pública
Navegación.
Enlaces internos.
Botones.
CTA.
Sección de contacto.
Información institucional.
Fuentes oficiales.
Secciones informativas.
Imágenes.
Pie de página.
Enlaces externos.
Adaptación móvil.
Buscador de herramientas
Debe filtrar herramientas y permitir abrirlas.
Filtros de consultas
Deben continuar funcionando y permitir enviar la consulta seleccionada al Chat Ley Py.
Botones Consultar ahora
Deben abrir la aplicación y ejecutar la consulta correspondiente, no mostrar mensajes de demostración.
Modo claro y oscuro
Debe conservarse y funcionar en todas las páginas.
Navegación privada
Cada usuario debe acceder a sus herramientas según sus permisos y suscripción.
Datos demostrativos
Identifica y reemplaza todos los datos ficticios que puedan confundirse con información real.
No publiques estadísticas ficticias, citas ficticias ni estados falsos de verificación.
Los datos de demostración deben estar claramente identificados o ser eliminados.
FASE 11. INTERFAZ DE APLICACIÓN
Construye un entorno privado que incluya:
Dashboard del usuario.
Acceso a las seis herramientas.
Perfil.
Expedientes.
Documentos.
Conversaciones.
Agenda.
Notificaciones.
Suscripción.
Historial de pagos.
Configuración.
Soporte.
Construye también un entorno de administración independiente.
Ambos deben ser adaptables a móviles y computadoras.
Conserva la identidad visual de LEXIA AI Paraguay.
FASE 12. PRUEBAS Y VALIDACIÓN
No declares una función terminada solamente porque se vea correctamente.
Cada módulo debe contar con pruebas reales.
Ejecuta:
Pruebas unitarias.
Pruebas de integración.
Pruebas de API.
Pruebas de base de datos.
Pruebas de autenticación.
Pruebas de permisos.
Pruebas multiempresa.
Pruebas de almacenamiento.
Pruebas del RAG.
Pruebas de citas jurídicas.
Pruebas de cálculo de plazos.
Pruebas de exportación.
Pruebas de facturación.
Pruebas de webhooks.
Pruebas de interfaz.
Pruebas móviles.
Pruebas de seguridad.
Pruebas de carga.
Comprueba especialmente que un usuario de una organización no pueda acceder a los datos de otra.
Comprueba que un pago fallido no active una suscripción.
Comprueba que una misma notificación de pago recibida varias veces no duplique una transacción.
Comprueba que las citas jurídicas no se presenten como verificadas si no se han contrastado.
Comprueba los cálculos de plazos con casos de prueba jurídicamente revisados.
FASE 13. IMPLEMENTACIÓN REAL Y DESPLIEGUE
Utiliza las capacidades de desarrollo full-stack de Google AI Studio.
Trabaja sobre el proyecto actual.
Si necesitas modificar la arquitectura, hazlo sin perder el diseño ni los recursos originales.
Crea todos los archivos, componentes, servicios, controladores, modelos, migraciones y pruebas necesarios.
Prepara:
Entorno de desarrollo.
Entorno de pruebas.
Entorno de producción.
Variables de entorno.
Migraciones.
Documentación técnica.
Scripts de ejecución.
Configuración de despliegue.
Monitoreo.
Registro de errores.
Conecta los servicios reales cuando existan las credenciales y autorizaciones necesarias.
Si falta una credencial, integración, proveedor o permiso externo:
Implementa el adaptador.
Documenta la configuración requerida.
Identifica el bloqueo.
No simules el resultado.
Continúa con las demás funcionalidades independientes.
No afirmes que una integración está activa si todavía no ha sido probada.
FASE 14. EJECUCIÓN POR ETAPAS SIN ABANDONAR EL OBJETIVO
Desarrolla el proyecto de forma ordenada:
ETAPA A: inspección y arquitectura.
ETAPA B: backend, base de datos y autenticación.
ETAPA C: aplicación privada y seis herramientas.
ETAPA D: Gemini, corpus jurídico y RAG.
ETAPA E: administración y estadísticas.
ETAPA F: suscripciones y pagos.
ETAPA G: seguridad, pruebas y despliegue.
No te detengas después de generar una arquitectura o una interfaz.
Implementa código real en cada etapa.
Si el límite de ejecución o contexto impide terminar todo en una sola operación, conserva el estado del proyecto y continúa desde el último módulo completado. No reemplaces la implementación por una explicación.
FASE 15. CRITERIOS DE ACEPTACIÓN
LEXIA AI Paraguay solamente podrá considerarse operativa cuando:
Los usuarios puedan registrarse e iniciar sesión.
Cada usuario tenga su propio espacio.
Los permisos estén comprobados.
Las seis herramientas ejecuten sus funciones.
El Chat Ley Py consulte Gemini.
El RAG recupere documentos reales.
Las fuentes jurídicas sean identificables.
Las citas puedan verificarse.
El visor guarde expedientes.
El redactor genere documentos editables.
El buscador encuentre legislación y jurisprudencia.
Los plazos funcionen con reglas configuradas.
Las notificaciones se envíen.
Las estadísticas utilicen datos reales.
El administrador pueda gestionar la plataforma.
Las suscripciones funcionen.
Los pagos reales estén integrados y validados.
Los datos estén protegidos.
La interfaz original siga funcionando.
Las pruebas automatizadas pasen.
La aplicación pueda desplegarse.
INSTRUCCIÓN FINAL
COMIENZA AHORA.
Primero inspecciona el proyecto completo.
Después implementa directamente los cambios.
No me entregues únicamente un plan de trabajo, una explicación, una arquitectura teórica ni nuevas pantallas visuales.
Necesito código funcional, conexiones reales, persistencia de datos, servicios operativos, controles de seguridad y pruebas.
Prioriza el funcionamiento integral sobre los elementos decorativos.
No elimines nada de la identidad visual original.
No inventes integraciones ni simules servicios externos.
No marques como completada una funcionalidad que todavía dependa de una configuración pendiente.
Mantén un inventario de avance con estos estados:
IMPLEMENTADO Y PROBADO.
IMPLEMENTADO, FALTA CONFIGURACIÓN EXTERNA.
EN DESARROLLO.
PENDIENTE.
Al finalizar cada etapa, informa:
Archivos creados.
Archivos modificados.
Funcionalidades implementadas.
Servicios conectados.
Pruebas ejecutadas.
Resultados obtenidos.
Bloqueos reales.
Próxima tarea técnica.
RESULTADO FINAL: LEXIA AI PARAGUAY debe convertirse en un SaaS jurídico profesional, multiusuario, con inteligencia artificial especializada, seis herramientas operativas, corpus jurídico verificable, administración completa y capacidad de comercialización.
No construyas una segunda maqueta. CONVIERTE LA ORIGINAL EN EL PRODUCTO REAL.
