import { AnimatePresence, motion } from "motion/react";

import { Spinner } from "@/components/ui/spinner";

interface LoadingOverlayProps {
  overlay: { show: boolean; text: string; subtext: string };
}

export default function LoadingOverlay({ overlay }: LoadingOverlayProps) {
  return (
    <AnimatePresence>
      {overlay.show && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: "easeOut" }}
          className="fixed inset-0 z-9999 flex items-center justify-center bg-background/60 backdrop-blur-md"
          role="status"
          aria-live="polite"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 6 }}
            transition={{ type: "spring", visualDuration: 0.4, bounce: 0.2 }}
            className="flex flex-col items-center rounded-2xl border border-border/60 bg-card/90 px-12 py-10 text-center text-card-foreground shadow-lift backdrop-blur-xl"
          >
            <Spinner className="size-10 text-primary" />
            <div className="mt-5 text-lg font-semibold">{overlay.text}</div>
            <div className="mt-2 text-sm text-muted-foreground">
              {overlay.subtext}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
