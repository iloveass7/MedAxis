import { History } from 'lucide-react';
import { Link } from 'react-router';
import { buttonClass } from '../../components/ui';

export function LogsLink() {
  return (
    <Link to="/logs" className={buttonClass('secondary')}>
      <History className="size-4" aria-hidden="true" />
      Department log
    </Link>
  );
}
