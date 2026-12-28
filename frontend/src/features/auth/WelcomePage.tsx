import { Card, PageHeader } from '../../components/ui';
import { useUser } from '../../lib/auth';

export function WelcomePage() {
  const user = useUser();
  return (
    <>
      <PageHeader title={`Welcome, ${user.name}`} />
      <Card>Your account is active. There is nothing for your role to do yet.</Card>
    </>
  );
}
