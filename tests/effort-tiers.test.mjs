// Tests the real lib/ai/effort-tiers.ts + lib/ai/models.ts reasoning mapping:
// a tier id is the value sent upstream, so it must be one the provider accepts.
// NIM's reasoning_effort enum is none|minimal|low|medium|high|xhigh|max —
// "off" is NOT a member (live probe 2026-10-28 returned HTTP 400 "unknown
// variant `off`"), so the off switch of an effort-param model is "none".

import {
  defaultTier,
  effortLabel,
  effortTiers,
  resolveLevelFor,
  tierIndex,
} from "../lib/ai/effort-tiers.ts";
import { nimReasoningProviderOptions } from "../lib/ai/models.ts";
import { createAssert } from "./harness.mjs";

export async function run() {
  const t = createAssert();

  const effortCfg = (over = {}) => ({
    enabled: true,
    toggleable: true,
    param: "effort",
    effortLevels: ["low", "medium", "high", "xhigh", "max"],
    defaultEffort: "low",
    ...over,
  });

  const boolCfg = (over = {}) => ({
    enabled: true,
    toggleable: true,
    param: "enable_thinking",
    defaultEffort: "on",
    ...over,
  });

  {
    const tiers = effortTiers(effortCfg());
    t.equal(tiers.kind, "discrete", "an effort model with tiers is discrete");
    t.equal(
      tiers.levels.map((x) => x.id).join(","),
      "none,low,medium,high,xhigh,max",
      "an effort-param model's off switch is the enum's \"none\"",
    );
    t.equal(tiers.levels[0].label, "Off", "the off switch reads as \"Off\"");
    t.ok(tiers.canTurnOff, "a model with a working off switch reports canTurnOff");
  }

  {
    const tiers = effortTiers(effortCfg({ offSupported: false }));
    t.equal(
      tiers.levels.map((x) => x.id).join(","),
      "low,medium,high,xhigh,max",
      "offSupported:false floors the slider at the lowest real tier",
    );
    t.ok(!tiers.canTurnOff, "offSupported:false reports no off switch");
  }

  {
    const tiers = effortTiers({
      enabled: true,
      toggleable: true,
      param: "effort",
      defaultEffort: "high",
    });
    t.equal(tiers.kind, "binary", "an effort model with no tier list is binary");
    t.equal(
      tiers.levels.map((x) => x.id).join(","),
      "none,high",
      "a binary effort model maps off → \"none\" and on → \"high\"",
    );
    t.equal(tiers.levels[1].label, "On", "the on switch reads as \"On\"");
  }

  {
    const tiers = effortTiers(boolCfg());
    t.equal(tiers.kind, "binary", "a boolean-param model is binary");
    t.equal(
      tiers.levels.map((x) => x.id).join(","),
      "off,on",
      "a boolean-param model keeps the off/on ids",
    );
  }

  {
    const tiers = effortTiers({
      enabled: true,
      toggleable: false,
      param: "effort",
      defaultEffort: "low",
    });
    t.equal(tiers.kind, "none", "a locked-on reasoner exposes no tiers");
    t.equal(tiers.levels.length, 0, "a locked-on reasoner has no levels");
  }

  {
    t.equal(effortLabel("none"), "Off", "\"none\" reads as \"Off\"");
    t.equal(effortLabel("off"), "Off", "\"off\" reads as \"Off\"");
    t.equal(effortLabel("on"), "On", "\"on\" reads as \"On\"");
    t.equal(effortLabel("xhigh"), "XHigh", "\"xhigh\" reads as \"XHigh\"");
    t.equal(effortLabel("low"), "Low", "\"low\" reads as \"Low\"");
  }

  {
    const cfg = effortCfg();
    const tiers = effortTiers(cfg);
    t.equal(tierIndex(tiers, "medium"), 2, "tierIndex finds a tier by id");
    t.equal(tierIndex(tiers, "off"), -1, "\"off\" is not a tier of an effort model");
    t.equal(tierIndex(tiers, undefined), -1, "no value → no tier");
  }

  {
    const cfg = effortCfg();
    t.equal(
      resolveLevelFor(cfg, "high"),
      "high",
      "a level the model exposes is kept",
    );
    t.equal(
      resolveLevelFor(cfg, "off"),
      "none",
      "\"off\" on an effort model resolves to the provider's \"none\"",
    );
    t.equal(
      resolveLevelFor(cfg, "minimal"),
      "low",
      "a level the model does not expose falls back to its default",
    );
    t.equal(
      resolveLevelFor(effortCfg({ offSupported: false }), "none"),
      "low",
      "the off switch is dropped on a model that cannot turn reasoning off",
    );
    t.equal(
      resolveLevelFor({ enabled: true, toggleable: false, defaultEffort: "on" }, "high"),
      undefined,
      "a locked-on reasoner resolves to no level",
    );
  }

  {
    const cfg = effortCfg();
  }

  {
    const cfg = effortCfg();
    t.equal(
      defaultTier(effortTiers(cfg), cfg)?.id,
      "low",
      "the default tier is the model's default effort",
    );
    t.equal(
      defaultTier(
        effortTiers({ enabled: true, toggleable: true, param: "effort", defaultEffort: "high" }),
        { enabled: true, toggleable: true, param: "effort", defaultEffort: "high" },
      )?.id,
      "high",
      "a binary effort model's default is its on tier",
    );
  }

  {
    const model = {
      id: "probe/model",
      name: "Probe",
      provider: "nim",
      reasoningConfig: effortCfg(),
    };
    const effortOf = (opts) => opts.nim?.reasoningEffort;

    t.equal(
      effortOf(nimReasoningProviderOptions(model, "high")),
      "high",
      "an effort model sends reasoning_effort unchanged",
    );
    t.equal(
      effortOf(nimReasoningProviderOptions(model, "none")),
      "none",
      "the off switch sends reasoning_effort \"none\"",
    );
    t.equal(
      effortOf(nimReasoningProviderOptions(model, "off")),
      "none",
      "a stale \"off\" becomes \"none\" — NIM rejects \"off\"",
    );
    t.equal(
      effortOf(nimReasoningProviderOptions(model, "on")),
      "high",
      "a stale \"on\" becomes \"high\" — NIM rejects \"on\"",
    );
    t.ok(
      effortOf(nimReasoningProviderOptions(model, "off")) !== "off",
      "reasoning_effort never carries the value \"off\"",
    );
    t.ok(
      !("chat_template_kwargs" in (nimReasoningProviderOptions(model, "off").nim ?? {})),
      "an effort model never mixes in chat_template_kwargs",
    );
    t.equal(
      effortOf(
        nimReasoningProviderOptions(
          { ...model, reasoningConfig: effortCfg({ offSupported: false }) },
          "off",
        ),
      ),
      "low",
      "a model that cannot turn reasoning off degrades to its lowest tier",
    );
    t.equal(
      nimReasoningProviderOptions(
        { ...model, reasoningConfig: effortCfg() },
        undefined,
      ).nim?.reasoningEffort,
      undefined,
      "no level sends no effort",
    );
  }

  {
    const model = {
      id: "probe/bool",
      name: "Probe Bool",
      provider: "nim",
      reasoningConfig: boolCfg(),
    };
    t.equal(
      nimReasoningProviderOptions(model, "off").nim?.chat_template_kwargs?.enable_thinking,
      false,
      "a boolean-param model sends enable_thinking:false for off",
    );
    t.equal(
      nimReasoningProviderOptions(model, "on").nim?.chat_template_kwargs?.enable_thinking,
      true,
      "a boolean-param model sends enable_thinking:true for on",
    );
  }

  {
    t.equal(
      Object.keys(nimReasoningProviderOptions(undefined, "high")).length,
      0,
      "no model sends no provider options",
    );
    t.equal(
      Object.keys(
        nimReasoningProviderOptions(
          { id: "x", name: "X", provider: "gateway", reasoningConfig: effortCfg() },
          "high",
        ),
      ).length,
      0,
      "a non-NIM model sends no provider options",
    );
  }

  return { passed: t.passed, failed: t.failed };
}
