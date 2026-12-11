import type { Metadata } from 'next';
import { ChangeOrdersScreen } from '@/features/change-orders';

export const metadata: Metadata = { title: 'Change orders' };

export default function ChangeOrdersPage() {
  return <ChangeOrdersScreen />;
}
