"use client";

import { useRef, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { motion, useScroll, useTransform } from "framer-motion";
import {
  ArrowRight,
  Shield,
  Layers,
  Code,
  Mic,
  SquareTerminal,
  GitBranch,
} from "lucide-react";
import { Button } from "@/components/ui/button";

// Copy reflects the live app (2026-10): the actual fleet, tools, and surfaces —
// no invented stats. Icons lucide only (anti-emoji).
const FEATURES = [
  {
    icon: Layers,
    title: "Eight-model engine",
    desc: "Route between Step 5 Preview, Nemotron Lightning, DeepSeek Flash, Muse Glimmer, Laguna, Gemma, GLM 5.3 Flash, and DiffusionGemma. Health-checked live, slow-but-up never reads as down.",
    stat: "8",
    statLabel: "models live",
    span: "lg:col-span-2",
  },
  {
    icon: Shield,
    title: "Tool approvals",
    desc: "Web fetches, document writes, and agent teams gate behind a card you answer. The turn holds open until you decide — never silently proceeds.",
    stat: "Hold",
    statLabel: "to resume",
    span: "",
  },
  {
    icon: SquareTerminal,
    title: "Run code inline",
    desc: "JavaScript and TypeScript blocks get a Run button — executed in a sandboxed frame, output pinned under the snippet.",
    stat: "Sandbox",
    statLabel: "iframe",
    span: "",
  },
  {
    icon: GitBranch,
    title: "Sub-agent teams",
    desc: "One prompt fans out into named research and write agents. Watch the orchestration card settle as each returns.",
    stat: "Multi",
    statLabel: "agent",
    span: "lg:col-span-2",
  },
  {
    icon: Code,
    title: "Artifacts panel",
    desc: "Documents, HTML, SVG, Mermaid, and tables render beside the chat — versioned, downloadable, persistent.",
    stat: "Side",
    statLabel: "panel",
    span: "",
  },
  {
    icon: Mic,
    title: "Dictate",
    desc: "Speak instead of type. Web Speech dictation lands straight in the composer with interim preview.",
    stat: "Voice",
    statLabel: "input",
    span: "",
  },
];

const stagger = {
  hidden: {},
  show: { transition: { staggerChildren: 0.08 } },
};

const fadeUp = {
  hidden: { opacity: 0, y: 20 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.55, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] },
  },
};

