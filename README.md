# Hockey Scoreboard: Minnesota Moose vs Toronto Maple Leafs

Open `index.html` in Chrome or Edge (double-click works, no server needed). Fullscreen with F11.

## Keys
| Key | Action |
|---|---|
| Q | Goal Minnesota Moose |
| P | Goal Toronto Maple Leafs |
| A / L | +1 shot Moose / Leafs |
| Space | Start / pause clock |
| N | Next period (after 3rd goes to 5:00 overtime) |
| Z | Undo last goal |

Type a scorer name in the box before pressing GOAL to show it on the goal screen.
RESET needs two clicks. Score is saved in the browser, so refreshing keeps it.

## Goal animations (three.js + anime.js)
Each team cycles through its own set, so back-to-back goals look different:
- Moose (red): Goal Light Siren, Moose Logo Shatter, Puck Rocket into the net
- Leafs (blue): Maple Leaf Storm, Logo Vortex, Ice Shatter

three.js and anime.js are bundled in `js/vendor`, so it works offline.
