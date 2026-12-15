import { AdminGate } from "@/components/AdminGate";
import { PlatformSettings } from "@/components/PlatformSettings";
import { Shell } from "@/components/Shell";

export default function SettingsPage() {
  return (
    <AdminGate>
      <Shell>
        <PlatformSettings />
      </Shell>
    </AdminGate>
  );
}
