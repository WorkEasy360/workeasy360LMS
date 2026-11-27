// The signed-in organization: its name (Settings → Academy profile) and its LMS plan. Plans, entitlement and balances
// belong to the platform's billing service (spec §12); the LMS only reads the current plan to show it to admins.
import { api } from "./api.js";
import { isBackendOnline } from "../lib/store.js";
import { settings } from "./people.js";
import { bus } from "../lib/events.js";

let plan = null, loading = null;

export const orgName = () => settings()?.orgName || "My Academy";

/** The current plan, or null while unknown. Online it comes from the backend; the offline demo reads its seed. */
export function currentPlan() {
  if (!isBackendOnline()) return settings()?.plan || null;
  if (!plan && !loading) {
    loading = api.orgSubscription()
      .then((p) => { plan = p; bus.emit("data:plan"); })
      .catch(() => { plan = null; })
      .finally(() => { loading = null; });
  }
  return plan;
}

bus.on("session", () => { plan = null; });
