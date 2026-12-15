import { AdminGate } from "@/components/AdminGate";
import { Support } from "@/components/Support";
import { Shell } from "@/components/Shell";

export default function SupportPage() {
  return (
    <AdminGate>
      <Shell>
        <Support />
      </Shell>
    </AdminGate>
  );
}
