# Saumya Patel Portfolio Card

## Design intent

This is a single-page personal profile card for Saumya Patel, an AI Product Developer and Frontend-Leaning Product Engineer. It should feel like a small interactive world that opens into a professional identity, not like a generic dashboard or a static resume tile.

The main idea is a two-state universe:

- **Ascension** is the light theme. It represents repair, alignment, clarity, and rebuilding.
- **Doomsday** is the dark theme. It represents fracture, collapse, scattered systems, and time running out.

The profile card is the destination. The animated world is the transition into it.

The visual reference is the chapter-based, cinematic interaction language of [ysuriadesign.co](https://ysuriadesign.co/). The portfolio should borrow the feeling of a guided visual journey, not its exact layout, copy, imagery, or branding.

## Content contract

The card must retain these facts:

- Name: Saumya Patel
- Role: AI Product Developer & Frontend-Leaning Product Engineer
- Partnership: Partner @ Entrext Labs
- Location: Ahmedabad, India
- Bio: Execution-first AI builder shipping live SaaS tools like STAGE and enterprise AI workflows.
- Technical skills: exactly three badges
  - React & Next.js
  - TypeScript & Node.js
  - AI Workflows & RAG
- Links:
  - STAGE: https://stage.entrext.com
  - GitHub: https://github.com/sp25126
  - LinkedIn: https://linkedin.com/in/saumya-rajeshbhai-patel-857290372
  - Copy email: saumyavishwam@gmail.com

Do not add testimonials, metrics, fake project counts, fake availability claims, or invented work history.

There is one identity mark, `SP`. Do not repeat it as a portrait, badge, footer icon, or decorative orb. There is no STAGE pin or annotation system in this design.

## Visual character

The card should feel cinematic but controlled, technical but human, precise, with a trace of cosmic scale. It is quiet when idle and expressive only during transitions.

Richness belongs to the world animation and the thread. The chrome stays restrained: neutral surfaces, thin borders, one accent, and readable type.

## Theme system

### Ascension

Ascension is the default when the device prefers light mode and no saved preference exists.

- Canvas: `#f7f5f0`
- Card: `#ffffff`
- Raised surface: `#faf9f6`
- Primary text: `#141416`
- Secondary text: `#52525b`
- Muted text: `#77777f`
- Accent: brushed gold `#8b6416`
- Accent wash: `#f4ead1`
- Display type: Cormorant Garamond
- Interface type: Plus Jakarta Sans
- Meta type: JetBrains Mono

Ascension world motion:

- Fragments enter from the left and lower-left edges.
- Pieces slow as they approach the world core.
- Cracks close in reverse order.
- The gold thread draws the fragments into alignment.
- The final world is stable, with only a small residual orbit.

### Doomsday

Doomsday is the default when the device prefers dark mode and no saved preference exists.

- Canvas: `#08080b`
- Card: `#111116`
- Raised surface: `#17171d`
- Primary text: `#f4f4f5`
- Secondary text: `#c4c4cc`
- Muted text: `#9a9aa8`
- Accent: molten red `#e53935`
- Accent wash: `rgba(229, 57, 53, 0.14)`
- Display type: Syne
- Interface type: Plus Jakarta Sans
- Meta type: JetBrains Mono

Doomsday world motion:

- The world breaks from the right side first.
- Larger fragments scatter outward to the right.
- Smaller debris falls diagonally toward the left.
- The red thread stretches, then loses tension as the world collapses.
- The final idle state remains dark and quiet; it does not loop with a loud explosion.

## Spatial composition

Desktop card:

- Maximum width: 560px
- Centered in the viewport
- Header height: approximately 72px
- Main content padding: 40px
- Main grid: identity copy on the left, world window and location on the right
- Bio, skills, and links span the full card width
- One `SP` mark in the header only

Mobile card:

- Full width from edge to edge
- No horizontal overflow
- Header and content use 16px side padding
- World window becomes smaller but remains visible
- Skill badges stack into one column below 500px
- Controls remain at least 44px tall

## Storyboard and choreography

### Frame 00: Device awakening

The page detects the device theme and applies it before the animation starts. The card is present in the document but visually subdued behind the portal so the page remains available if JavaScript fails.

### Frame 01: World seed

A small orb appears in the center of a full-screen portal canvas. It has a thin contour, a few cracks, and sparse particles. No text-heavy loading screen is shown.

### Frame 02: Crack

The orb opens along irregular fracture lines. Doomsday cracks widen and separate. Ascension cracks briefly appear, then begin to close.

### Frame 03: World state

In Doomsday, the right side scatters and debris travels toward the left. In Ascension, debris travels from the left and lower-left toward the world core. This is the main visual moment.

### Frame 04: Thread and door

The red or gold thread finds the future card position and creates a narrow door. The card begins to emerge behind the door.

### Frame 05: Card reveal

The header, identity, skills, and links settle in that order. The portal fades, leaving the world window on the right side of the card as a small echo of the larger animation.

### Frame 06: Idle profile

The card is fully interactive. The world is nearly still. A tiny orbit may continue, but there is no aggressive looping pulse, floating movement, or constant shake.

### Theme switch sequence

1. The user activates the theme button or presses `T`.
2. The current theme remains visible for a short beat.
3. The thread begins at the exact toggle location.
4. The thread travels through a curved path toward the opposite side of the card.
5. The opposite door opens.
6. Theme tokens switch when the thread reaches the door.
7. The new world rebuilds or destroys according to the target theme.
8. The button re-enables after the transition settles.

The theme button must be disabled during the travel sequence so transitions cannot overlap.

## WebGL architecture

Use two zero-dependency WebGL canvases:

1. **Portal canvas**: fixed to the viewport for the intro and theme travel sequence.
2. **World canvas**: positioned inside the card as a quiet ambient layer.

The shaders should be procedural and light:

- signed-distance orb contour
- crack lines made from thin radial segments
- a small number of particles
- one curved filament path
- no downloaded textures
- no 3D models
- no large noise pass

Performance rules:

- Cap device pixel ratio at 1.5.
- Pause animation when the document is hidden.
- Stop the intro after roughly 1.3 seconds.
- Use `prefers-reduced-motion` to replace travel with a short crossfade.
- If WebGL is unavailable, use the CSS card and a static orb/window treatment.
- The page must remain usable if the shader fails to compile.

## Interaction and accessibility

- Theme button has an accessible label describing the target theme.
- `T` toggles theme unless the user is typing in an input or editable element.
- `Escape` skips the portal transition.
- `Enter profile` skips the initial portal intro.
- Theme changes are announced through an `aria-live` region.
- All buttons and links have visible `:focus-visible` states.
- Touch targets are at least 44px tall.
- Motion is disabled or reduced under `prefers-reduced-motion: reduce`.
- The loader never becomes a permanent blocker.
- Local storage failures must not break theme selection or page loading.

## Motion language

Use one easing curve: `cubic-bezier(0.22, 1, 0.36, 1)`.

- Small controls: 120–180ms
- Portal travel: 800–1000ms
- Intro reveal: 1200–1400ms
- Card entrance: 400–520ms
- No bounce, elastic easing, parallax, or continuous screen shake
- Do not animate layout properties such as width, height, margin, or padding

## Implementation files

- `index.html`: semantic structure, content, canvases, and controls
- `styles.css`: theme tokens, layout, card styling, portal overlay, responsive rules, and reduced-motion rules
- `script.js`: theme persistence, portal state machine, WebGL renderers, keyboard behavior, copy email, and fallbacks

## Acceptance criteria

- The first load uses the system theme unless a saved theme exists.
- The portal opens into the card and can be skipped.
- Doomsday visibly scatters the world from the right and drops debris toward the left.
- Ascension visibly rebuilds the world from the left toward the right-side world core.
- Theme switching uses the thread and opposite door sequence.
- There is one SP mark and no STAGE pin system.
- The card remains readable throughout the effect.
- The design works at 375px, 768px, and 1440px widths.
- WebGL, localStorage, and motion failures have safe fallbacks.
