import { useQuery } from '@tanstack/react-query';
import { Rating } from '../../components/Rating';
import { Modal, QueryView } from '../../components/ui';
import { apiGet } from '../../lib/api';
import { formatFullDate } from '../../lib/format';
import type { DoctorResult, Review } from '../../lib/types';

export function DoctorReviewsModal({
  doctor,
  onClose,
}: {
  doctor: DoctorResult;
  onClose: () => void;
}) {
  const reviews = useQuery({
    queryKey: ['reviews', doctor.id],
    queryFn: ({ signal }) => apiGet<Review[]>(`/doctors/${doctor.id}/reviews`, signal),
  });
  return (
    <Modal title={`Reviews of ${doctor.name}`} onClose={onClose}>
      {doctor.rating && <Rating {...doctor.rating} />}
      <QueryView query={reviews}>
        {(list) => (
          <ul className="divide-outline-variant/40 mt-3 divide-y">
            {list.map((review) => (
              <li key={review.id} className="py-3">
                <p className="text-xs">
                  <span className="font-semibold">{review.rating} of 5</span>
                  <span className="text-on-surface-variant">
                    {' '}
                    · Patient, {formatFullDate(review.createdAt)}
                  </span>
                </p>
                {review.comment && <p className="mt-1">{review.comment}</p>}
              </li>
            ))}
          </ul>
        )}
      </QueryView>
    </Modal>
  );
}
