import { PasswordForm } from './password-form';
import { SessionsCard } from './sessions-card';
import { stack } from './settings-ui';
export function SecurityPanel() {
  return (
    <div className={stack}>
      <PasswordForm />
      <SessionsCard />
    </div>
  );
}
