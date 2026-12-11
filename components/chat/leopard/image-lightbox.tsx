"use client";

import { motion } from "framer-motion";
import { DownloadIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { ghostButton, floating } from "./surfaces";

// Image lightbox: attachment + generated
// images rendered bare <img> with no zoom and no download — on mobile the
// max-h-64 crop made them unreadable. Click opens a full-viewport overlay;
// Esc / backdrop / ✕ close; Download saves the file.
export function ImageLightbox({
  src,
  alt,
  onClose,
}: {
  src: string;
  alt: string;
  onClose: () => void;
}) {
  const download = () => {
    const a = document.createElement("a");
    a.href = src;
    a.download = alt || "image";
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        aria-label={alt || "Image preview"}
        showCloseButton={false}
        onClick={onClose}
        className="inset-0 top-0 left-0 flex h-dvh w-screen max-w-none translate-x-0 translate-y-0 items-center justify-center rounded-none bg-black/80 p-0 ring-0 backdrop-blur-sm sm:max-w-none"
      >
        <DialogClose
          aria-label="Close image preview"
          render={
            <Button
              variant="ghost"
              size="icon"
              className={cn(
                floating,
                "absolute top-4 right-4 size-9 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[#ffb400]/60",
              )}
            />
          }
        >
          <XIcon className="mx-auto size-4" />
        </DialogClose>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Download image"
          onClick={(e) => {
            e.stopPropagation();
            download();
          }}
          className={cn(
            floating,
            "absolute top-4 right-16 size-9 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[#ffb400]/60",
          )}
        >
          <DownloadIcon className="mx-auto size-4" />
        </Button>
        <motion.img
          src={src}
          alt={alt}
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ type: "spring", stiffness: 320, damping: 30 }}
          className="max-h-[90vh] max-w-[92vw] rounded-xl object-contain shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        />
      </DialogContent>
    </Dialog>
  );
}
