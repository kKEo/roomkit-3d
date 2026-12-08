# Working with coding agents

This page describes what the repository gives a coding agent (Claude Code, Codex, Cursor and the like) so that it can build a scene, or a set of new object types, from a description and prove the result without a person opening a browser. People use the same commands; nothing here is for agents only.

## The ladder

An agent that writes files has to find out whether they are right. Each rung below answers one question, and the cheap ones come first.

| Rung | Command | Costs | Answers |
| --- | --- | --- | --- |
| Facts | `prefabs`, `keys` | a few hundred tokens | what can I place, how big is it, which keys exist? |
| Check | `check <scene> --strict` | under a second, a few lines | is anything broken, impossible, or not what the brief expects? |
| Read back | `describe`, `plan`, `prefab describe` | under a second, some thirty lines | is it the room, or the object, that was asked for? |
| Look | `shots <scene>` | seconds, one picture | does it look right? |
| Play | `play <scene>` | some twenty seconds | can it be played through: is the exit locked at the start, and is there a way to it? |
| A person | the browser | minutes | taste: colour, motion, whether the text fits |

All of them are `node tools/scene.js <command>`; [Commands](commands.md) lists every one. Three ideas keep mistakes from being made in the first place:

- **Say where, not which numbers.** `"at": { "corner": "north-east" }`, `{ "near": "desk", "side": "front" }` and `"facing": "west"` replace coordinate and angle arithmetic ([POI file reference](../reference/poi-json.md#placing-in-words)).
- **The brief as something to run.** `brief.json` holds the description and what must therefore be true; `check` evaluates it on every run ([brief.json reference](../reference/brief-json.md)).
- **One source of facts.** `prefabs` and `keys` print from the code that validates the files, so there is no page to drift.

## Where an agent starts

| File | What it is |
| --- | --- |
| `AGENTS.md` (imported by `CLAUDE.md`) | the entry point: the commands, the coordinate rules, where things are |
| `.claude/skills/build-scene/` | the loop for building or changing a scene, with a worked example |
| `.claude/skills/build-prefab/` | the loop for writing a new object type, and a showroom for a set of them |
| `.claude/settings.json` | lets the scene tool run without asking each time |
| `.mcp.json` | registers the MCP server below for agents working in this repository |

A skill is plain Markdown with a short header; an agent that does not know the format can simply be pointed at the file.

## The MCP server

For a client without a shell or files of its own (a chat app, a desktop client), the same operations are offered over the [Model Context Protocol](https://modelcontextprotocol.io):

```sh
node tools/mcp.js        # speaks MCP over stdin and stdout
```

```json
{ "mcpServers": { "roomkit": { "command": "node", "args": ["/absolute/path/to/roomkit/tools/mcp.js"] } } }
```

Inside the repository the path may be relative, as in the `.mcp.json` that is checked in. The server needs the dev dependencies (`npm install`), as the tests do.

| Tool | Does | Changes files |
| --- | --- | --- |
| `guide` | the orientation (`AGENTS.md`) or one of the two skills, with their shell commands mapped to these tools | no |
| `scene_list`, `scene_read` | the scenes; a scene's files, or the text of one | no |
| `scene_write` | creates or replaces one text file in a scene folder, and answers with the scene's check | yes |
| `scene_remove` | deletes one file of a scene (never `scene.json`), and answers with the check | yes |
| `scene_new` | a new scene folder with a room and one stop; `brief` starts its `brief.json` | yes |
| `scene_check`, `scene_describe`, `scene_plan`, `scene_keys` | as the commands of the same names | no |
| `scene_shots` | the picture sheet, returned as an image | writes the picture to `tools/scene/out/` |
| `scene_play` | a walk-through in the real viewer: the moves of `solution.json`, held against `brief.json › play` | no |
| `prefab_list`, `prefab_check`, `prefab_describe` | as `prefabs`, `prefab check`, `prefab describe` | no |
| `prefab_new`, `showroom` | as `prefab new` and `showroom` | yes |

How it is built, and why:

- **One implementation.** Each tool calls a function in `tools/scene/commands.js`, the one `tools/scene.js` calls for the command line, so the two fronts cannot drift. The functions print nothing and never exit: they return lines.
- **Writing answers with the check.** `scene_write` returns every problem the scene has after the write, so the loop is one call per step, and a tool result is never an error merely because the scene has findings: an error result means the request made no sense (an unknown scene, a path outside the folder).
- **Files stay in their folder.** Paths are relative to one scene folder and may not leave it; only `.json`, `.md`, `.js`, `.svg`, `.txt` and `.csv` can be written, half a megabyte at most. Pictures, video and models are put into the folder by other means.
- **It runs code.** A scene's own object types are JavaScript modules, and checking them runs them in the server's process, as `check` does on the command line. Run the server only over scenes you would run yourself, or check with `apart` (below).

## Checking a scene somebody else wrote

`check` loads a scene's own object types and transforms into the process that prints the verdict. Code that runs there can print a verdict of its own, or end the process with the exit code of a clean scene. When the scene's author is not you, and something depends on the answer, check it apart:

```bash
node --no-warnings --permission --allow-fs-read=* --allow-worker tools/scene.js check <scene> --strict --apart
```

- **`--apart`** (`apart: true` on `scene_check`): the scene's modules are imported only in a worker thread (`tools/scene/apartWorker.js`). The check asks the worker for plain data, what a type's `schema`, `placement`, `hotspots`, `geometry`, `solids` and `keys` give for some props, and holds each answer to the rules of any type's meta. A worker cannot end the process with a code of its choice, and what it writes to its output streams is dropped. One that never answers, or ends itself, is reported as an error of that type.
- **The permission model** (the `node` flags): no code in the process may start a program, load a native add-on or write a file. Without it, code in the worker still could.
- **What it finds is the same.** On every shipped scene the findings are identical with and without `--apart` (`test/apart.test.js`), and it takes about as long.
- **What it does not prove.** A type still describes itself: its box, its clickable parts and the findings of its own check (`PREFAB_…`) are its own word, taken as data. A type that says it is smaller than it draws is found by looking at the scene, with `shots` or in the viewer, not by `check`.
- Every finding is printed on one line, so text from a scene's files cannot pass for a line of the check's own.

Pictures of such a scene are taken the same way:

```bash
node tools/scene.js shots <scene> --apart --built --out=/tmp/sheet.png
```

- **`--apart`** (`apart: true` on `scene_shots`): the scene is not loaded in the command's process. Its stops are read from its JSON files as text, and whether it can be shown at all is for the page to say. `--measure` cannot be used with it.
- **`--built`** (`built: true`): the viewer is served from `dist/` as `npm run build` left it, as plain files. No development server compiles the app, nothing is written into the repository, and a picture takes about half as long.
- **In a container** Chromium has no room for its own sandbox or its shared memory. Name what it needs in `ROOMKIT_CHROMIUM_FLAGS`, for example `--no-sandbox --disable-dev-shm-usage`; the flags are added to the ones `shots` always uses.
- **What a picture does not prove.** The scene's own types run in the page: that is what draws them. A type can draw one thing for a picture and another for a visitor. A picture shows what the page showed, and a person in the viewer has the last word.

A walk-through needs no such option:

```sh
node tools/scene.js play <scene> --built --json
```

- **`play`** never loads the scene in its own process. It reads the stops and walls from the scene's JSON files, the assertions from `brief.json › play` and the moves from `solution.json`, and the scene's code runs only in the pages. `--assert=<file>` and `--solution=<file>` read the two from elsewhere, for assertions that are kept where the scene's builder cannot change them.
- **A move is one a visitor can make.** Go to a stop, click a part of an object, walk onto an object, wait. A solution cannot set a shared value. A stop that is locked refuses the visitor, and an object of a stop is clicked only from that stop.
- **It starts a sync server of its own** (`server/index.js`) on a free port of the machine, and every visitor of the solution is a page of its own in one event. That is how a plate that needs two visitors at once is played.
- **What a walk-through does not prove.** What a click does is decided by the scene's own types, and the pages say which stops are locked. So it shows that the scene can be played through as its builder says and that it starts locked, not that the puzzle is fair or that there is no shorter way. A person in the viewer judges that.

`describe`, `plan`, `prefabs`, `prefab check` and `showroom` have no such mode: they run the scene's code in their own process. Their output is for reading, not for deciding.
- **A sandbox.** `ROOMKIT_SCENES=/some/folder node tools/mcp.js` works on that folder of scenes instead of `public/scenes/` (it needs its own `index.json`: `{ "default": "x", "scenes": [] }`). The tests use this.

The server is `@modelcontextprotocol/server`, a dev dependency; `test/mcp.test.js` drives it with the SDK's client over an in-memory transport.

## Trying it on an agent

The tools were shaped by handing a fresh agent a brief and nothing else, and reading where it stumbled. To repeat that after a change: give an agent that has not seen the repository one paragraph ("an L-shaped gallery, three pictures on the north wall, a desk in the south-east corner facing them, a door that leads back to the whole room"), and judge the result by its own `brief.json` under `check --strict` and by the picture from `shots`. What it gets wrong twice is a fault in the tools or in the instructions, not in the agent. `docs/research/agent-friendly.md` keeps the findings so far.
