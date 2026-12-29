"use client";

import { Printer } from "lucide-react";

/** Opens the browser's print window, where "Save as PDF" gives the clean file. */
export function PrintButton() {
  return <button onClick={() => window.print()} className="btn btn-primary"><Printer size={15} />Download clean PDF / Print</button>;
}
