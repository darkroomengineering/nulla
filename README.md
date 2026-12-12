# Nulla

> Code is cheap to write. Expensive to run.

Nulla is a programming standard for making the most of the machine you have.

Faster hardware gives us a choice. We can spend the extra capacity on richer experiences, or spend it making the same software easier to produce. A shortcut taken once by a developer can become work repeated on every device, every launch, every frame.

AI makes it practical to write and maintain separate implementations for each platform. Spend that capacity on specialization. Give the user the benefit of faster hardware in responsiveness, battery life, or something the machine could never do before.

## Three principles

1. **Go as low as the platform allows.** Start with the machine's capabilities. Use the most direct interface that preserves correctness, safety, accessibility, and the intended experience.
2. **Use what the platform ships.** Learn its instructions, system services, controls, and design conventions before building a layer of your own.
3. **Spend code to save computation.** Specialize for each target. Move work out of the user's way, preferably all the way back to the build. Source line count is never a reason to make a device do more work.

## Seven lines

1. No framework, library, or third-party UI runtime ships to web visitors.
2. No webview wrapper or cross-platform UI runtime ships in a native app.
3. Every claim about speed, accessibility, or visual parity carries a measurement.
4. Accessibility meets WCAG 2.2 AA on web and each platform's assistive guidelines on native.
5. Code never detects or special-cases a test, and no secret ever leaks.
6. Client codebases stay the client's.
7. Takeovers preserve 1:1 visual and behavioral parity while regenerating everything beneath.

---

[nulla.run](https://nulla.run) · [darkroom.engineering](https://darkroom.engineering) · MIT License
