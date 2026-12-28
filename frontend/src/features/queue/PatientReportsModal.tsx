import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { buttonClass, Empty, Modal, QueryView } from '../../components/ui';
import { apiGet } from '../../lib/api';
import { formatFullDate } from '../../lib/format';
import type { BasicPatient, PatientReport } from '../../lib/types';

export function PatientReportsModal({
  patient,
  onClose,
}: {
  patient: BasicPatient;
  onClose: () => void;
}) {
  const reports = useQuery({
    queryKey: ['patient-reports', patient.id],
    queryFn: ({ signal }) => apiGet<PatientReport[]>(`/lab/patients/${patient.id}/reports`, signal),
  });
  return (
    <Modal title={`Reports of ${patient.name}`} onClose={onClose}>
      <QueryView query={reports}>
        {(list) =>
          list.length === 0 ? (
            <Empty title="No approved reports">Results appear here once approved.</Empty>
          ) : (
            <ul className="divide-outline-variant/40 divide-y">
              {list.map((report) => (
                <li key={report.id} className="flex items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-semibold">{report.test}</p>
                    <p className="text-on-surface-variant text-xs">
                      {report.branch}, {formatFullDate(report.orderedAt)}
                    </p>
                  </div>
                  <Link
                    to={`/reports/${report.id}`}
                    target="_blank"
                    className={buttonClass('secondary', 'sm')}
                  >
                    Open
                  </Link>
                </li>
              ))}
            </ul>
          )
        }
      </QueryView>
      <p className="text-on-surface-variant mt-4 text-xs">
        Each report you open is recorded. You can see a patient’s reports from check-in until 30
        days after the visit.
      </p>
    </Modal>
  );
}
