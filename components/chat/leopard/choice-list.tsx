// Choice list: options the model lays out side by side, each with a Choose button that answers for the user.

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { field, mono, paper } from "./surfaces";

export type ChoiceOption = {
  name: string;
  description?: string;
  detail?: string;
  recommended?: boolean;
};

export const choiceReply = (name: string): string => `I'll go with ${name}.`;

export function ChoiceList({
  title,
  options,
  chosen,
  onChoose,
}: {
  title?: string;
  options: readonly ChoiceOption[];
  chosen?: string;
  onChoose: (name: string) => void;
}) {
  return (
    <div data-slot="choice-list" className={cn(paper, "my-2 flex flex-col gap-2.5 rounded-xl p-4")}>
      {title && (
        <p className="text-[13.5px] font-medium dark:text-[#e8e8e8] light:text-[#1f1607]">{title}</p>
      )}
      {options.map((option) => {
        const picked = chosen === option.name;
        return (
          <div
            key={option.name}
            className={cn(
              field,
              "flex items-center gap-3 rounded-xl px-3.5 py-3",
              picked && "ring-1 ring-[#ffb400]/50",
            )}
          >
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex items-baseline gap-2">
                <span className="text-[13.5px] font-medium dark:text-[#e8e8e8] light:text-[#1f1607]">
                  {option.name}
                </span>
                {option.recommended && (
                  <span className={cn(mono, "text-[10.5px] dark:text-[#ffb400] light:text-[#b07d00]")}>
                    Recommended
                  </span>
                )}
              </span>
              {option.description && (
                <span className="text-[12.5px] dark:text-[#a3a3a3] light:text-[#525252]">{option.description}</span>
              )}
              {option.detail && (
                <span className={cn(mono, "text-[11.5px] dark:text-[#737373] light:text-[#8a8a8a]")}>
                  {option.detail}
                </span>
              )}
            </div>
            <Button
              size="sm"
              variant={picked ? "default" : "outline"}
              disabled={chosen !== undefined}
              onClick={() => onChoose(option.name)}
              className="shrink-0 rounded-full"
            >
              {picked ? "Chosen" : "Choose"}
            </Button>
          </div>
        );
      })}
    </div>
  );
}
