import { Suspense } from "react";
import { AdminGate } from "@/components/AdminGate";
import { MenuImport } from "@/components/MenuImport";
import { Shell } from "@/components/Shell";

export default function MenuImportPage() {
  return (
    <AdminGate>
      <Shell>
        <Suspense fallback={<p className="muted">Yükleniyor…</p>}>
          <MenuImport />
        </Suspense>
      </Shell>
    </AdminGate>
  );
}
