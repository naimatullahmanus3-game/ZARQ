import Link from "next/link";

const pillars = [
  {
    title: "Tactical over twitch",
    body: "Reading terrain, timing rotations and choosing engagements matters more than raw reflex. The safe circle is a convex polygon, so every step creates a real decision instead of a walk in one direction.",
  },
  {
    title: "The world participates",
    body: "Weather, time of day, storm cells and zone geometry are not decoration. Forecasts are published at match start, so the map tells you what it is about to do before you commit to a route.",
  },
  {
    title: "Legible adaptive AI",
    body: "Bots build a model of you — aggression, skill, preferred range, discipline — and change how they engage. They only ever act on what they have actually perceived, and in squad mode they share that over the radio.",
  },
];

const facts = [
  { k: "20.5 min", v: "Zone timeline, 8 stages" },
  { k: "1.6 km", v: "Prototype greybox, 3 regions" },
  { k: "16", v: "Player + 15 bots" },
  { k: "19/19", v: "Automated acceptance checks" },
];

export default function Home() {
  return (
    <main className="min-h-screen bg-black text-zinc-100 antialiased">
      <div className="mx-auto max-w-5xl px-6">
        <header className="flex items-center justify-between py-8">
          <span className="text-xl font-black tracking-[0.35em]">ZARQ</span>
          <nav className="flex items-center gap-6 text-sm text-zinc-400">
            <a href="#pillars" className="transition-colors hover:text-zinc-100">
              Pillars
            </a>
            <a href="#docs" className="transition-colors hover:text-zinc-100">
              Design
            </a>
            <Link
              href="/game"
              className="rounded-md bg-zinc-100 px-4 py-2 font-medium text-black transition-colors hover:bg-white"
            >
              Play the slice
            </Link>
          </nav>
        </header>

        <section className="pt-20 pb-16">
          <p className="mb-6 text-xs font-semibold tracking-[0.3em] text-emerald-400">
            TACTICAL BATTLE ROYALE — WEB VERTICAL SLICE
          </p>
          <h1 className="max-w-3xl text-5xl font-black leading-[1.05] tracking-tight sm:text-6xl">
            Survive the weather. Read the ring. Outthink the bots.
          </h1>
          <p className="mt-6 max-w-2xl text-lg leading-8 text-zinc-400">
            ZARQ is a tactical battle royale built on three ideas: terrain and
            weather change the fight, the safe zone is a shape rather than a
            circle, and the opposition is an AI that studies how you play instead
            of chasing you down a corridor.
          </p>
          <div className="mt-10 flex flex-wrap items-center gap-4">
            <Link
              href="/game"
              className="rounded-md bg-emerald-500 px-6 py-3 font-semibold text-black transition-colors hover:bg-emerald-400"
            >
              Launch the prototype
            </Link>
            <a
              href="#docs"
              className="rounded-md border border-zinc-800 px-6 py-3 font-semibold text-zinc-300 transition-colors hover:border-zinc-600"
            >
              Read the design docs
            </a>
          </div>
          <p className="mt-4 text-sm text-zinc-500">
            No install, no account. WASD to move, mouse to aim, F3 for the debug
            overlay, Tab for third person.
          </p>
        </section>

        <section id="pillars" className="border-t border-zinc-900 py-16">
          <h2 className="mb-10 text-sm font-semibold tracking-[0.3em] text-zinc-500">
            THE THREE PILLARS
          </h2>
          <div className="grid gap-8 sm:grid-cols-3">
            {pillars.map((p) => (
              <div key={p.title}>
                <h3 className="mb-3 text-lg font-bold">{p.title}</h3>
                <p className="text-sm leading-6 text-zinc-400">{p.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="border-t border-zinc-900 py-16">
          <dl className="grid gap-8 sm:grid-cols-4">
            {facts.map((f) => (
              <div key={f.k}>
                <dt className="text-3xl font-black text-emerald-400">{f.k}</dt>
                <dd className="mt-1 text-sm text-zinc-500">{f.v}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section id="docs" className="border-t border-zinc-900 py-16">
          <h2 className="mb-10 text-sm font-semibold tracking-[0.3em] text-zinc-500">
            DESIGN DOCS
          </h2>
          <ul className="grid gap-3 text-sm text-zinc-400 sm:grid-cols-2">
            {[
              "01 — Vision & pillars",
              "02 — Core loop & zone",
              "03 — Combat & weapon table",
              "04 — Adaptive AI & fairness",
              "05 — World, weather & operators",
              "06 — Netcode & anti-cheat",
              "07 — Technical architecture",
              "08 — Roadmap & exit criteria",
              "09 — Monetisation",
              "10 — Prototype spec",
              "11 — Prototype build log",
            ].map((d) => (
              <li key={d} className="border-l border-zinc-800 pl-4">
                {d}
              </li>
            ))}
          </ul>
          <p className="mt-6 text-sm text-zinc-500">
            Full documents live in <code className="text-zinc-300">docs/design/</code>{" "}
            in the repository.
          </p>
        </section>

        <footer className="border-t border-zinc-900 py-10 text-sm text-zinc-600">
          ZARQ — free to play, cosmetic-only monetisation. In development.
        </footer>
      </div>
    </main>
  );
}
