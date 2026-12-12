import { Suspense } from "react";
import { AdminGate } from "@/components/AdminGate";
import { CustomerDetail } from "@/components/CustomerDetail";
import { Shell } from "@/components/Shell";

export default function CustomerPage() {
  return (
    <AdminGate>
      <Shell>
        <Suspense fallback={<p className="muted">Yükleniyor…</p>}>
          <CustomerDetail />
        </Suspense>
      </Shell>
    </AdminGate>
  );
}
