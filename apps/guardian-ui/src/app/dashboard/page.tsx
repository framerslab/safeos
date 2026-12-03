/**
 * Dashboard page
 *
 * The app's hub, where every start call on the public pages lands with its
 * way (/dashboard/?way=<way>). A device whose setup is not done sees the
 * same page, whose Start watching does setup's camera step there, so this
 * address never forwards to setup.
 *
 * @module app/dashboard/page
 */

import { Dashboard } from '@/components/dashboard/Dashboard';

export default function DashboardPage() {
  return <Dashboard />;
}
