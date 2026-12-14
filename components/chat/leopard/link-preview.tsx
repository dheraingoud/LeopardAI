// Link preview widget: a card for a link the model already knows about; it never fetches the page itself.
import { GlobeIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { isWebUrl, type WidgetSpec } from "@/lib/ai/widget-schema";
import { mono, paper } from "./surfaces";

export function LinkPreview({ url, title, description, siteName, image }: Extract<WidgetSpec, { _type: "link" }>) {
  const host = new URL(url).hostname.replace(/^www\./, "");
  return (
    <a
      data-slot="link-preview"
      href={url}
      target="_blank"
      rel="noopener noreferrer nofollow"
      className={cn(paper, "my-2 flex max-w-xl overflow-hidden rounded-xl transition-opacity hover:opacity-90")}
    >
      <div className="min-w-0 flex-1 p-3.5">
        <span className={cn(mono, "text-muted-foreground flex items-center gap-1.5")}>
          <GlobeIcon className="size-3 shrink-0" />
          <span className="truncate">{siteName ?? host}</span>
        </span>
        <div className="text-foreground mt-1 line-clamp-2 text-sm font-medium">{title}</div>
        {description ? <p className="text-muted-foreground mt-1 line-clamp-2 text-xs">{description}</p> : null}
      </div>
      {image && isWebUrl(image) ? (
        <img src={image} alt="" loading="lazy" referrerPolicy="no-referrer" className="w-28 shrink-0 object-cover" />
      ) : null}
    </a>
  );
}
