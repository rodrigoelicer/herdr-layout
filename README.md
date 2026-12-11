# herdr-layout

Mods para [Herdr](https://herdr.dev) y Claude Code. Para agregar uno, pídele al agente de Herdr:
"Agrega el mod `mods/<nombre>` de https://github.com/rodrigoelicer/herdr-layout".

## Herdr

| Mod | Qué hace |
| --- | --- |
| `spaces-tree` | Barra lateral con tus espacios y sus agentes, sub-agentes y rama de git. Con clic derecho sobre un agente lo marcas como no leído, lo detienes, le cambias el nombre o lo cierras. |
| `space-home` | Una pestaña Home por espacio: al cerrar las demás pestañas el espacio queda dormido, con sus chats recientes de Claude para retomarlos. |
| `tabs-graph` | Barra de pestañas con íconos de archivo y una cuenta regresiva a tu próxima reunión. |
| `rail` | Íconos en el borde derecho que abren Archivos, Cambios, Docker, Calendario y Recordatorios en un panel. |
| `files-edit` | Árbol de archivos con búsqueda y un editor. Arrastra un archivo a una terminal para pegar su ruta. |
| `git-changes` | Agrega al stage, saca del stage, descarta, haz commit y mira los diffs. |
| `git-graph` | Historial de git como el Git Graph de VS Code, con stashes, filtro de ramas y búsqueda. |
| `graph-chip` | Cmd-G abre Git Graph al lado de la terminal. |
| `docker` | Contenedores con iniciar, detener, reiniciar y compose up, agrupados por proyecto. |
| `calendar` | Las reuniones de hoy desde el Calendario de macOS, con botón para unirse y avisos antes de cada una. |
| `reminders` | Recordatorios que le pides a Claude, con Abrir en Claude cuando vencen. |
| `mcp` | Los servidores MCP del proyecto y si cada uno conecta. |
| `claude-usage` | Los límites de 5 horas y semanal de tu plan de Claude. |
| `memory` | La presión de memoria en la barra de estado, y qué está usando memoria. |
| `project` | Botones por espacio para copiar un JWT o lanzar una tarea a un agente. |
| `resume-chats` | Recupera tus chats de Claude después de reiniciar el Mac. |

## Claude Code

| Mod | Qué hace |
| --- | --- |
| `reply-contrast` | Enmarca la respuesta final de Claude y atenúa el texto entre herramientas. |
| `copy-button` | Un botón de copiar bajo cada bloque de la respuesta de Claude. |
| `compact-diffs` | Los cambios a archivos se muestran como una línea con conteos en vez del diff completo. |
| `background-agents` | Muestra los sub-agentes y el modelo de Claude en `spaces-tree`. |
| `usage-feed` | Le pasa los límites de tu plan a `claude-usage`. |
| `reminders` | La skill que crea los recordatorios de `reminders`. |
| `resume-chats` | Le dice a `resume-chats` qué chat tenía cada pestaña. |
