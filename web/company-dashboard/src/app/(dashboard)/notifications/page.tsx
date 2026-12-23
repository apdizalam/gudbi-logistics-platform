import { Bell } from 'lucide-react';
import { SectionPage } from '../section-page';

export const metadata = { title: 'Notifications' };

export default function NotificationsPage() {
  return (
    <SectionPage
      title="Notifications"
      description="Updates about your deliveries and drivers."
      icon={Bell}
      coming="Your company's notification inbox."
    />
  );
}
