"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { Ban, MoreHorizontal, Pencil, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmActionForm } from "@/components/ui/confirm-action";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { voidInvoice } from "./[invoice]/actions";

export function InvoiceRowActions({
  invoiceNo,
  slug,
  cancelled,
  collected,
}: {
  invoiceNo: string;
  slug: string;
  cancelled: boolean;
  collected: string | null;
}) {
  const ready = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  const trigger = (
    <Button variant="outline" size="icon" title="Actions" className="h-7 w-7">
      <MoreHorizontal className="h-3.5 w-3.5" />
    </Button>
  );

  if (!ready) return trigger;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem asChild>
          <Link prefetch={false} href={`/sales/${slug}`}>
            <Pencil className="h-4 w-4 text-zinc-400" />
            Manage invoice
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link prefetch={false} href={`/invoices/${slug}/print`}>
            <Printer className="h-4 w-4 text-zinc-400" />
            Print / PDF
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <ConfirmActionForm
          action={voidInvoice}
          fields={{ invoiceNo }}
          title={`Void ${invoiceNo}?`}
          description={
            collected
              ? `This invoice still has ${collected} collected. Record a refund on the Returns tab before voiding, or cancel will be blocked.`
              : "This keeps the invoice number and history, releases stock, and removes this sale from revenue."
          }
          confirmLabel="Confirm void"
          successMessage="Invoice voided"
          disabled={cancelled}
          trigger={
            <button
              type="button"
              disabled={cancelled}
              className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm text-red-700 outline-none hover:bg-zinc-100 disabled:pointer-events-none disabled:text-zinc-400"
            >
              <Ban className="h-4 w-4" />
              Void invoice
            </button>
          }
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
