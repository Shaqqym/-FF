import { AdminGate } from "@/components/AdminGate";
import { Customers } from "@/components/Customers";
import { Shell } from "@/components/Shell";

export default function CustomersPage() {
  return (
    <AdminGate>
      <Shell>
        <Customers />
      </Shell>
    </AdminGate>
  );
}
