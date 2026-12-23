import { PageHeading } from '../../section-page';
import { CreateDeliveryForm } from './create-delivery-form';

export const metadata = { title: 'New delivery' };

export default function NewDeliveryPage() {
  return (
    <>
      <PageHeading
        title="New delivery"
        description="For a customer who called or came in. GAARSI calculates the fee; payment is cash on delivery."
      />
      <CreateDeliveryForm />
    </>
  );
}
