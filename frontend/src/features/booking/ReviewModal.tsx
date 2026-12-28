import { Star } from 'lucide-react';
import { useState } from 'react';
import { Button, Modal, TextArea } from '../../components/ui';
import { apiPost } from '../../lib/api';
import type { MyAppointment } from '../../lib/types';
import { useAction } from '../../lib/useAction';

const words = ['Very poor', 'Poor', 'Fair', 'Good', 'Very good'];

export function ReviewModal({
  appointment,
  onClose,
}: {
  appointment: MyAppointment;
  onClose: () => void;
}) {
  const [rating, setRating] = useState(0);
  const save = useAction(
    (comment: string) =>
      apiPost(`/appointments/${appointment.id}/review`, { rating, comment: comment || null }),
    { success: 'Thank you for your review', onSuccess: onClose },
  );
  return (
    <Modal title={`Review ${appointment.session.doctor}`} onClose={onClose}>
      <form
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate(String(new FormData(event.currentTarget).get('comment')));
        }}
      >
        <fieldset>
          <legend className="mb-2 text-xs font-semibold">How was your visit?</legend>
          <div className="flex items-center gap-1">
            {words.map((word, index) => (
              <label
                key={word}
                className="cursor-pointer rounded-md p-1 has-focus-visible:outline-2"
              >
                <input
                  type="radio"
                  name="rating"
                  value={index + 1}
                  checked={rating === index + 1}
                  onChange={() => setRating(index + 1)}
                  className="sr-only"
                  aria-label={`${index + 1} of 5, ${word}`}
                  required
                />
                <Star
                  className={`size-8 ${index < rating ? 'fill-amber-500 text-amber-500' : 'text-outline'}`}
                  aria-hidden="true"
                />
              </label>
            ))}
            <span className="ml-2 font-semibold">{words[rating - 1]}</span>
          </div>
        </fieldset>
        <TextArea
          label="Comment (optional)"
          name="comment"
          maxLength={500}
          hint="Shown to everyone without your name. Please leave out personal or medical details."
        />
        <Button type="submit" busy={save.isPending} disabled={rating === 0}>
          Send review
        </Button>
      </form>
    </Modal>
  );
}
