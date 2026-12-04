# Wraith Engine: one skeleton, two games

> Built for **Kiroween 2026** · Category: **Skeleton Crew**

| | Link |
|---|---|
| **Hostel 13: Checkout Is Not an Option** (live) | https://hostel-13.vercel.app/ |
| **Escape the Exam** (live) | https://escape-the-exam.vercel.app/ |
| Demo video | [YOUTUBE_URL] |

Best played on a desktop browser with a keyboard. Click the page once so sound can start.

<!-- Add screenshots to docs/screenshots/ and uncomment these two lines:
![Hostel 13](docs/screenshots/hostel13.png)
![Escape the Exam](docs/screenshots/escape-the-exam.png)
-->

## The skeleton

**Wraith Engine** (`packages/wraith-engine`) is a lean, pure TypeScript core for walkable escape-room games. It has no DOM and no rendering code. A level is a JSON file describing rooms, walls, objects and the rules that open the doors:

- **Locks:** item locks, multiple-choice question locks and code locks
- **Story logic:** flags, conditional dialogue variants and HUD objectives that change with progress
- **Flow:** room transitions with entry points, intro text and a win exit

Everything else belongs to the app: movement, art, audio, UI and the rules that make a game feel different.

## Two distinct applications on one foundation

| | Hostel 13 | Escape the Exam |
|---|---|---|
| Feel | Neon haunted-hostel comedy with a story twist | Dark, real-time stealth in a haunted exam hall |
| Movement | Tile-based, WASD | Free movement, camera, flashlight |
| Pressure | None, a slow puzzle story | Timed exam papers, marks, a patrolling Hall Monitor |
| Content | Fixed story: Warden Byte, Echo, a hidden identity | Bring your own questions as a CSV |
| **Shared from the engine** | locks, flags, items, text variants, objectives, room transitions, win state | locks, flags, items, text variants, objectives, room transitions, win state |

### Hostel 13

You arrive to check in and the entrance seals behind you. Talk to the ghosts Warden Byte and Echo, read the clues, collect two clearances and reach the Checkout Gate. The truth is stranger than the paperwork.

### Escape the Exam

You fall asleep in an exam hall and wake up at midnight. The Invigilator will not let anyone leave until every paper is passed. Sneak through a dark school with a flashlight, answer doors as timed exam papers (wrong answers cost marks), and hide behind desks from the Hall Monitor.

**Bring your own question bank.** Load a CSV and the same escape quizzes you on your own subject:

```csv
question,A,B,C,D,correct,clue,hint
Which key uniquely identifies each row?,Foreign key,Primary key,Skeleton key,Monkey key,B,A PRIMARY KEY uniquely identifies each row.,Check the board.
```

- At least **6** valid questions are needed. The game shuffles them and uses 6.
- The `clue` is placed on a board or note in the same room as the question, so every question is answerable in the game.
- There is a sample CSV on the load screen and a demo question set.

## Controls

| | Hostel 13 | Escape the Exam |
|---|---|---|
| Move | WASD | WASD or arrow keys |
| Interact | E | E (also hides behind desks) |
| Pause | Esc | Esc |
| Flashlight / mute | n/a | F / M |
| Skip intro | Space or Esc | Space or Esc |

## How Kiro was used

- **Spec-driven development** for the engine: requirements, design and tasks for `engine-world`, `engine-puzzles` and `engine-story`, run one task at a time (see `.kiro/specs`)
- **Steering docs** (`.kiro/steering`) hold each game's visual direction so Kiro's output stays consistent
- **Property-based testing** with fast-check alongside Vitest unit tests (200+ tests in total)
- **Vibe coding** for the app layers (movement, lighting, scenes, menus) on top of the finished engine
- A staged build log with notes per stage is in `docs/kiro-log.md`

## Project layout

```
packages/wraith-engine/   the skeleton: reusable engine, pure TypeScript
apps/hostel-13/           application 1
apps/escape-the-exam/     application 2
docs/                     story bible, requirements, build log
.kiro/                    specs and steering
```

## Run it locally

```bash
npm install
cd apps/hostel-13        # or apps/escape-the-exam
npm run dev
```

Engine tests, from the repo root: `npm test`

## Disclosure and third-party materials

- **Code:** all application and engine code was written during the Kiroween 2026 submission period; the first commit is dated 28 November 2026. No code from earlier projects was reused. Libraries: TypeScript, Vite, Vitest, fast-check [add any others, such as a CSV parser].
- **Art:** Hostel 13's character art and images were generated with ChatGPT, and its intro video was generated with Google Omni. Escape the Exam has no AI-generated images: all of its characters, props and scenery are drawn in code with Kiro.
- **Sound effects:** generated in code with the Web Audio API.
- **Music** (all from Pixabay, under the Pixabay Content License):
  - Hostel 13: "Halloween Music" by [sutton-cinematic](https://pixabay.com/users/sutton-cinematic-54886804/)
  - Escape the Exam: "Please, Run. (Horror, Creepy Music)" by [XomXomski](https://pixabay.com/users/xomxomski-47693620/)
  - Escape the Exam: "Scary Music Halloween Night" by [echoes_of_lumen](https://pixabay.com/users/echoes_of_lumen-56361169/)
  - Escape the Exam: "Suspense" by [AtlasAudio](https://pixabay.com/users/atlasaudio-54514918/)
- The audio files are under the Pixabay Content License and are not covered by this repository's MIT license.

## Credits

Created by Mirdhula. Built with Kiro, TypeScript and Vite.

## License

MIT
