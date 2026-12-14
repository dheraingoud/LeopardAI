"use client";
// Ask-user card on the shadcn Item and Button: the model's clarifying question with one button per option.

import { useState, type ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { Item, ItemContent, ItemFooter, ItemTitle } from "@/components/ui/item";
import { cn } from "@/lib/utils";
import { field, mono, paper } from "./surfaces";

export function AskUserCard({
  question,
  options,
  onPick,
  onSkip,
  onBack,
  progress,
  className,
  ...props
}: Omit<ComponentProps<"div">, "children" | "onPick" | "onSkip"> & {
  question: string;
  options: readonly string[];
  onPick: (choice: string) => void;
  onSkip?: () => void;
  onBack?: () => void;
  progress?: string;
}) {
  return (
    <Item
      role="alertdialog"
      aria-label="Question"
      tabIndex={-1}
      ref={(el: HTMLDivElement | null) => el?.focus()}
      className={cn(
        paper,
        "flex-col items-stretch gap-3.5 rounded-2xl p-4 focus-visible:ring-1 focus-visible:ring-[#ffb400]/40",
        className,
      )}
      {...props}
    >
      <ItemContent className="gap-3.5">
        <ItemTitle className="w-full text-[13.5px] line-clamp-none dark:text-[#e8e8e8] light:text-[#1f1607]">
          {question}
        </ItemTitle>
        <div className="flex flex-col gap-1.5" role="group" aria-label="Options">
          {options.map((option) => (
            <Button
              key={option}
              variant="ghost"
              onClick={() => onPick(option)}
              className={cn(
                field,
                "h-auto justify-start gap-2.5 rounded-xl px-3.5 py-2.5 text-start text-[13px] font-normal whitespace-normal focus-visible:ring-1 focus-visible:ring-[#ffb400]/50 dark:text-[#d4d4d4] light:text-[#404040] dark:hover:bg-white/[0.07] light:hover:bg-black/[0.055]",
              )}
            >
              <span className={cn(mono, "dark:text-[#ffb400] light:text-[#d49600] shrink-0")}>→</span>
              <span className="min-w-0 flex-1">{option}</span>
            </Button>
          ))}
        </div>
      </ItemContent>
      {(onSkip || onBack || progress) && (
        <ItemFooter>
          <span className="flex items-center gap-2">
          {progress && (
            <span className={cn(mono, "dark:text-[#737373] light:text-[#8a8a8a]")}>{progress}</span>
          )}
          {onBack && (
            <Button
              variant="ghost"
              size="xs"
              onClick={onBack}
              className={cn(
                mono,
                "rounded-full px-2.5 font-normal dark:text-[#737373] light:text-[#8a8a8a] dark:hover:bg-white/[0.06] light:hover:bg-black/[0.05] dark:hover:text-white light:hover:text-black focus-visible:ring-1 focus-visible:ring-[#ffb400]/40",
              )}
            >
              Back
            </Button>
          )}
          </span>
          {onSkip && <Button
            variant="ghost"
            size="xs"
            onClick={onSkip}
            className={cn(
              mono,
              "rounded-full px-2.5 font-normal dark:text-[#737373] light:text-[#8a8a8a] dark:hover:bg-white/[0.06] light:hover:bg-black/[0.05] dark:hover:text-white light:hover:text-black focus-visible:ring-1 focus-visible:ring-[#ffb400]/40",
            )}
          >
            Skip — you decide
          </Button>}
        </ItemFooter>
      )}
    </Item>
  );
}

export type AskStep = { question: string; options: readonly string[] };

export const combineAnswers = (steps: readonly AskStep[], answers: readonly string[]): string =>
  steps.length === 1
    ? (answers[0] ?? "")
    : steps.map((step, i) => `${step.question} → ${answers[i] ?? ""}`).join("\n");

export function AskUserFlow({
  steps,
  onDone,
  onSkip,
  className,
}: {
  steps: readonly AskStep[];
  onDone: (answer: string) => void;
  onSkip?: () => void;
  className?: string;
}) {
  const [answers, setAnswers] = useState<string[]>([]);
  const index = answers.length;
  const step = steps[index] ?? steps[steps.length - 1];
  return (
    <AskUserCard
      key={index}
      question={step.question}
      options={step.options}
      progress={steps.length > 1 ? `${index + 1} of ${steps.length}` : undefined}
      onBack={index > 0 ? () => setAnswers(answers.slice(0, -1)) : undefined}
      onPick={(choice) => {
        const next = [...answers, choice];
        if (next.length >= steps.length) onDone(combineAnswers(steps, next));
        else setAnswers(next);
      }}
      onSkip={onSkip}
      className={className}
    />
  );
}
