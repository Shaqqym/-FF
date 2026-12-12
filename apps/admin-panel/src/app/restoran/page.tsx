import { Suspense } from "react";
import { AdminGate } from "@/components/AdminGate";
import { RestaurantDetail } from "@/components/RestaurantDetail";
import { Shell } from "@/components/Shell";

export default function RestaurantPage() {
  return (
    <AdminGate>
      <Shell>
        <Suspense fallback={<p className="muted">Yükleniyor…</p>}>
          <RestaurantDetail />
        </Suspense>
      </Shell>
    </AdminGate>
  );
}
