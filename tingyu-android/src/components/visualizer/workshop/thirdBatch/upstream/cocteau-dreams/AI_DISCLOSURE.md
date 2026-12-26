# AI disclosure: Cocteau Dreams

**Cocteau Dreams was made with substantial AI assistance.** This page says what that means, so you can decide for yourself.

## Who did what
- **The owner** set the art direction (look, motion, references), chose every setting and default, tested the mod by hand inside Folia on a real GPU, and made all final decisions about what ships.
- **Claude (Anthropic's AI assistant)** wrote and iterated the source code (JavaScript modules and GLSL shaders), the automated test suite, and the documentation, following the owner's instructions and feedback over many revisions.
- **Another AI assistant** was used by the owner for part of an earlier clean-up and optimization pass. That pass was reviewed and kept by the owner.

## What the AI could and could not check
- Claude could not run Folia or a GPU. Its checks were automated tests that use stand-in (stub) WebGL and DOM objects, plus Folia's own `dev/folium/check.mjs`. These verify logic, wiring and settings, **not** how the picture looks or how fast it runs.
- How it looks and performs was verified only by the owner, in Folia, on the owner's machine. Results on other GPUs and drivers may differ.
- AI-written code can contain bugs. If something misbehaves, please report it with your GPU and the mod's log.

## What is in the package
- No AI-generated images, audio, video or fonts are shipped. There are no bundled third-party libraries, fonts or media.
- The album cover shown as a backdrop is whatever the host provides for the song you are playing, or an image you pick yourself. It is read at run time and is never copied, stored or redistributed by the mod.
- Visual references (the Metaphor lyric mode's general choreography, music videos, a lettering-animation site, design-system notes) were used for inspiration only. No code or media from them was copied. The shaders are original work.

## Data and privacy
- No network requests and no telemetry. Nothing leaves your computer.
- The `filesystem.data` permission is used only for the optional command that lets you pick your own cover image; the mod stores just the grant that remembers your choice, and releases it when you replace or clear the cover.

## Documentation and preview
- The Spanish, English and Chinese readmes were written with AI. The Chinese one is a machine translation the author cannot proofread.
- `preview.jpg` is the owner's own screenshot of the mod; the lyric and cover art visible in it belong to their rights holders.
