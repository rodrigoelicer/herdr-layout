# Toast Close

Herdr's notifications (the toasts at the bottom right of the window) with an × on their right
edge that closes one without doing anything else. A click anywhere else on a toast still does
what it says (goes to the agent, opens the Reminders drawer) and closes it. Everything that posts
a notification gets the ×: Herdr's own "agent finished" and "agent needs you", reminders, the
calendar's, errors.

![Toast Close](preview.png)

## What you see

The toast fills the box Herdr gives it, on `popover`, `hover` under the pointer. Left to right,
12 px apart, centred on its height, 18 px padding on the left and 10 on the right:

- an 8 px dot coloured by level (`blocked` for error, `working` for warning, `done` for success,
  `accent` for info), or the toast's 18 px icon when it has one;
- the title (13 px semibold, `foreground`) over the body (12 px, `muted`), each cut to one line;
- the ×: a 14 px Lucide `x` in `muted`, in a 22 px square with radius 5 that turns `selected`
  with the × in `foreground` under the pointer. Tooltip "Close".

A "<machine> needs login" toast shows "<machine> needs a login: run" and the command
`hc machine login <machine>` with a Copy button (Copied once pressed), as Herdr's does.

## How it behaves

- **×** closes the toast and nothing else: no action runs.
- **A click elsewhere** runs the toast's action (if it has one) and closes it.
- **Copy** on a login toast copies the command and keeps the toast open.
- Toasts still go by themselves after their timeout (Herdr's, or the one the poster gives;
  reminders stay 10 minutes, or until that reminder is done or moved).

## Built from

A copy of Herdr's shipped `toast` mod (`herdr-app do mod.clone '{"name":"toast","as":"toast-close"}'`),
with the × added.

**Layout** (`layouts/main-graph.json`): the root has `"toast": "toast-close"`, which makes
Herdr draw every notification with this mod instead of `toast`.

**Mod files** (`mods/toast-close/`):

- `mod.json`: `{ "place": "none" }` (plus the `cloned_from` the clone writes).
- `main.js`: one `View` whose `render` reads `props()`: `{title, body, level, icon, action,
  timeout, overlay, fitHeight}`. The root `h_flex` runs `run(action.name, action.args)` and
  `closeOverlay(props().overlay)` on click. The × is its last child: it stops the press
  (`on_mouse_down("left", …)`) and the click (`cx.stop_propagation()`), then
  `closeOverlay(props().overlay)`.
- `x.svg`: Lucide's `x` (ISC; `LICENSES/Lucide-ISC.txt`), 24 × 24, stroked in `currentColor`,
  drawn with `svg("mods/toast-close/x.svg")`.

**Herdr functions:** `props`, `closeOverlay`, `run`, `theme`; gpui-kit `View`, `div`, `image`,
`svg`; gpui-base `v_flex`, `h_flex`. No programs, files or network.

## Watch out

- The layout's `"toast"` key picks the mod. Without it, or in another layout, Herdr's own toast
  (no ×) draws the notifications.
- The × must stop its click, or the toast's own click runs the action too.
- It's a copy: when Herdr changes its shipped `toast`, this one doesn't follow. Compare
  `mods/toast/main.js` after an update and carry over what's new.

## Done when

- `herdr-app check ~/.config/herdr-app/mods/toast-close` passes.
- With `"toast": "toast-close"` in the layout's root, a notification shows the × on its right.
- The × closes it and nothing else happens; a click on the rest of it runs its action.
- `herdr-app status` lists the toast under `overlays` while it shows, and no longer after the ×.
