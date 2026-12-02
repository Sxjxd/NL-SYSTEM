"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { PREORDER_STAGES, type PreorderStage } from "@/lib/preorders";
import { setFulfillmentStatus } from "./actions";

export function StageControl({
  invoiceNo,
  status,
  onStageChange,
}: {
  invoiceNo: string;
  status: string;
  onStageChange?: (next: PreorderStage) => void;
}) {
  const router = useRouter();
  const [current, setCurrent] = useState(status);
  const [pending, setPending] = useState(false);
  const expected = useRef(status);

  useEffect(() => {
    if (status === expected.current) setCurrent(status);
  }, [status]);

  async function commit(next: string, quiet = false) {
    if (!PREORDER_STAGES.some((stage) => stage.id === next)) return;
    if (next === expected.current || pending) return;
    const previous = expected.current;
    expected.current = next;
    setCurrent(next);
    onStageChange?.(next as PreorderStage);
    setPending(true);
    const formData = new FormData();
    formData.set("invoiceNo", invoiceNo);
    formData.set("fulfillmentStatus", next);
    const result = await setFulfillmentStatus({}, formData);
    setPending(false);
    if (result.error) {
      expected.current = previous;
      setCurrent(previous);
      onStageChange?.(previous as PreorderStage);
      toast.error(result.error);
      return;
    }
    const label = PREORDER_STAGES.find((stage) => stage.id === next)?.full ?? "Updated";
    if (!quiet) {
      toast.success(label, {
        action: {
          label: "Undo",
          onClick: () => {
            void commit(previous, true);
          },
        },
      });
    } else {
      toast.success("Stage restored");
    }
    router.refresh();
  }

  return (
    <div
      className={cn(
        "flex gap-1 overflow-x-auto rounded-xl bg-zinc-100 p-1",
        pending && "opacity-70",
      )}
      role="group"
      aria-label="Delivery stage"
    >
      {PREORDER_STAGES.map((stage) => {
        const selected = current === stage.id;
        return (
          <button
            key={stage.id}
            type="button"
            aria-pressed={selected}
            disabled={pending}
            title={stage.full}
            onClick={() => void commit(stage.id)}
            className={cn(
              "h-9 shrink-0 whitespace-nowrap rounded-lg px-2.5 text-xs font-medium transition-colors",
              selected
                ? "bg-zinc-950 text-white shadow-sm"
                : "text-zinc-600 hover:bg-white hover:text-zinc-950",
            )}
          >
            {stage.label}
          </button>
        );
      })}
    </div>
  );
}
