import { AdminGate } from "@/components/AdminGate";
import { Referrals } from "@/components/Referrals";
import { Shell } from "@/components/Shell";

export default function ReferralsPage() {
  return (
    <AdminGate>
      <Shell>
        <Referrals />
      </Shell>
    </AdminGate>
  );
}
