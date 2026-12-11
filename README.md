# Nulla

> Code is cheap to write. Expensive to run.

For twenty years, software optimized for the cost of writing it. Frameworks, abstraction layers, and shared runtimes were built to save human keystrokes. That trade is over. Writing code is now nearly free; running it is not.

Every instruction a device executes still costs battery, latency, heat, and attention. Nulla is how [Darkroom Engineering](https://darkroom.engineering) builds websites, native apps, TV software, and backend services when agents own the implementation — subtracting everything that does not earn its cycles.

## Three principles

1. **Go as low as the platform allows.** Reach for the native system APIs in every layer: shipped code, UI, and build tooling. Precompute everything known at build time.
2. **Use what the platform ships today.** Build on current browser, OS, and language standards before writing your own layer.
3. **Use each platform to its fullest.** Web, Apple, Windows, Android, TV, and backend each do things the others cannot. Build natively for each instead of shipping a lowest common denominator.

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
