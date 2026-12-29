# herdr-layout

Mods para [Herdr](https://herdr.dev) y Claude Code. Para agregar uno, pídele al agente de Herdr:
"Agrega el mod `mods/<nombre>` de https://github.com/rodrigoelicer/herdr-layout"
(o `claude-mods/<nombre>` para los de Claude Code).

## Herdr

| Mod | Qué hace |
| --- | --- |
| ⭐ `spaces-tree` | Barra lateral con tus espacios y sus agentes, sub-agentes y rama de git. Un clic en un sub-agente abre su chat, solo para leer. Con clic derecho sobre un agente lo marcas como no leído, lo detienes, le cambias el nombre o lo cierras. Un lápiz marca los chats con texto sin enviar. Trae los mods de Claude Code `background-agents`, que le pasa los sub-agentes y el modelo, y `draft-flag`, que le avisa de los borradores. |
| ⭐ `space-home` | Una pestaña Home por espacio: al cerrar las demás pestañas el espacio queda dormido, con sus chats recientes de Claude para retomarlos. |
| ⭐ `git-graph` | Historial de git como el Git Graph de VS Code, con stashes, filtro de ramas y búsqueda. |
| ⭐ `resume-chats` | Recupera tus chats de Claude después de reiniciar el Mac. Trae el mod de Claude Code que recuerda qué chat tenía cada pestaña. |
| `tabs-graph` | Barra de pestañas con íconos de archivo y una cuenta regresiva a tu próxima reunión. |
| `rail` | Íconos en el borde derecho que abren Archivos, Cambios, Docker, Calendario y Recordatorios en un panel. |
| `files-edit` | Árbol de archivos con búsqueda y un editor, con ⌘F para buscar en el archivo. Arrastra un archivo a una terminal para pegar su ruta. |
| `git-changes` | Agrega al stage, saca del stage, descarta, haz commit y mira los diffs. |
| `graph-chip` | Cmd-G abre Git Graph al lado de la terminal. |
| `docker` | Contenedores con iniciar, detener, reiniciar y compose up, agrupados por proyecto. |
| `calendar` | Las reuniones de hoy desde el Calendario de macOS, con botón para unirse y avisos antes de cada una. |
| `reminders` | Recordatorios que le pides a Claude, con Abrir en Claude cuando vencen. Trae la skill de Claude Code que los crea. |
| `new-menu-here` | El menú del + de la barra de pestañas abre la pestaña nueva en la carpeta del espacio, aunque el foco esté en Git Graph u otro panel. |
| `toast-close` | Las notificaciones de Herdr con una × para cerrarlas sin abrir lo que avisan. |
| `mcp` | Los servidores MCP del proyecto y si cada uno conecta. |
| `claude-usage` | Los límites de 5 horas y semanal de tu plan de Claude. Trae el mod de Claude Code `usage-feed`, que se los pasa. |
| `memory` | La presión de memoria en la barra de estado, y qué está usando memoria. |

## Claude Code

Funcionan en cualquier terminal, con o sin Herdr.

| Mod | Qué hace |
| --- | --- |
| ⭐ `copy-button` | Un botón de copiar bajo cada bloque de la respuesta de Claude. |
| `reply-contrast` | Enmarca la respuesta final de Claude y atenúa el texto entre herramientas. |
| `compact-diffs` | Los cambios a archivos se muestran como una línea con conteos en vez del diff completo. |