export default function LandingPage() {
  const heroRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLDivElement>(null);

  const { scrollYProgress } = useScroll({
    target: imageRef,
    offset: ["start end", "end start"],
  });
  const imageY = useTransform(scrollYProgress, [0, 1], [50, -50]);
  const imageOpacity = useTransform(scrollYProgress, [0, 0.3, 0.7, 1], [0, 1, 1, 0.25]);
  const imageScale = useTransform(scrollYProgress, [0, 0.4], [0.88, 1]);

  useEffect(() => {
    let ctx: { revert: () => void } | null = null;
    import("gsap").then(({ gsap }) => {
      if (!heroRef.current) return;
      ctx = gsap.context(() => {
        gsap.to(".spot", {
          duration: 12,
          backgroundPosition: "100% 100%",
          repeat: -1,
          yoyo: true,
          ease: "none",
        });
      }, heroRef.current);
    });
    return () => ctx?.revert();
  }, []);

  return (
    <main ref={heroRef} className="relative min-h-[100dvh] flex flex-col bg-background overflow-x-hidden w-full">
      {/* ── Ambient Background ── */}
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] rounded-full bg-[radial-gradient(circle,color-mix(in_srgb,var(--primary)_6%,transparent)_0%,transparent_70%)]" />
        <div className="spot absolute inset-0 leopard-texture opacity-40" />
        <div
          className="absolute inset-0 opacity-[0.02]"
          style={{
            backgroundImage:
              "linear-gradient(rgba(255,255,255,0.1) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.1) 1px, transparent 1px)",
            backgroundSize: "60px 60px",
          }}
        />
      </div>

      {/* ── Navigation ── */}
      <motion.nav
        initial={{ opacity: 0, y: -16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.15 }}
        className="relative z-20 flex items-center justify-between px-6 sm:px-10 py-5"
      >
        <Link href="/" className="flex items-center gap-2 group">
          <span className="font-signature text-2xl sm:text-3xl text-brand text-glow-amber transition-all group-hover:tracking-wider">
            Leopard
          </span>
        </Link>
        <div className="flex items-center gap-1.5 sm:gap-2">
          <Link href="/sign-in">
            <Button
              variant="ghost"
              className="text-soft hover:text-foreground hover:bg-fill font-mono text-sm"
            >
              Sign In
            </Button>
          </Link>
          <Link href="/sign-in">
            <Button className="bg-primary text-primary-foreground hover:bg-primary/90 font-body text-sm h-9 px-5 active:scale-[0.97] transition-transform">
              Open app
              <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
            </Button>
          </Link>
        </div>
      </motion.nav>

      {/* ── Hero ── */}
      <div className="relative z-10 flex flex-col items-center justify-center px-6 text-center pt-14 pb-6">
        <motion.div
          variants={stagger}
          initial="hidden"
          animate="show"
          className="w-full max-w-5xl mx-auto"
        >
          <motion.h1
            variants={fadeUp}
            className="font-signature leading-[1.15] mb-8 tracking-tight text-[clamp(3.5rem,11vw,8.5rem)] text-brand text-glow-amber"
          >
            Leopard
          </motion.h1>

          <motion.p
            variants={fadeUp}
            className="text-lg sm:text-xl text-soft font-mono max-w-2xl mx-auto mb-3 leading-relaxed"
          >
            Predatory precision. Lightning speed.
          </motion.p>
          <motion.p
            variants={fadeUp}
            className="text-sm text-muted-foreground font-mono max-w-xl mx-auto mb-9"
          >
            A multi-model chat workbench — streaming, tools, agents, and
            artifacts in one pane, with your data in your own Convex instance.
          </motion.p>

          <motion.div variants={fadeUp} className="flex flex-wrap items-center justify-center gap-3 mb-10 px-2">
            <Link href="/sign-in">
              <Button
                size="lg"
                className="bg-primary text-primary-foreground hover:bg-primary/90 font-body text-base h-12 px-7 sm:px-9 glow-amber-intense active:scale-[0.97] transition-all"
              >
                Start chatting
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </Link>
            <a href="#features">
              <Button
                size="lg"
                variant="ghost"
                className="font-mono text-sm h-12 px-5 sm:px-6 text-soft hover:text-foreground active:scale-[0.97] transition-all"
              >
                See what's inside
              </Button>
            </a>
          </motion.div>

          <motion.p
            variants={fadeUp}
            className="text-[11px] font-mono text-muted-foreground tracking-[0.18em] uppercase"
          >
            Dherain Goud <span className="inline-block w-1 h-1 rounded-full bg-primary align-middle mx-2" /> v1
          </motion.p>
        </motion.div>
      </div>

      {/* ── Leopard Illustration ── */}
      <div ref={imageRef} className="relative z-10 flex items-center justify-center py-8 px-6">
        <motion.div
          style={{ y: imageY, opacity: imageOpacity, scale: imageScale }}
          className="max-w-2xl w-full"
        >
          <Image
            src="/leopard.svg"
            alt="Leopard — prowling with precision"
            width={800}
            height={400}
            className="w-full h-auto drop-shadow-[0_0_60px_color-mix(in_srgb,var(--primary)_15%,transparent)] select-none"
            draggable={false}
            priority
          />
          <div className="absolute inset-0 -z-10 flex items-center justify-center pointer-events-none">
            <div className="w-[70%] h-[60%] rounded-full bg-[radial-gradient(circle,color-mix(in_srgb,var(--primary)_8%,transparent)_0%,transparent_65%)] blur-2xl" />
          </div>
        </motion.div>
      </div>

      {/* ── Features: asymmetric bento, zero dead cells ── */}
      <motion.section
        id="features"
        variants={stagger}
        initial="hidden"
        whileInView="show"
        viewport={{ once: true, margin: "-60px" }}
        className="relative z-10 px-6 sm:px-10 pb-24 pt-10"
      >
        <motion.div variants={fadeUp} className="text-left max-w-5xl mx-auto mb-10">
          <p className="text-[10px] font-mono text-brand uppercase tracking-[0.2em] mb-2">
            Inside the workbench
          </p>
          <h2 className="text-xl sm:text-2xl font-display text-foreground font-semibold tracking-tight">
            Everything the chat surface actually does
          </h2>
        </motion.div>

        <div className="max-w-5xl mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 grid-flow-dense">
          {FEATURES.map((f) => (
            <motion.div
              key={f.title}
              variants={fadeUp}
              className={`group relative rounded-2xl border border-hairline bg-wash p-6 transition-all duration-300 hover:border-primary/15 hover:bg-wash hover:-translate-y-0.5 ${f.span}`}
            >
              <div className="absolute inset-0 rounded-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-500 bg-[radial-gradient(circle_at_50%_0%,color-mix(in_srgb,var(--primary)_5%,transparent)_0%,transparent_60%)] pointer-events-none" />
              <div className="relative z-10">
                <div className="flex items-start justify-between mb-4">
                  <div className="w-10 h-10 rounded-xl bg-wash border border-hairline flex items-center justify-center transition-colors group-hover:bg-primary/10">
                    <f.icon strokeWidth={1.75} className="h-[18px] w-[18px] text-muted-foreground group-hover:text-brand transition-colors" />
                  </div>
                  <div className="text-right">
                    <p className="text-base font-mono text-brand font-semibold leading-none tabular-nums">
                      {f.stat}
                    </p>
                    <p className="text-[10px] font-mono text-muted-foreground uppercase tracking-wider mt-1">
                      {f.statLabel}
                    </p>
                  </div>
                </div>
                <h3 className="text-sm font-semibold text-foreground mb-1.5 font-mono tracking-tight">
                  {f.title}
                </h3>
                <p className="text-xs text-muted-foreground font-mono leading-[1.7]">
                  {f.desc}
                </p>
              </div>
            </motion.div>
          ))}
        </div>
      </motion.section>

      {/* ── Footer ── */}
      <motion.footer
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1 }}
        className="relative z-10 text-center py-6 border-t border-hairline"
      >
        <p className="text-[11px] text-muted-foreground font-mono">
          © {new Date().getFullYear()} Leopard · Built with precision
        </p>
      </motion.footer>
    </main>
  );
}
