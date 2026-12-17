# Nulla

> Code is cheap to write. Expensive to run.

Nulla is a programming standard for making the most of the machine you have.

Faster hardware lets us spend the extra capacity on what the software does for users, or on making the same software easier to produce. A shortcut a developer takes once runs again on every device, every launch, and every frame.

AI makes it practical to write and maintain a separate implementation for each platform. Use it to specialize, and pass faster hardware on to users as responsiveness, battery life, or work the machine could not do before.

## Three principles

1. **Go as low as the platform allows.** Start with the machine's capabilities. Use the most direct interface that preserves correctness, safety, accessibility, and the intended experience.
2. **Use what the platform ships.** Learn its instructions, system services, controls, and design conventions before building a layer of your own.
3. **Spend code to save computation.** Specialize for each target. Move work out of the user's way, preferably all the way back to the build. Source line count is never a reason to make a device do more work.

## Seven lines

1. No framework, library, or third-party UI runtime ships to web visitors.
2. No webview wrapper or cross-platform UI runtime ships in a native app.
3. Every claim about speed, accessibility, or visual parity comes with a measurement.
4. Accessibility meets WCAG 2.2 AA on web and each platform's assistive guidelines on native.
5. Code never detects or special-cases a test, and no secret ever leaks.
6. Client codebases stay the client's.
7. Takeovers preserve 1:1 visual and behavioral parity while rebuilding everything underneath.

---

[nulla.run](https://nulla.run) · [darkroom.engineering](https://darkroom.engineering) · MIT License
